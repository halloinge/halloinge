import { register } from 'node:module';

// Install the compatibility boundary before loading any shared routes.
register('./auth/shared-resolver.mjs', import.meta.url);
await import('./server.js');
