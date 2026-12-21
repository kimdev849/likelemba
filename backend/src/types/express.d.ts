import type { AuthUser } from '../middleware/auth';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      rawBody?: Buffer;
      requestId?: string;
    }
  }
}

export {};
