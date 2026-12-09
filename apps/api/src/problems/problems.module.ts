import { Module } from '@nestjs/common';
import { ProblemSubmissionsService } from './problem-submissions.service.js';
import { ProblemsController } from './problems.controller.js';
import { ProblemsService } from './problems.service.js';

@Module({ controllers: [ProblemsController], providers: [ProblemsService, ProblemSubmissionsService] })
export class ProblemsModule {}
