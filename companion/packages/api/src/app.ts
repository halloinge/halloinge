import providerKeys from './providerKeys/routes.js';
import { mountAuth } from './auth/session.js';
import { logger, authLimiter, ApiError } from '@internetderdinge/api';
import express from 'express';
import type { NextFunction } from 'express';
import helmet from 'helmet';
// import xss from 'xss-clean';
import compression from 'compression';
import cors from 'cors';
import type { CorsOptions } from 'cors';
import * as Sentry from '@sentry/node';
import httpStatus from 'http-status';
import { createRequire } from 'node:module';

import { config } from '@internetderdinge/api';
import * as ztoapi from '@asteasolutions/zod-to-openapi';
const { OpenApiGeneratorV3 } = ztoapi;
import { registry } from '@internetderdinge/api';
import './internetderdinge.extensions.js';
import routes from './routes/v1/index.js';
import { errorConverter, errorHandler } from '@internetderdinge/api';

import { app } from './webSockets.js';

import swaggerUi from 'swagger-ui-express';

const require = createRequire(import.meta.url);
const packageJson = require('../package.json') as { name: string; version: string };

// Dokploy forwards public requests through Traefik and the companion nginx.
// Direct installations must ignore forwarding headers by default.
const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
if (Number.isSafeInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);

const generator = new OpenApiGeneratorV3(registry.definitions);

const tags = [
  { name: 'Accounts', description: 'Authentication and authorization' },
  { name: 'Users', description: 'User management for users of an Organization' },
  { name: 'Apps', description: 'Patient-specific application settings' },
  { name: 'Detection Events', description: 'Background detection results and evidence' },
  { name: 'AI Usage', description: 'Organization AI token usage, cost budgets, and enforcement' },
  { name: 'Organizations', description: 'Organization management' },
  { name: 'Calendars', description: 'Read-only medication plan access for paired devices' },
  { name: 'Devices', description: 'Device management for IoT devices' },
  { name: 'IoTDevice', description: 'IoT device management' },
];

const openApiDoc = generator.generateDocument({
  openapi: '3.0.3',
  info: { title: 'AvatarMediKi Companion API', version: '1.0.0' },
  servers: [{ url: 'https://api.omat.wirewire.de/v1' }],
  security: [{ bearerAuth: [] }],
  tags,
});

// Device pairing deliberately uses a separate credential from caretaker session/API tokens.
openApiDoc.components ??= {};
openApiDoc.components.securitySchemes ??= {};
openApiDoc.components.securitySchemes.deviceKey = {
  type: 'apiKey',
  in: 'header',
  name: 'X-Device-Key',
};

const setPathSecurity = (path: string, method: string, security: Array<Record<string, string[]>>) => {
  const operation = (openApiDoc.paths?.[path] as any)?.[method];
  if (operation) operation.security = security;
};
setPathSecurity('/devices/pair', 'post', []);
setPathSecurity('/devices/pair/{pairingId}/exchange', 'post', []);
setPathSecurity('/devices/pair/{pairingId}/claim', 'post', [{ bearerAuth: [] }, { 'x-api-key': [] }]);
setPathSecurity('/devices/session', 'get', [{ deviceKey: [] }]);
setPathSecurity('/devices/me', 'get', [{ deviceKey: [] }]);
setPathSecurity('/devices/spotify/status', 'get', [{ deviceKey: [] }]);
setPathSecurity('/devices/spotify/token', 'get', [{ deviceKey: [] }]);
setPathSecurity('/apps/spotify/authorize', 'get', []);
setPathSecurity('/apps/spotify/callback', 'get', []);
setPathSecurity('/ai-usage/device/reservations', 'post', [{ deviceKey: [] }]);
setPathSecurity('/ai-usage/device/reservations/{reservationId}/settle', 'post', [{ deviceKey: [] }]);
setPathSecurity('/ai-usage/device/reservations/{reservationId}', 'delete', [{ deviceKey: [] }]);

const options = {
  customCss: `
    .swagger-ui .topbar { display: none }
    /* .swagger-ui .btn.authorize { background-color: #007bff; } */
    .swagger-ui .scheme-container { border-color: #007bff; }
    .swagger-ui .info .title { color: #007bff; }
  `,
};

app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDoc, options));
app.get('/openapi.json', (_req, res) => res.json(openApiDoc));

// ───── SENTRY ────────────────────────────────────────────────────────────────
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN) && config.env !== 'test',
  release: process.env.SENTRY_RELEASE || `${packageJson.name}@${packageJson.version}`,
  environment: process.env.SENTRY_ENVIRONMENT || config.env,
  sendDefaultPii: false,
  maxBreadcrumbs: 0,
  beforeSend: (event) => ({
    type: event.type,
    event_id: event.event_id,
    timestamp: event.timestamp,
    release: event.release,
    environment: event.environment,
    level: event.level,
    message: 'Companion API error',
  }),
  beforeSendTransaction: () => null,
});

// Do not log request URLs, headers, payloads or error text.
if (config.env !== 'test') {
  app.use((req, res, next) => {
    res.once('finish', () => logger.info(`HTTP ${req.method} ${res.statusCode}`));
    next();
  });
}

// ───── SECURITY & PARSERS ────────────────────────────────────────────────────
app.use(helmet());
// ───── CORS ──────────────────────────────────────────────────────────────────
const whitelist = new Set(
  (process.env.CORS_WHITELIST ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const corsOptions: CorsOptions = {
  credentials: true,
  origin(origin, callback) {
    const isLocalDeviceWeb = config.env === 'development' && origin === 'http://localhost:3203';
    if (!origin || origin === process.env.BETTER_AUTH_URL || whitelist.has(origin) || isLocalDeviceWeb) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
};
const checkCors = cors(corsOptions);
app.use((req, res, next) => {
  // Apple's form_post is a top-level navigation, not a credentialed API origin.
  // Leave the OAuth state, nonce and token checks to the configured auth handler.
  if (req.method === 'POST' && req.path === '/v1/auth/callback/apple' &&
      req.get('origin') === 'https://appleid.apple.com' && process.env.COMPANION_APPLE_CLIENT_ID &&
      process.env.COMPANION_APPLE_CLIENT_SECRET && req.is('application/x-www-form-urlencoded')) return next();
  return checkCors(req, res, next);
});

// ───── RATE LIMITER ──────────────────────────────────────────────────────────
if (config.env === 'production') {
  app.use('/v1/auth', authLimiter);
}

// ───── ROUTES & DASHBOARD ───────────────────────────────────────────────────
mountAuth(app);
app.use('/v1/provider-keys', providerKeys);
// Community actions and installation receipts are small JSON requests.
app.use('/v1/marketplace', express.json({ limit: '80kb' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));


// app.use(xss());
app.use(compression());

app.use('/v1', routes);

// ───── HEALTHCHECK ───────────────────────────────────────────────────────────
const healthMessage = `AvatarMediKi Companion API v${process.env.npm_package_version} env: ${config.env}`;
app.get('/', (_req, res) => res.send(healthMessage));
app.get('/health', (_req, res) => res.send(healthMessage));

// ───── ERROR HANDLING ────────────────────────────────────────────────────────
app.use((_req, _res, next: NextFunction) => {
  next(new ApiError(httpStatus.NOT_FOUND, 'Not found'));
});
app.use(errorConverter);
app.use(errorHandler);

export default app;
