import { Module } from '@nestjs/common';
import { ProblemActivityService } from './problem-activity.service.js';
import { ProblemProgressService } from './problem-progress.service.js';
import { ProblemSubmissionsService } from './problem-submissions.service.js';
import { ProblemsController } from './problems.controller.js';
import { ProblemsService } from './problems.service.js';

@Module({
  controllers: [ProblemsController],
  providers: [ProblemsService, ProblemSubmissionsService, ProblemProgressService, ProblemActivityService],
})
export class ProblemsModule {}
