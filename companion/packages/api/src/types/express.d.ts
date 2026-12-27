import type { AccountUser } from '@internetderdinge/api';
import type { MessageDocument } from '../messages/messages.model.js';

declare global {
  namespace Express {
    interface Request {
      auth?: { sub: string; exp?: number; [claim: string]: unknown };
      currentUser?: AccountUser;
      currentMessage?: MessageDocument;
    }
  }
}
