import { strictActions } from '../routes/strictActions.js';
import { stories } from '../apps/memoryStories.js';
import { calendarSyncRequest, receiveCalendar } from '../apps/calendarReceipts.js';
import { deviceCallback, deviceCallbackSchema } from '../telephony/callback.js';
import { everydayParams, featureResponse } from '../apps/everyday.js';
import { deviceEveryday } from '../apps/everyday.service.js';
import { getSession, sessionSchema } from './deviceSession.js';
import * as intakeBackground from "./intakeBackground.js";
import { spotifyConnectionStatusSchema, spotifyPlaybackTokenSchema } from '../apps/spotifyConnection.schemas.js';
import * as spotifyConnection from '../apps/spotifyConnection.controller.js';
import { replyToPhoto, photoReplySchema } from '../apps/familyMailbox.js';
import { greetingParams, readGreeting } from '../apps/videoGreetings.js';
import { listDeviceMailbox, markDeviceMailboxOpened, mailboxOpenedSchema } from '../apps/familyMailbox.js';
import { uploadScan, recognizeDocument } from '../documentScans/documentScans.controller.js';
import { scanUploadSchema, scanCaptureSchema } from '../documentScans/documentScans.schemas.js';
import { getDeviceIntakes, updateDeviceIntake, intakeUpdateSchema } from './medicationIntakes.js';
import { Router } from 'express';
import {
  buildRouterAndDocs,
  auth,
  validateBodyOrganization,
  validateDevice,
  validateOrganizationDelete,
} from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import { rateLimit } from 'express-rate-limit';
import { ledLightSchema } from './devices.validation.js';
import { genericResponseSchema } from './devices.schemas.js';
import * as devicesController from './devices.controller.js';
import * as devicePairingController from './devicePairing.controller.js';
import { deviceApiKeyAuth } from './deviceAuth.middleware.js';
import { deviceApiKeyAuthOrSkip, validateRelatedDevice } from './deviceAccess.middleware.js';
import * as deviceAccessController from './deviceAccess.controller.js';
import {
  claimPairingSchema,
  credentialRevokedResponseSchema,
  deviceIdParamSchema,
  deviceLastSeenResponseSchema,
  devicePhotoListResponseSchema,
  devicePhotoParamsSchema,
  devicePhotoHuntUpdateSchema,
  deviceDailyRoutineRecordedResponseSchema,
  deviceDailyRoutineResponseSchema,
  deviceMeResponseSchema,
  deviceNewsResponseSchema,
  deviceOfficialWarningsResponseSchema,
  exchangePairingSchema,
  pairingClaimedResponseSchema,
  pairingExchangeResponseSchema,
  pairingStartedResponseSchema,
  startPairingSchema,
  reconnectPairingSchema,
} from './devicePairing.schemas.js';

const pairingRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const documentRateLimiter = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false });

export const devicesRouteSpecs: RouteSpec[] = [
  { method: 'get', path: '/session', handler: getSession, responseSchema: sessionSchema, summary: 'Verify the current device and patient assignment' },
  { method: 'get', path: '/intake-background', validate: [deviceApiKeyAuth], handler: intakeBackground.getDeviceBackground, summary: 'Read paired device background capture request' },
  { method: 'get', path: '/intake-background/image', validate: [deviceApiKeyAuth], handler: intakeBackground.getDeviceBackgroundImage, summary: 'Read paired device saved background' },
  { method: 'post', path: '/intake-background', validate: [deviceApiKeyAuth], requestSchema: intakeBackground.backgroundUpdateSchema, handler: intakeBackground.updateBackgroundCapture, summary: 'Store background capture progress and JPEG' },
  { method: 'get', path: '/spotify/status', validate: [deviceApiKeyAuth], responseSchema: spotifyConnectionStatusSchema, handler: spotifyConnection.deviceStatus, summary: 'Read the assigned patient Spotify connection status' },
  { method: 'get', path: '/spotify/token', validate: [deviceApiKeyAuth], responseSchema: spotifyPlaybackTokenSchema, handler: spotifyConnection.deviceToken, summary: 'Get a short-lived Spotify playback token for the assigned patient' },
  {
    method: 'post', path: '/calendar-receipts', validate: [deviceApiKeyAuth],
    requestSchema: calendarSyncRequest, handler: receiveCalendar,
    summary: 'Report calendar delivery and confirmed reminders on this device',
  },
  {
    method: 'get', path: '/callback', handler: deviceCallback,
    summary: 'Read the callback status for the assigned patient',
  },
  {
    method: 'post', path: '/callback',
    requestSchema: { body: deviceCallbackSchema }, handler: deviceCallback,
    summary: 'Ask trusted contacts to call back or withdraw the request',
  },
  { method: 'post', path: '/mailbox/media/:entryId/reply', validate: [deviceApiKeyAuth], requestSchema: photoReplySchema, handler: replyToPhoto, summary: 'Send a heart or short voice reply for a family photo' },
  { method: 'get', path: '/stories', validate: [deviceApiKeyAuth], handler: stories(true), summary: 'List stories shared with the paired profile' },
  { method: 'get', path: '/stories/:storyId', validate: [deviceApiKeyAuth], handler: stories(true), summary: 'Read one shared story' },
  { method: 'get', path: '/video-greetings/:greetingId', validate: [deviceApiKeyAuth],
    requestSchema: { params: greetingParams }, handler: readGreeting, summary: 'Read an available greeting on a paired device' },
  { method: 'get', path: '/mailbox', validate: [deviceApiKeyAuth], handler: listDeviceMailbox, summary: 'List the paired patient family mailbox' },
  { method: 'post', path: '/mailbox/:kind/:entryId/opened', validate: [deviceApiKeyAuth], requestSchema: mailboxOpenedSchema, handler: markDeviceMailboxOpened, summary: 'Acknowledge a message opened on the paired device' },
  { method: 'post', path: '/document-scans', validate: [deviceApiKeyAuth, documentRateLimiter], requestSchema: scanUploadSchema, handler: uploadScan, summary: 'Store a document captured by the paired device' },
  { method: 'post', path: '/document-reading', validate: [deviceApiKeyAuth, documentRateLimiter], requestSchema: scanCaptureSchema, handler: recognizeDocument, summary: 'Read document text without storing the capture' },
  { method: 'get', path: '/medication-intakes', validate: [deviceApiKeyAuth], handler: getDeviceIntakes, summary: 'Read Memo intake schedule and results' },
  { method: 'post', path: '/medication-intakes/:key', validate: [deviceApiKeyAuth], requestSchema: intakeUpdateSchema, handler: updateDeviceIntake, summary: 'Persist an intake observation or voice feedback' },
  {
    method: 'get',
    path: '/everyday/:feature',
    validate: [deviceApiKeyAuth],
    requestSchema: everydayParams,
    responseSchema: featureResponse,
    handler: deviceEveryday,
    summary: 'Read configured TV, transport, meals, recipes or instructions',
  },
  {
    method: 'get',
    path: '/news',
    validate: [deviceApiKeyAuth],
    responseSchema: deviceNewsResponseSchema,
    handler: devicePairingController.getCurrentDeviceNews,
    summary: 'Get current articles from the configured RSS news sources',
  },
  {
    method: 'get',
    path: '/official-warnings',
    validate: [deviceApiKeyAuth],
    responseSchema: deviceOfficialWarningsResponseSchema,
    handler: devicePairingController.getCurrentDeviceOfficialWarnings,
    summary: 'Get current official warnings for the configured district',
  },
  {
    method: 'post',
    path: '/daily-routine-responses',
    validate: [deviceApiKeyAuth],
    requestSchema: deviceDailyRoutineResponseSchema,
    responseSchema: deviceDailyRoutineRecordedResponseSchema,
    handler: devicePairingController.recordCurrentDeviceDailyRoutineResponse,
    summary: 'Record a proactive check-in or daily-routine response',
  },
  {
    method: 'get',
    path: '/',
    validate: [deviceApiKeyAuthOrSkip],
    handler: deviceAccessController.listRelatedDevices,
    privateDocs: true,
    summary: 'List devices related to the paired device patient',
  },
  {
    method: 'post',
    path: '/ledlight/:deviceId',
    validate: [deviceApiKeyAuthOrSkip, validateRelatedDevice],
    requestSchema: ledLightSchema,
    responseSchema: genericResponseSchema,
    handler: devicesController.ledLight,
    privateDocs: true,
    summary: 'Set an LED on a device assigned to the same patient',
  },
  {
    method: 'post',
    path: '/photo-hunt',
    validate: [deviceApiKeyAuth],
    requestSchema: devicePhotoHuntUpdateSchema,
    responseSchema: genericResponseSchema,
    handler: devicePairingController.updateCurrentDevicePhotoHunt,
    summary: 'Update the authenticated device photo hunt',
  },
  {
    method: 'get',
    path: '/photos',
    validate: [deviceApiKeyAuth],
    responseSchema: devicePhotoListResponseSchema,
    handler: devicePairingController.listCurrentDevicePhotos,
    summary: 'List photos for the authenticated device patient',
  },
  {
    method: 'get',
    path: '/photos/:photoId',
    validate: [deviceApiKeyAuth],
    requestSchema: devicePhotoParamsSchema,
    handler: devicePairingController.getCurrentDevicePhoto,
    summary: 'Get a photo for the authenticated device patient',
  },
  {
    method: 'post',
    path: '/pair',
    validate: [pairingRateLimiter],
    requestSchema: startPairingSchema,
    responseSchema: pairingStartedResponseSchema,
    handler: devicePairingController.startPairing,
    summary: 'Start AvatarMediKi pairing',
    description: 'Create a short-lived pairing session on an unpaired AvatarMediKi device.',
  },
  {
    method: 'post',
    path: '/pair/:pairingId/claim',
    validate: [auth('manageUsers'), validateBodyOrganization, validateOrganizationDelete],
    requestSchema: claimPairingSchema,
    responseSchema: pairingClaimedResponseSchema,
    handler: devicePairingController.claimPairing,
    summary: 'Claim an AvatarMediKi pairing',
    description:
      'Claim a pairing session for the authenticated caretaker organization. Patient assignment remains optional.',
  },
  {
    method: 'post',
    path: '/pair/:pairingId/exchange',
    validate: [pairingRateLimiter],
    requestSchema: exchangePairingSchema,
    responseSchema: pairingExchangeResponseSchema,
    handler: devicePairingController.exchangePairing,
    summary: 'Exchange an approved pairing',
    description: 'Poll an approved pairing and receive the device API key exactly once.',
  },
  {
    method: 'get',
    path: '/me',
    validate: [deviceApiKeyAuth],
    responseSchema: deviceMeResponseSchema,
    handler: devicePairingController.getCurrentDevice,
    summary: 'Get the authenticated device',
    description: 'Return only the device identified by X-Device-Key.',
  },
  {
    method: 'post',
    path: '/:deviceId/reconnect',
    validate: [auth('manageUsers'), validateDevice, validateOrganizationDelete, pairingRateLimiter],
    requestSchema: reconnectPairingSchema,
    responseSchema: pairingClaimedResponseSchema,
    handler: devicePairingController.reconnectPairing,
    summary: 'Reconnect an existing AvatarMediKi using a new QR code',
    description: 'Keep the device and patient assignment. Replace the old key only when the approved pairing is exchanged.',
  },
  {
    method: 'get',
    path: '/:deviceId/last-seen',
    validate: [auth('getUsers'), validateDevice],
    requestSchema: deviceIdParamSchema,
    responseSchema: deviceLastSeenResponseSchema,
    handler: devicePairingController.getDeviceLastSeen,
    summary: 'Get the last AvatarMediKi API contact',
    description: 'Return the last time the paired device authenticated with the companion API.',
  },
  {
    method: 'delete',
    path: '/:deviceId/device-key',
    validate: [auth('manageUsers'), validateDevice, validateOrganizationDelete],
    requestSchema: deviceIdParamSchema,
    responseSchema: credentialRevokedResponseSchema,
    handler: devicePairingController.revokeDeviceCredential,
    summary: 'Revoke an AvatarMediKi device key',
    description: 'Immediately revoke the active device credential. Pairing is required before the device can reconnect.',
  },
  {
    method: 'post',
    path: '/ledlight/:deviceId',
    validate: [auth('getUsers'), validateDevice],
    requestSchema: ledLightSchema,
    responseSchema: genericResponseSchema,
    handler: devicesController.ledLight,
    summary: 'Set LED light on device',
    description: 'Turn the device LED on or off, or set its color/brightness.',
  },
];

const router = Router();
buildRouterAndDocs(router, devicesRouteSpecs.map(strictActions), '/devices', ['Devices']);

export default router;
