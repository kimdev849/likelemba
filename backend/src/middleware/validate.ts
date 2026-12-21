import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { AppError } from '../shared/errors';

type Schemas = {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
};

/**
 * Validate request parts with Zod. Validated values replace the request parts
 * (so handlers always read typed, normalized input).
 */
export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      // Express 5 defines query/params as getters: shadow them with own values.
      const setPart = (key: 'params' | 'query', value: unknown) => {
        Object.defineProperty(req, key, { value, writable: true, configurable: true, enumerable: true });
      };
      if (schemas.params) setPart('params', schemas.params.parse(req.params));
      if (schemas.query) setPart('query', schemas.query.parse(req.query));
      if (schemas.body) req.body = schemas.body.parse(req.body ?? {}) as any;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const details = error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        }));
        next(new AppError(400, 'VALIDATION_ERROR', 'Les données envoyées sont invalides.', details));
        return;
      }
      next(error);
    }
  };
}
