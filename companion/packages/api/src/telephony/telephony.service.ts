import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { logger, ApiError, devicesService } from '@internetderdinge/api';
import httpStatus from 'http-status';
import twilio from 'twilio';
import Apps from '../apps/apps.model.js';
import DeviceCredential from '../devices/deviceCredential.model.js';
import * as aiUsageService from '../aiUsage/aiUsage.service.js';
import TelephonyCall from './telephonyCall.model.js';

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const CALL_SID_PATTERN = /^CA[a-f\d]{32}$/i;
const COST_RECONCILE_INTERVAL_MS = 5 * 60 * 1000;
const COST_RECONCILE_DELAY_MS = 30 * 1000;
const MAX_COST_RECONCILE_ATTEMPTS = 48;

let costReconcileTimer: ReturnType<typeof setTimeout> | null = null;
let costReconcileInterval: ReturnType<typeof setInterval> | null = null;

type PairedDevice = {
  id: string;
  organization: unknown;
  patient?: unknown;
};

type TwilioConfiguration = {
  accountSid: string;
  apiKeySid: string;
  apiKeySecret: string;
  authToken: string;
  twimlAppSid: string;
  webhookBaseUrl: string;
};

function finitePositive(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function configuration(): TwilioConfiguration | null {
  const configured = {
    accountSid: process.env.TWILIO_ACCOUNT_SID?.trim() || '',
    apiKeySid: process.env.TWILIO_API_KEY_SID?.trim() || '',
    apiKeySecret: process.env.TWILIO_API_KEY_SECRET?.trim() || '',
    authToken: process.env.TWILIO_AUTH_TOKEN?.trim() || '',
    twimlAppSid: process.env.TWILIO_TWIML_APP_SID?.trim() || '',
    webhookBaseUrl: process.env.TWILIO_WEBHOOK_BASE_URL?.trim().replace(/\/+$/, '') || '',
  };
  return Object.values(configured).every(Boolean) ? configured : null;
}

function requireConfiguration(): TwilioConfiguration {
  const configured = configuration();
  if (!configured) {
    throw new ApiError(httpStatus.SERVICE_UNAVAILABLE, 'Twilio-Telefonie ist noch nicht vollständig konfiguriert.');
  }
  return configured;
}

function webhookUrl(path: string, query?: Record<string, string>): string {
  const configured = requireConfiguration();
  const url = new URL(`${configured.webhookBaseUrl}/v1/telephony/twilio/${path}`);
  Object.entries(query || {}).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

function requestWebhookUrl(req: Request): string {
  return `${requireConfiguration().webhookBaseUrl}${req.originalUrl}`;
}

function deviceIdentity(deviceId: string): string {
  return `avmk_${deviceId.replace(/[^A-Za-z0-9_]/g, '_')}`.slice(0, 121);
}

function usdToEurRate(): number {
  return finitePositive(process.env.AI_USD_TO_EUR_RATE, 1);
}

function rateUsd(direction: 'incoming' | 'outgoing', phoneType?: 'landline' | 'mobile'): number {
  const browser = finitePositive(process.env.TWILIO_VOICE_BROWSER_RATE_USD_PER_MINUTE, 0.004);
  if (direction === 'incoming') {
    return browser + finitePositive(process.env.TWILIO_VOICE_INBOUND_RATE_USD_PER_MINUTE, 0.01);
  }
  const pstn =
    phoneType === 'mobile'
      ? finitePositive(process.env.TWILIO_VOICE_OUTBOUND_MOBILE_RATE_USD_PER_MINUTE, 0.042)
      : finitePositive(process.env.TWILIO_VOICE_OUTBOUND_LANDLINE_RATE_USD_PER_MINUTE, 0.0283);
  return browser + pstn;
}

function accessTokenFor(device: PairedDevice): string {
  const configured = requireConfiguration();
  const AccessToken = twilio.jwt.AccessToken;
  const token = new AccessToken(configured.accountSid, configured.apiKeySid, configured.apiKeySecret, {
    identity: deviceIdentity(device.id),
    ttl: 3600,
  });
  token.addGrant(
    new AccessToken.VoiceGrant({
      outgoingApplicationSid: configured.twimlAppSid,
      incomingAllow: true,
    }),
  );
  return token.toJwt();
}

function deviceScope(device: PairedDevice): { organization: string; patient: string } {
  const organization = String(device.organization || '');
  const patient = String(device.patient || '');
  if (!organization || !patient) {
    throw new ApiError(httpStatus.FORBIDDEN, 'Dem Gerät ist keine Organisation oder kein Patient zugeordnet.');
  }
  return { organization, patient };
}

export function validateTwilioWebhook(req: Request): boolean {
  const configured = configuration();
  if (!configured) return false;
  if (process.env.TWILIO_VALIDATE_WEBHOOKS === 'false') return process.env.NODE_ENV !== 'production';
  const signature = req.get('x-twilio-signature') || '';
  return (
    Boolean(signature) && twilio.validateRequest(configured.authToken, signature, requestWebhookUrl(req), req.body || {})
  );
}

export async function getDeviceToken(device: PairedDevice) {
  const scope = deviceScope(device);
  const settings: any = await Apps.findOne({ patient: scope.patient, organization: scope.organization }).lean();
  return {
    configured: Boolean(configuration() && settings?.call?.twilioPhoneNumber),
    identity: deviceIdentity(device.id),
    token: accessTokenFor(device),
    expiresInSeconds: 3600,
  };
}

export async function permitOutboundCall(device: PairedDevice, contactId: string) {
  const scope = deviceScope(device);
  requireConfiguration();
  const settings: any = await Apps.findOne({ patient: scope.patient, organization: scope.organization });
  const callerId = String(settings?.call?.twilioPhoneNumber || '');
  if (!E164_PATTERN.test(callerId)) {
    throw new ApiError(httpStatus.CONFLICT, 'Für diesen Patienten ist keine Twilio-Rufnummer eingerichtet.');
  }
  const contact = (settings?.call?.contacts || []).find(
    (entry: any) => entry.kind === 'phone' && String(entry.contactId) === contactId,
  ) || (settings?.providers?.entries || []).find((entry: any) => String(entry.id) === contactId);
  if (!contact || !E164_PATTERN.test(String(contact.phoneNumber || ''))) {
    throw new ApiError(httpStatus.FORBIDDEN, 'Diese Telefonnummer ist nicht für das Gerät freigegeben.');
  }

  const maxCallMinutes = await aiUsageService.getMaxCallMinutes(scope.organization);
  const estimatedRateUsdPerMinute = rateUsd('outgoing', contact.phoneType);
  const reservation = await aiUsageService.createReservation({
    organization: scope.organization,
    provider: 'twilio',
    model: 'programmable-voice',
    feature: 'phone_call_outgoing',
    source: 'deviceapp',
    estimatedCostEur: maxCallMinutes * estimatedRateUsdPerMinute * usdToEurRate(),
    reservationTtlMs: (maxCallMinutes + 10) * 60 * 1000,
  });

  const callId = randomUUID();
  const permitId = randomUUID();
  try {
    await TelephonyCall.create({
      callId,
      permitId,
      reservationId: reservation.reservationId,
      organization: scope.organization,
      device: device.id,
      patient: scope.patient,
      deviceIdentity: deviceIdentity(device.id),
      direction: 'outgoing',
      status: 'permitted',
      contactId,
      contactName: String(contact.name || 'Telefonkontakt'),
      phoneNumber: String(contact.phoneNumber),
      phoneType: contact.phoneType,
      callerId,
      maxDurationSeconds: maxCallMinutes * 60,
      estimatedRateUsdPerMinute,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });
  } catch (error) {
    await aiUsageService.releaseReservation({ organization: scope.organization, reservationId: reservation.reservationId });
    throw error;
  }

  return {
    callId,
    token: accessTokenFor(device),
    params: { Permit: permitId },
    maxCallMinutes,
    reservedCostEur: reservation.reservedCostEur,
  };
}

export async function releaseOutboundCall(device: PairedDevice, callId: string) {
  const scope = deviceScope(device);
  const call = await TelephonyCall.findOneAndUpdate(
    { callId, device: device.id, organization: scope.organization, direction: 'outgoing', status: 'permitted' },
    { $set: { status: 'released', completedAt: new Date() } },
    { new: true },
  );
  if (!call) return { released: false };
  await aiUsageService.releaseReservation({ organization: scope.organization, reservationId: call.reservationId });
  return { released: true };
}

function rejectResponse(reason: 'busy' | 'rejected' = 'busy'): string {
  const response = new twilio.twiml.VoiceResponse();
  response.reject({ reason });
  return response.toString();
}

export async function outgoingTwiml(body: Record<string, any>): Promise<string> {
  const parentCallSid = String(body.CallSid || '');
  const permitId = String(body.Permit || '');
  const fromIdentity = String(body.From || '').replace(/^client:/, '');
  if (!CALL_SID_PATTERN.test(parentCallSid) || !permitId) return rejectResponse('rejected');

  const call = await TelephonyCall.findOneAndUpdate(
    {
      permitId,
      status: 'permitted',
      expiresAt: { $gt: new Date() },
      deviceIdentity: fromIdentity,
    },
    { $set: { status: 'ringing', parentCallSid, twilioStatus: String(body.CallStatus || 'initiated') } },
    { new: true },
  );
  if (!call) return rejectResponse('rejected');

  const response = new twilio.twiml.VoiceResponse();
  const dial = response.dial({
    callerId: call.callerId,
    answerOnBridge: true,
    timeLimit: call.maxDurationSeconds,
  });
  dial.number(
    {
      statusCallback: webhookUrl('status', { callId: call.callId }),
      statusCallbackMethod: 'POST',
      statusCallbackEvent: ['completed'],
    },
    call.phoneNumber,
  );
  return response.toString();
}

async function avatarDeviceForPatient(patient: string): Promise<any | null> {
  const result: any = await devicesService.queryDevicesByUser(
    { patient, kind: 'avatarmediki' },
    { limit: 10, page: 1, sortBy: 'updatedAt:desc' },
  );
  const candidates = Array.isArray(result?.results) ? result.results : [];
  for (const device of candidates) {
    if (await DeviceCredential.exists({ device: device.id, revokedAt: null })) return device;
  }
  return null;
}

export async function incomingTwiml(body: Record<string, any>): Promise<string> {
  const parentCallSid = String(body.CallSid || '');
  const to = String(body.To || '');
  const from = String(body.From || '');
  if (!CALL_SID_PATTERN.test(parentCallSid) || !E164_PATTERN.test(to)) return rejectResponse('rejected');

  const settings: any = await Apps.findOne({ 'call.twilioPhoneNumber': to });
  if (!settings) return rejectResponse('rejected');
  const contact = (settings.call?.contacts || []).find(
    (entry: any) => entry.kind === 'phone' && String(entry.phoneNumber) === from,
  ) || (settings.providers?.entries || []).find((entry: any) => String(entry.phoneNumber) === from);
  if (!contact && settings.call?.allowUnknownIncoming !== true) return rejectResponse('rejected');

  const device = await avatarDeviceForPatient(String(settings.patient));
  if (!device) return rejectResponse('busy');

  const organization = String(settings.organization);
  const maxCallMinutes = await aiUsageService.getMaxCallMinutes(organization);
  const estimatedRateUsdPerMinute = rateUsd('incoming');
  let reservation;
  try {
    reservation = await aiUsageService.createReservation({
      organization,
      provider: 'twilio',
      model: 'programmable-voice',
      feature: 'phone_call_incoming',
      source: 'twilio-webhook',
      estimatedCostEur: maxCallMinutes * estimatedRateUsdPerMinute * usdToEurRate(),
      reservationTtlMs: (maxCallMinutes + 10) * 60 * 1000,
    });
  } catch (error) {
    if (error instanceof aiUsageService.AiBudgetExceededError) return rejectResponse('busy');
    throw error;
  }

  const callId = randomUUID();
  const contactId = contact ? String(contact.contactId || contact.id) : `incoming-${parentCallSid.slice(-12)}`;
  const contactName = contact ? String(contact.name) : `Anruf ${from.slice(-4).padStart(4, '•')}`;
  try {
    await TelephonyCall.create({
      callId,
      reservationId: reservation.reservationId,
      organization,
      device: device.id,
      patient: settings.patient,
      deviceIdentity: deviceIdentity(String(device.id)),
      direction: 'incoming',
      status: 'ringing',
      contactId,
      contactName,
      phoneNumber: from,
      callerId: to,
      maxDurationSeconds: maxCallMinutes * 60,
      estimatedRateUsdPerMinute,
      parentCallSid,
      expiresAt: new Date(Date.now() + (maxCallMinutes + 10) * 60 * 1000),
    });
  } catch (error) {
    await aiUsageService.releaseReservation({ organization, reservationId: reservation.reservationId });
    throw error;
  }

  const response = new twilio.twiml.VoiceResponse();
  const dial = response.dial({ answerOnBridge: true, timeLimit: maxCallMinutes * 60 });
  const client = dial.client(
    {
      statusCallback: webhookUrl('status', { callId }),
      statusCallbackMethod: 'POST',
      statusCallbackEvent: ['completed'],
    },
    deviceIdentity(String(device.id)),
  );
  client.parameter({ name: 'callId', value: callId });
  client.parameter({ name: 'contactId', value: contactId });
  client.parameter({ name: 'contactName', value: contactName });
  return response.toString();
}

async function actualTwilioCost(callSids: string[]): Promise<{
  total: number;
  currency: 'USD' | 'EUR';
  actual: boolean;
  legs: Array<{ sid: string; price: number | null; currency: string | null }>;
}> {
  const configured = requireConfiguration();
  const client = twilio(configured.accountSid, configured.authToken);
  const legs = await Promise.all(
    Array.from(new Set(callSids.filter((sid) => CALL_SID_PATTERN.test(sid)))).map(async (sid) => {
      try {
        const resource = await client.calls(sid).fetch();
        const parsed = resource.price == null ? null : Math.abs(Number(resource.price));
        return {
          sid,
          price: Number.isFinite(parsed) ? parsed : null,
          currency: resource.priceUnit?.toUpperCase() || null,
        };
      } catch {
        return { sid, price: null, currency: null };
      }
    }),
  );
  const currencies = new Set(legs.map((leg) => leg.currency).filter(Boolean));
  const onlyCurrency = currencies.size === 1 ? Array.from(currencies)[0] : null;
  const supportedCurrency = onlyCurrency === 'USD' || onlyCurrency === 'EUR';
  const actual = legs.length > 0 && legs.every((leg) => leg.price != null) && supportedCurrency;
  const currency = actual ? onlyCurrency : 'USD';
  return { total: actual ? legs.reduce((sum, leg) => sum + (leg.price || 0), 0) : 0, currency, actual, legs };
}

function callUsage(
  call: any,
  actual: Awaited<ReturnType<typeof actualTwilioCost>>,
  durationSeconds: number,
  parentCallSid: string,
  childCallSid: string,
) {
  const estimatedUsd = (durationSeconds / 60) * call.estimatedRateUsdPerMinute;
  const sourceCost = actual.actual ? actual.total : estimatedUsd;
  const sourceCurrency = actual.actual ? actual.currency : 'USD';
  return {
    provider: 'twilio',
    model: 'programmable-voice',
    durationSeconds,
    direction: call.direction,
    cost: {
      currency: sourceCurrency,
      total: sourceCost,
      estimated: !actual.actual,
      exchangeRateToEur: sourceCurrency === 'EUR' ? 1 : usdToEurRate(),
      pricing: {
        source: actual.actual ? 'twilio-call-resource' : 'configured-rate-snapshot',
        direction: call.direction,
        rateUsdPerMinute: call.estimatedRateUsdPerMinute,
        durationSeconds,
        parentCallSid,
        childCallSid,
        legs: actual.legs,
      },
    },
  };
}

export async function completeCall(callId: string, body: Record<string, any>) {
  const call = await TelephonyCall.findOne({ callId });
  if (!call) return { recorded: false, missing: true };

  const childCallSid = String(body.CallSid || call.childCallSid || '');
  const parentCallSid = String(body.ParentCallSid || call.parentCallSid || '');
  const durationSeconds = Math.max(0, Math.round(Number(body.CallDuration || body.Duration || 0) || 0));
  const actual = await actualTwilioCost([parentCallSid, childCallSid]);
  const usage = callUsage(call, actual, durationSeconds, parentCallSid, childCallSid);
  const result = await aiUsageService.settleReservation({
    organization: String(call.organization),
    reservationId: call.reservationId,
    usage,
  });
  const reconciliation =
    result.duplicate && actual.actual
      ? await aiUsageService.reconcileSettledUsage({
          organization: String(call.organization),
          reservationId: call.reservationId,
          usage,
        })
      : null;

  await TelephonyCall.updateOne(
    { _id: call.id },
    {
      $set: {
        status: 'completed',
        twilioStatus: String(body.CallStatus || 'completed'),
        parentCallSid,
        childCallSid,
        durationSeconds,
        costStatus: actual.actual ? 'actual' : 'estimated',
        lastCostCheckAt: new Date(),
        completedAt: new Date(),
      },
      $inc: { costReconcileAttempts: 1 },
    },
  );
  return { ...result, reconciliation, actualCost: actual.actual };
}

export async function reconcilePendingCallCosts(limit = 25): Promise<{ checked: number; reconciled: number }> {
  if (!configuration()) return { checked: 0, reconciled: 0 };
  const calls = await TelephonyCall.find({
    status: 'completed',
    costStatus: 'estimated',
    costReconcileAttempts: { $lt: MAX_COST_RECONCILE_ATTEMPTS },
  })
    .sort({ lastCostCheckAt: 1 })
    .limit(Math.max(1, Math.min(100, Math.round(limit))));
  let reconciled = 0;

  for (const call of calls) {
    const parentCallSid = String(call.parentCallSid || '');
    const childCallSid = String(call.childCallSid || '');
    const actual = await actualTwilioCost([parentCallSid, childCallSid]);
    const now = new Date();
    if (!actual.actual) {
      await TelephonyCall.updateOne(
        { _id: call.id, costStatus: 'estimated' },
        { $set: { lastCostCheckAt: now }, $inc: { costReconcileAttempts: 1 } },
      );
      continue;
    }

    const usage = callUsage(call, actual, call.durationSeconds, parentCallSid, childCallSid);
    await aiUsageService.reconcileSettledUsage({
      organization: String(call.organization),
      reservationId: call.reservationId,
      usage,
    });
    await TelephonyCall.updateOne(
      { _id: call.id, costStatus: 'estimated' },
      {
        $set: { costStatus: 'actual', lastCostCheckAt: now },
        $inc: { costReconcileAttempts: 1 },
      },
    );
    reconciled += 1;
  }

  return { checked: calls.length, reconciled };
}

export function scheduleCostReconciliation(delayMs = COST_RECONCILE_DELAY_MS): void {
  if (costReconcileTimer || !configuration()) return;
  costReconcileTimer = setTimeout(
    () => {
      costReconcileTimer = null;
      void reconcilePendingCallCosts().catch(() => {
        logger.error('Twilio cost reconciliation failed');
      });
    },
    Math.max(1_000, delayMs),
  );
  costReconcileTimer.unref?.();
}

export function startCostReconciler(): void {
  if (costReconcileInterval || !configuration()) return;
  scheduleCostReconciliation(1_000);
  costReconcileInterval = setInterval(() => scheduleCostReconciliation(1_000), COST_RECONCILE_INTERVAL_MS);
  costReconcileInterval.unref?.();
}

export function isConfigured(): boolean {
  return Boolean(configuration());
}
