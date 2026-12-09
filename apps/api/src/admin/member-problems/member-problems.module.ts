import { Module } from '@nestjs/common';
import { MemberProblemsController } from './member-problems.controller.js';
import { MemberProblemsService } from './member-problems.service.js';

@Module({
  controllers: [MemberProblemsController],
  providers: [MemberProblemsService],
})
export class MemberProblemsModule {}
