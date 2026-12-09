import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

export const RATE_LIMITED_CODE = 'RATE_LIMITED';

/**
 * Throttles per signed-in user instead of per address: members often share
 * one campus address. The global auth guard has already run, so the request
 * carries the JWT payload. Answers 429 in the standard error envelope.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const userId = req.user?.sub;
    return typeof userId === 'string' && userId ? `user:${userId}` : super.getTracker(req);
  }

  protected override async throwThrottlingException(): Promise<void> {
    throw new HttpException(
      { error: { code: RATE_LIMITED_CODE, message: 'Too many requests. Try again in a moment.' } },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
