import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { SubmissionInputSchema, type SubmissionInput } from '@ics-select/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { ProblemSubmissionsService } from './problem-submissions.service.js';
import { ProblemsService } from './problems.service.js';

// An invalid body is answered with 400 here, in the standard error envelope.
function parseSubmission(body: unknown): SubmissionInput {
  const r = SubmissionInputSchema.safeParse(body);
  if (!r.success) {
    const detail = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new BadRequestException(`invalid body — ${detail}`);
  }
  return r.data;
}

@Controller('problems')
export class ProblemsController {
  constructor(
    private readonly service: ProblemsService,
    private readonly submissions: ProblemSubmissionsService,
  ) {}

  @Get(':slug')
  get(@Param('slug') slug: string) {
    return this.service.getBySlug(slug);
  }

  /** The full battery, fetched when the member submits. */
  @Get(':slug/cases')
  battery(@Param('slug') slug: string) {
    return this.submissions.getBattery(slug);
  }

  @Post(':slug/submissions')
  submit(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string, @Body() body: unknown) {
    return this.submissions.create(user, slug, parseSubmission(body));
  }

  @Get(':slug/submissions')
  listSubmissions(
    @CurrentUser() user: JwtStrategyPayload,
    @Param('slug') slug: string,
    @Query('userId') userId?: unknown,
  ) {
    return this.submissions.list(user, slug, typeof userId === 'string' && userId ? userId : undefined);
  }

  @Get(':slug/submissions/:id')
  getSubmission(@CurrentUser() user: JwtStrategyPayload, @Param('slug') slug: string, @Param('id') id: string) {
    return this.submissions.get(user, slug, id);
  }
}
