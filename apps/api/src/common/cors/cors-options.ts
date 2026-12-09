import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';

/** Seconds a browser keeps the answer to a preflight request before asking again. */
export const CORS_MAX_AGE_SECONDS = 600;

/**
 * The CORS options of the API: the allowed origins, with credentials, the two
 * request headers the web app sends, and a preflight answer browsers reuse for
 * ten minutes.
 */
export function corsOptions(origins: string[]): CorsOptions {
  return {
    origin: origins,
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: CORS_MAX_AGE_SECONDS,
  };
}
