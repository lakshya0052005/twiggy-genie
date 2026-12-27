import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, GuardrailError } from '../utils/errors.js';
import { redactSensitiveData } from '../guardrails/index.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: true,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message
      }))
    });
    return;
  }

  if (err instanceof GuardrailError) {
    res.status(err.statusCode).json({
      error: true,
      code: err.code,
      message: err.message,
      details: redactSensitiveData(err.details),
      suggestions: err.suggestions
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: true,
      code: err.code,
      message: err.message,
      details: redactSensitiveData(err.details)
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('Unhandled error:', redactSensitiveData(message));
  res.status(500).json({
    error: true,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred'
  });
}
