import { Injectable, NotFoundException, type CanActivate, type ExecutionContext, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UserThrottlerGuard } from '../../common/throttle/user-throttler.guard';
import { ProblemActivityService } from '../../problems/problem-activity.service';
import { ProblemProgressService } from '../../problems/problem-progress.service';
import { ProblemSubmissionsService } from '../../problems/problem-submissions.service';
import { ProblemsController } from '../../problems/problems.controller';
import { ProblemsService } from '../../problems/problems.service';
import { MemberProblemsController } from './member-problems.controller';
import { MemberProblemsService } from './member-problems.service';

const MEMBER = 'cm1aaaaaaaaaaaaaaaaaaaaaa';
const CYCLE = 'cc1aaaaaaaaaaaaaaaaaaaaaa';
const SUBMISSION = 'cs1aaaaaaaaaaaaaaaaaaaaaa';

/** Stands for the authentication guard: the caller is whoever the test headers name. */
@Injectable()
class HeaderAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    req.user = { sub: req.headers['x-test-user'], role: req.headers['x-test-role'] };
    return true;
  }
}

describe('MemberProblemsController', () => {
  const svc = { get: jest.fn() };
  const ctrl = new MemberProblemsController(svc as any);
  beforeEach(() => {
    jest.clearAllMocks();
    svc.get.mockResolvedValue({ hasActivity: false });
  });

  it('asks for the member, with the active cycle and the cycle range by default', async () => {
    await ctrl.get(MEMBER);
    expect(svc.get).toHaveBeenCalledWith(MEMBER, null, 'cycle');
  });

  it.each(['cycle', '7d', 'all'])('passes the %s range and a named cycle through', async (range) => {
    await ctrl.get(MEMBER, CYCLE, range);
    expect(svc.get).toHaveBeenCalledWith(MEMBER, CYCLE, range);
  });

  it.each([undefined, '', 'month', ['7d'], { $ne: null }])('reads range %p as the cycle range', async (range) => {
    await ctrl.get(MEMBER, undefined, range);
    expect(svc.get).toHaveBeenCalledWith(MEMBER, null, 'cycle');
  });

  it.each(['', ['a'], { id: CYCLE }])('reads cycle %p as no cycle named', async (cycle) => {
    await ctrl.get(MEMBER, cycle);
    expect(svc.get).toHaveBeenCalledWith(MEMBER, null, 'cycle');
  });

  it.each(['a b', 'x'.repeat(65), 'a/b', "a'--"])('answers 404 to the member id %p before any query', (id) => {
    expect(() => ctrl.get(id)).toThrow(NotFoundException);
    expect(svc.get).not.toHaveBeenCalled();
  });

  it.each(['a b', 'x'.repeat(65), "c';--"])('answers 404 to the cycle id %p before any query', (cycle) => {
    expect(() => ctrl.get(MEMBER, cycle)).toThrow(NotFoundException);
    expect(svc.get).not.toHaveBeenCalled();
  });
});

describe('admin routes of the Problems section over HTTP', () => {
  let app: INestApplication;
  const section = { get: jest.fn() };
  const progress = { open: jest.fn(), openSolution: jest.fn() };
  const activity = { record: jest.fn() };
  const problems = { getBySlug: jest.fn(), list: jest.fn() };
  // The submission of member m1, read through the real service.
  const prisma = {
    problemSubmission: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    problemProgress: { createMany: jest.fn(), updateMany: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    problemTestCase: { findMany: jest.fn() },
    problem: { findUnique: jest.fn() },
    $transaction: jest.fn(),
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
  };

  const as = (role: 'ADMIN' | 'MEMBER', user: string) => (req: request.Test) =>
    req.set('x-test-role', role).set('x-test-user', user);

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 1_000 }])],
      controllers: [MemberProblemsController, ProblemsController],
      providers: [
        UserThrottlerGuard,
        { provide: MemberProblemsService, useValue: section },
        ProblemSubmissionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ProblemsService, useValue: problems },
        { provide: ProblemProgressService, useValue: progress },
        { provide: ProblemActivityService, useValue: activity },
        { provide: APP_GUARD, useClass: HeaderAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
  });
  afterAll(async () => app?.close());

  beforeEach(() => {
    jest.clearAllMocks();
    section.get.mockResolvedValue({ hasActivity: true, topics: [] });
    prisma.problemSubmission.findUnique.mockResolvedValue({
      id: SUBMISSION, userId: 'm1', problemId: 'p1', language: 'python', code: 'def f():\n    return 1\n',
      verdict: 'ACCEPTED', passedCases: 3, totalCases: 3, failedCase: null, batteryHash: null, elapsedMs: 9,
      evaluatedBy: 'BROWSER', verified: false, createdAt: new Date('2026-12-01T12:00:00Z'), problem: { slug: 'two-sum' },
    });
  });

  it('answers 403 to a member, their own section included, and runs no query', async () => {
    const own = await as('MEMBER', MEMBER)(request(app.getHttpServer()).get(`/admin/member/${MEMBER}/problems`));
    const other = await as('MEMBER', 'm2')(request(app.getHttpServer()).get(`/admin/member/${MEMBER}/problems?range=all`));
    expect(own.status).toBe(403);
    expect(other.status).toBe(403);
    expect(section.get).not.toHaveBeenCalled();
  });

  it('answers an admin with the section', async () => {
    const res = await as('ADMIN', 'a1')(request(app.getHttpServer()).get(`/admin/member/${MEMBER}/problems?range=7d&cycleId=${CYCLE}`));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hasActivity: true, topics: [] });
    expect(section.get).toHaveBeenCalledWith(MEMBER, CYCLE, '7d');
  });

  describe('the submission "View code" reads', () => {
    const read = () => request(app.getHttpServer()).get(`/problems/two-sum/submissions/${SUBMISSION}`);
    const nothingWritten = () => {
      expect(progress.open).not.toHaveBeenCalled();
      expect(progress.openSolution).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
      for (const write of Object.values(prisma.problemProgress)) expect(write).not.toHaveBeenCalled();
    };

    it('gives an admin the code of a member’s submission, and records nothing for the member', async () => {
      const res = await as('ADMIN', 'a1')(read());
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: SUBMISSION, code: 'def f():\n    return 1\n', verdict: 'ACCEPTED' });
      nothingWritten();
    });

    it('refuses a member reading another member’s submission with 404, and gives the owner their own', async () => {
      const other = await as('MEMBER', 'm2')(read());
      expect(other.status).toBe(404);
      expect(JSON.stringify(other.body)).not.toContain('def f');
      expect((await as('MEMBER', 'm1')(read())).status).toBe(200);
      nothingWritten();
    });
  });
});
