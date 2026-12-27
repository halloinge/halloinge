import express from 'express';
import expressWs from 'express-ws';

// Mount the router on the same HTTP server as the API.
export const app = express();
export const sockets = expressWs(app);
