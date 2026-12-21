export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(400, code, message, details);

export const unauthorized = (code = 'UNAUTHORIZED', message = 'Authentification requise.') =>
  new AppError(401, code, message);

export const forbidden = (code = 'FORBIDDEN', message = "Tu n'es pas autorisé à faire cette action.") =>
  new AppError(403, code, message);

export const notFound = (code = 'NOT_FOUND', message = 'Ressource introuvable.') =>
  new AppError(404, code, message);

export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, details);

export const unprocessable = (code: string, message: string, details?: unknown) =>
  new AppError(422, code, message, details);

export const tooManyRequests = (code: string, message: string, details?: unknown) =>
  new AppError(429, code, message, details);

export const badGateway = (code: string, message: string, details?: unknown) =>
  new AppError(502, code, message, details);
