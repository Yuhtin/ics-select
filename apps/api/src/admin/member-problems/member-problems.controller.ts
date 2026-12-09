import { Controller, Get, Param, Query } from '@nestjs/common';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { cycleId, memberId } from '../../problems/route-params.js';
import type { CockpitRange } from '../cockpit/cockpit.types.js';
import { MemberProblemsService } from './member-problems.service.js';

const VALID_RANGES = new Set<CockpitRange>(['cycle', '7d', 'all']);

@Roles('ADMIN')
@Controller('admin/member')
export class MemberProblemsController {
  constructor(private readonly svc: MemberProblemsService) {}

  /** The "Problems" section of one member: the strip, the per-topic rows and the detail of each topic. */
  @Get(':id/problems')
  get(@Param('id') id: string, @Query('cycleId') cycle?: unknown, @Query('range') rangeParam?: unknown) {
    const range: CockpitRange = VALID_RANGES.has(rangeParam as CockpitRange) ? (rangeParam as CockpitRange) : 'cycle';
    const named = typeof cycle === 'string' && cycle ? cycleId(cycle) : null;
    return this.svc.get(memberId(id), named, range);
  }
}
