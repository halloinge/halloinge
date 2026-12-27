import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { database, identity, rolesClaim } from './directory.js';
import { authService } from './session.js';

// Shared routes apply their organization and admin validators after auth().
export default function auth(..._rights: string[]): RequestHandler {
  return async function authMiddleware(req, res, next) {
    try {
      const key = req.headers['x-api-key'];
      const authorization = req.headers.authorization;
      if (typeof key === 'string' && /^[a-f0-9]{64}$/i.test(key) && !authorization) {
        const token = await database()
          .collection('tokens')
          .findOne({
            value: createHash('sha256').update(key).digest('hex'),
            $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
          });
        if (token?.owner) {
          const binding = await database().collection('companionIdentities').findOne({ owner: token.owner });
          req.auth = {
            id: token.owner,
            sub: token.owner,
            type: 'api',
            tokenId: token._id,
            [rolesClaim]: binding?.roles ?? [],
          };
          return next();
        }
      } else if (!key && authorization?.startsWith('Bearer ')) {
        // Never fall back to the handshake cookie when a WS frame has an invalid bearer.
        const session = await authService().api.getSession({ headers: new Headers({ authorization }) });
        if (session) {
          const { sub, roles } = await identity(session.user.id);
          req.auth = {
            id: sub,
            sub,
            type: 'session',
            sessionId: session.session.id,
            [rolesClaim]: roles,
            exp: Math.floor(session.session.expiresAt.getTime() / 1000),
          };
          return next();
        }
      }
      res.status(401).send({ message: 'Authentication required' });
    } catch (error) {
      next(error);
    }
  };
}
