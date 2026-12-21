import { z } from 'zod';
import { formatDateOnly, parseDateOnly } from './schedule';

export const uuidSchema = z.string().uuid();

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (format AAAA-MM-JJ).')
  .refine((value) => {
    try {
      return formatDateOnly(parseDateOnly(value)) === value;
    } catch {
      return false;
    }
  }, 'Date invalide.');

export const frequencySchema = z.enum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']);

export const operatorSchema = z.enum(['MTN_MOMO', 'AIRTEL_MONEY']);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const amountFcfaSchema = z.number().int().min(1, 'Le montant doit être supérieur à 0.').max(100_000_000);
