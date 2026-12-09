import { Controller, Get, Param } from '@nestjs/common';
import { ProblemsService } from './problems.service.js';

@Controller('problems')
export class ProblemsController {
  constructor(private readonly service: ProblemsService) {}

  @Get(':slug')
  get(@Param('slug') slug: string) {
    return this.service.getBySlug(slug);
  }
}
