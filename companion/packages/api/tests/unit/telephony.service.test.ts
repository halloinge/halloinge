import type { Request } from 'express';
import twilio from 'twilio';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appsModel, callModel, aiUsageService, deviceCredential, devicesService } = vi.hoisted(() => ({
  appsModel: { findOne: vi.fn(), distinct: vi.fn() },
  callModel: { create: vi.fn(), findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  aiUsageService: {
    getMaxCallMinutes: vi.fn(),
    createReservation: vi.fn(),
    releaseReservation: vi.fn(),
    settleReservation: vi.fn(),
    reconcileSettledUsage: vi.fn(),
    AiBudgetExceededError: class AiBudgetExceededError extends Error {},
  },
  deviceCredential: { exists: vi.fn() },
  devicesService: { queryDevicesByUser: vi.fn() },
}));

vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  devicesService,
}));
vi.mock('../../src/apps/apps.model.js', () => ({ default: appsModel }));
vi.mock('../../src/telephony/telephonyCall.model.js', () => ({ default: callModel }));
vi.mock('../../src/devices/deviceCredential.model.js', () => ({ default: deviceCredential }));
vi.mock('../../src/aiUsage/aiUsage.service.js', () => aiUsageService);

import * as service from '../../src/telephony/telephony.service.js';

const device = {
  id: '65a63cfdc48687aa35b8a97e',
  organization: '65a63cfdc48687aa35b8a97f',
  patient: '65a63cfdc48687aa35b8a980',
};
const phoneContactId = '550e8400-e29b-41d4-a716-446655440000';

describe('Twilio telephony service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TWILIO_ACCOUNT_SID = `AC${'1'.repeat(32)}`;
    process.env.TWILIO_API_KEY_SID = `SK${'2'.repeat(32)}`;
    process.env.TWILIO_API_KEY_SECRET = 'test-api-key-secret';
    process.env.TWILIO_AUTH_TOKEN = 'test-auth-token';
    process.env.TWILIO_TWIML_APP_SID = `AP${'3'.repeat(32)}`;
    process.env.TWILIO_WEBHOOK_BASE_URL = 'https://api.example.test';
    process.env.AI_USD_TO_EUR_RATE = '0.9';
    delete process.env.TWILIO_VOICE_BROWSER_RATE_USD_PER_MINUTE;
    delete process.env.TWILIO_VOICE_OUTBOUND_LANDLINE_RATE_USD_PER_MINUTE;
  });

  it('validates webhook signatures against the current auth token and configured URL', async () => {
    const originalUrl = '/v1/telephony/twilio/incoming';
    const body = { CallSid: 'CA' + '1'.repeat(32) };
    const signature = twilio.getExpectedTwilioSignature('test-auth-token', 'https://api.example.test' + originalUrl, body);
    const req = { originalUrl, body, get: () => signature } as unknown as Request;
    vi.stubEnv('TWILIO_VALIDATE_WEBHOOKS', 'true');
    try {
      expect(await service.validateTwilioWebhook(req)).toBe(true);
      vi.stubEnv('TWILIO_AUTH_TOKEN', 'replacement-test-token');
      expect(await service.validateTwilioWebhook(req)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('reserves the full enforced duration and permits only an allowlisted phone contact', async () => {
    appsModel.findOne.mockResolvedValue({
      call: {
        twilioPhoneNumber: '+4930123456',
        contacts: [
          {
            kind: 'phone',
            contactId: phoneContactId,
            name: 'Hausarzt',
            phoneNumber: '+4930987654',
            phoneType: 'landline',
          },
        ],
      },
    });
    aiUsageService.getMaxCallMinutes.mockResolvedValue(30);
    aiUsageService.createReservation.mockResolvedValue({
      reservationId: 'aa9051c7-a964-42a0-b530-52f31208d45d',
      reservedCostEur: 0.8721,
    });
    callModel.create.mockResolvedValue({});

    const result = await service.permitOutboundCall(device, phoneContactId);

    expect(result.callId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(result.params.Permit).toMatch(/^[0-9a-f-]{36}$/i);
    expect(result.token.split('.')).toHaveLength(3);
    expect(aiUsageService.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        organization: device.organization,
        provider: 'twilio',
        feature: 'phone_call_outgoing',
        estimatedCostEur: 30 * (0.004 + 0.0283) * 0.9,
      })
    );
    expect(callModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        phoneNumber: '+4930987654',
        callerId: '+4930123456',
        maxDurationSeconds: 1800,
      })
    );
  });

  it('permits an outbound call to a configured provider', async () => {
    appsModel.findOne.mockResolvedValue({
      call: { twilioPhoneNumber: '+4930123456', contacts: [] },
      providers: {
        entries: [
          {
            id: phoneContactId,
            name: 'Apotheke am Markt',
            phoneNumber: '+4930987654',
            phoneType: 'landline',
          },
        ],
      },
    });
    aiUsageService.getMaxCallMinutes.mockResolvedValue(15);
    aiUsageService.createReservation.mockResolvedValue({
      reservationId: 'aa9051c7-a964-42a0-b530-52f31208d45d',
      reservedCostEur: 0.5,
    });
    callModel.create.mockResolvedValue({});

    await service.permitOutboundCall(device, phoneContactId);

    expect(callModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        contactId: phoneContactId,
        contactName: 'Apotheke am Markt',
        phoneNumber: '+4930987654',
      })
    );
  });

  it('generates TwiML only from a single-use server-side permit', async () => {
    callModel.findOneAndUpdate.mockResolvedValue({
      callId: '2c1d6b28-2e38-4fb6-98f1-82b9e7f61ffc',
      callerId: '+4930123456',
      phoneNumber: '+4930987654',
      maxDurationSeconds: 900,
    });

    const xml = await service.outgoingTwiml({
      CallSid: `CA${'a'.repeat(32)}`,
      Permit: 'server-permit',
      From: `client:avmk_${device.id}`,
      CallStatus: 'initiated',
    });

    expect(callModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ permitId: 'server-permit', status: 'permitted' }),
      expect.any(Object),
      { new: true }
    );
    expect(xml).toContain('<Dial callerId="+4930123456" answerOnBridge="true" timeLimit="900">');
    expect(xml).toContain('>+4930987654</Number>');
    expect(xml).toContain('/v1/telephony/twilio/status?callId=');
  });

  it('rejects unknown incoming callers unless the patient explicitly allows them', async () => {
    appsModel.findOne.mockResolvedValue({
      patient: device.patient,
      organization: device.organization,
      call: { contacts: [], allowUnknownIncoming: false },
    });

    const xml = await service.incomingTwiml({
      CallSid: `CA${'b'.repeat(32)}`,
      To: '+4930123456',
      From: '+4930111111',
    });

    expect(xml).toContain('<Reject reason="rejected"');
    expect(devicesService.queryDevicesByUser).not.toHaveBeenCalled();
    expect(aiUsageService.createReservation).not.toHaveBeenCalled();
  });
});
