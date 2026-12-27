import {
  config,
  iotdeviceRoute,
  iotDevicesService,
  organizationsRoute,
  tokensRoute,
} from '@internetderdinge/api';
import express from 'express';
import { sockets } from '../../webSockets.js';

import usersRoute from './companionUsers.route.js';
import { accountsRoute } from '@internetderdinge/api';
import devicesRoute from './deviceSettings.route.js';
import companionDevicesRoute from '../../devices/devices.route.js';
import deviceCalendarRoute from '../../devices/deviceCalendar.route.js';
import deviceYoutubeRoute from '../../devices/deviceYoutube.route.js';
import homeAssistantRoute from '../../homeAssistant/remote.route.js';
import appsRoute from '../../apps/apps.route.js';
import marketplaceRoute from '../../marketplace/marketplace.route.js';
import detectionEventsRoute from '../../detectionEvents/detectionEvents.route.js';
import aiUsageRoute from '../../aiUsage/aiUsage.route.js';
import storageUsageRoute from '../../storageUsage/storageUsage.route.js';
import { mobilePush } from '../../notifications/mobilePush.js';
import telephonyRoute from '../../telephony/telephony.route.js';
import fhirRoute from '../../fhir/fhir.route.js';
import { callWebSocket } from './calls.ws.js';
import { companionSyncWebSocket } from './companionSync.ws.js';
interface RouteDefinition {
  path: string;
  route: express.Router;
}

const router = express.Router();
sockets.applyTo(router);

const defaultRoutes: RouteDefinition[] = [
  { path: '/home-assistant', route: homeAssistantRoute },
  { path: '/users', route: usersRoute },
  { path: '/apps', route: appsRoute },
  { path: '/marketplace', route: marketplaceRoute },
  { path: '/detection-events', route: detectionEventsRoute },
  { path: '/ai-usage', route: aiUsageRoute },
  { path: '/storage-usage', route: storageUsageRoute },
  { path: '/telephony', route: telephonyRoute },
  { path: '/mobile/push', route: mobilePush },
  { path: '/fhir/R4', route: fhirRoute },
  { path: '/accounts', route: accountsRoute },
  { path: '/tokens', route: tokensRoute },
  { path: '/organizations', route: organizationsRoute },

  { path: '/devices/youtube', route: deviceYoutubeRoute },
  { path: '/devices', route: companionDevicesRoute },
  { path: '/devices', route: devicesRoute },
  { path: '/calendars', route: deviceCalendarRoute },
  { path: '/iotdevice', route: iotdeviceRoute },
  { path: '/iotdevices', route: iotdeviceRoute },
];

const devRoutes: RouteDefinition[] = [
  /* { path: '/docs', route: docsRoute } */
];

defaultRoutes.forEach(({ path, route }) => {
  router.use(path, route);
});

/* istanbul ignore next */
if (config.env === 'development') {
  devRoutes.forEach(({ path, route }) => {
    router.use(path, route);
  });
}

// WebSocket endpoint for live device events (no '/ws' prefix)
router.ws('/devices/:deviceId/events/live', iotDevicesService.liveEventsWs);
router.ws('/calls', callWebSocket);
// Device Express proxies /calls to this alias on the same relay.
router.ws('/companion/ws/calls', callWebSocket);
router.ws('/companion/ws/sync', companionSyncWebSocket);
// Keep the documented legacy device URL working while deployments migrate.
router.ws('/companion/ws/devices', companionSyncWebSocket);
/*
// now this will work:
router.ws('/ws', (ws, req) => {
  ws.on('message', (msg) => {
    console.log(`Received: ${msg}`);
    ws.send(`Echo: ${msg}`);
  });
  console.log(`WS from ${req.ip}`);
}); */

export default router;
