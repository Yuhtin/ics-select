import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SubmissionInputSchema, type SubmissionInput } from '@ics-select/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { UserThrottlerGuard } from '../common/throttle/user-throttler.guard.js';
import { ProblemActivityService } from './problem-activity.service.js';
import { ProblemProgressService } from './problem-progress.service.js';
import { ProblemSubmissionsService } from './problem-submissions.service.js';
import { ProblemsService } from './problems.service.js';
import { memberId, problemSlug, submissionId } from './route-params.js';

// An invalid body is answered with 400 here, in the standard error envelope.
function parseSubmission(body: unknown): SubmissionInput {
  const r = SubmissionInputSchema.safeParse(body);
  if (!r.success) {
    const detail = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new BadRequestException(`invalid body — ${detail}`);
  }
  return r.data;
}

/** The active seconds of a pulse: a whole number from 1 up. Anything else is answered with 400. */
function parseActivity(body: unknown): number {
  const seconds = typeof body === 'object' && body !== null ? (body as { seconds?: unknown }).seconds : undefined;
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1) {
    throw new BadRequestException('invalid body — seconds: expected a whole number of seconds, 1 or more');
  }
  return seconds;
}

/** Submits allowed per member per minute. Far above what solving by hand produces. */
export const SUBMIT_RATE_LIMIT = { limit: 30, ttl: 60_000 };

/** Problem opens and solution requests allowed per member per minute. A visit sends one open, and one solution request at most. */
export const PROGRESS_RATE_LIMIT = { limit: 60, ttl: 60_000 };
export const SOLUTION_RATE_LIMIT = { limit: 60, ttl: 60_000 };

/** Activity pulses allowed per member per minute: one every ten seconds, or the same six at once. A page sends two a minute. */
export const ACTIVITY_RATE_LIMIT = { limit: 6, ttl: 60_000 };

@Controller('problems')
export class ProblemsController {
  constructor(
    private readonly service: ProblemsService,
    private readonly submissions: ProblemSubmissionsService,
    private readonly progress: ProblemProgressService,
    private readonly activity: ProblemActivityService,
  ) {}

  /** Every problem, with the caller's own status on each. */
  @Get()
  list(@CurrentUser() user: JwtStrategyPayload) {
    return this.service.list(user.sub);
  }

  @Get(':slug')
  get(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string) {
    return this.service.getBySlug(problemSlug(slug), user.sub);
  }

  /** The full battery, fetched when the member submits. */
  @Get(':slug/cases')
  battery(@Param('slug') slug: string) {
    return this.submissions.getBattery(problemSlug(slug));
  }

  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: SUBMIT_RATE_LIMIT })
  @Post(':slug/submissions')
  submit(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string, @Body() body: unknown) {
    return this.submissions.create(user, problemSlug(slug), parseSubmission(body));
  }

  @Get(':slug/submissions')
  listSubmissions(
    @CurrentUser() user: JwtStrategyPayload,
    @Param('slug') slug: string,
    @Query('userId') userId?: unknown,
  ) {
    const named = typeof userId === 'string' && userId ? memberId(userId) : undefined;
    return this.submissions.list(user, problemSlug(slug), named);
  }

  @Get(':slug/submissions/:id')
  getSubmission(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string, @Param('id') id: string) {
    return this.submissions.get(user, problemSlug(slug), submissionId(id));
  }

  /** Called once when the member loads the problem: records the first open and returns their progress. */
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: PROGRESS_RATE_LIMIT })
  @Post(':slug/progress')
  open(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string) {
    return this.progress.open(user, problemSlug(slug));
  }

  /** The official solution. A POST: for a member who has not solved the problem, serving it records the view. */
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: SOLUTION_RATE_LIMIT })
  @Post(':slug/solution')
  @HttpCode(200)
  solution(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string) {
    return this.progress.openSolution(user, problemSlug(slug));
  }

  /** A pulse of the member's active time on the problem, sent while they work on it. */
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: ACTIVITY_RATE_LIMIT })
  @Post(':slug/activity')
  @HttpCode(204)
  pulse(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string, @Body() body: unknown): Promise<void> {
    return this.activity.record(user, problemSlug(slug), parseActivity(body));
  }
}
