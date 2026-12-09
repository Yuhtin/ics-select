import { BadRequestException, NotFoundException, RequestMethod } from '@nestjs/common';
import { SUBMISSION_CODE_MAX_LENGTH } from '@ics-select/shared';
import { UserThrottlerGuard } from '../common/throttle/user-throttler.guard';
import { PROGRESS_RATE_LIMIT, ProblemsController, SOLUTION_RATE_LIMIT, SUBMIT_RATE_LIMIT } from './problems.controller';

const member = { sub: 'm1', role: 'MEMBER' } as any;
const M2 = 'cm2aaaaaaaaaaaaaaaaaaaaaa';
const S1 = 'cs1aaaaaaaaaaaaaaaaaaaaaa';
const accepted = {
  language: 'python', code: 'def two_sum(nums, target):\n    return [0, 1]\n',
  verdict: 'ACCEPTED', passed: 3, total: 3, batteryHash: 'ab'.repeat(32), failedCase: null, elapsedMs: 9,
};
const wrong = {
  ...accepted, verdict: 'WRONG_ANSWER', passed: 1,
  failedCase: { index: 1, actual: [0, 1], actualOmitted: false, error: null },
};

const constraint = {
  ...wrong, verdict: 'CONSTRAINT_VIOLATED',
  failedCase: { index: 1, actual: null, actualOmitted: false, error: 'used a forbidden call' },
};

describe('ProblemsController', () => {
  const service = { getBySlug: jest.fn(), list: jest.fn(), comingSoon: jest.fn() };
  const submissions = { getBattery: jest.fn(), create: jest.fn(), list: jest.fn(), get: jest.fn() };
  const progress = { open: jest.fn(), openSolution: jest.fn() };
  const ctrl = new ProblemsController(service as any, submissions as any, progress as any);
  beforeEach(() => jest.clearAllMocks());

  it('lists the problems with the status of the caller', async () => {
    service.list.mockResolvedValue([{ slug: 'two-sum', status: 'SOLVED' }]);
    await expect(ctrl.list(member)).resolves.toEqual([{ slug: 'two-sum', status: 'SOLVED' }]);
    expect(service.list).toHaveBeenCalledWith('m1');
  });

  it('returns the problems still to come', async () => {
    service.comingSoon.mockResolvedValue([{ title: '3Sum' }]);
    await expect(ctrl.comingSoon()).resolves.toEqual([{ title: '3Sum' }]);
    expect(service.getBySlug).not.toHaveBeenCalled();
  });

  it('routes coming-soon ahead of the slug route, and no slug route takes it as a slug', () => {
    const routes = Object.getOwnPropertyNames(ProblemsController.prototype)
      .filter((name) => Reflect.getMetadata('method', (ctrl as any)[name]) === RequestMethod.GET)
      .map((name) => Reflect.getMetadata('path', (ctrl as any)[name]));
    expect(routes.indexOf('coming-soon')).toBeGreaterThanOrEqual(0);
    expect(routes.indexOf('coming-soon')).toBeLessThan(routes.indexOf(':slug'));
    expect(() => ctrl.get('coming-soon')).toThrow(NotFoundException);
    expect(() => ctrl.battery('coming-soon')).toThrow(NotFoundException);
    expect(service.getBySlug).not.toHaveBeenCalled();
  });

  it('returns the problem for the slug', async () => {
    service.getBySlug.mockResolvedValue({ slug: 'two-sum' });
    await expect(ctrl.get('two-sum')).resolves.toEqual({ slug: 'two-sum' });
    expect(service.getBySlug).toHaveBeenCalledWith('two-sum');
  });

  it('propagates 404 for an unknown slug', async () => {
    service.getBySlug.mockRejectedValue(new NotFoundException('problem not found'));
    await expect(ctrl.get('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns the battery for the slug', async () => {
    submissions.getBattery.mockResolvedValue({ cases: [] });
    await expect(ctrl.battery('two-sum')).resolves.toEqual({ cases: [] });
    expect(submissions.getBattery).toHaveBeenCalledWith('two-sum');
  });

  it.each([accepted, wrong, constraint])('passes a valid submission through', (body) => {
    ctrl.submit(member, 'two-sum', body);
    expect(submissions.create).toHaveBeenCalledWith(member, 'two-sum', body);
  });

  it.each([
    ['a verdict outside the enum', { ...accepted, verdict: 'PASSED' }],
    ['passed above total', { ...accepted, passed: 4 }],
    ['accepted without every case passed', { ...accepted, passed: 2 }],
    ['a failure without its failing case', { ...wrong, failedCase: null }],
    ['code above the limit', { ...accepted, code: 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1) }],
    ['an unknown language', { ...accepted, language: 'ruby' }],
    ['an extra field', { ...accepted, verified: true }],
    ['no battery fingerprint', { ...accepted, batteryHash: undefined }],
    ['a malformed battery fingerprint', { ...accepted, batteryHash: 'xyz' }],
    ['code with U+0000', { ...accepted, code: 'x = "\u0000"' }],
    ['code with an unpaired surrogate', { ...accepted, code: 'x = "\ud800"' }],
    ['a message with U+0000', { ...constraint, failedCase: { ...constraint.failedCase, error: 'a\u0000' } }],
    ['an output with an unpaired surrogate', { ...wrong, failedCase: { ...wrong.failedCase, actual: ['\udc00'] } }],
    ['an output key with U+0000', { ...wrong, failedCase: { ...wrong.failedCase, actual: { 'k\u0000': 1 } } }],
    ['an empty body', undefined],
  ])('rejects %s with 400', (_label, body) => {
    expect(() => ctrl.submit(member, 'two-sum', body)).toThrow(BadRequestException);
    expect(submissions.create).not.toHaveBeenCalled();
  });

  it('names the offending field in the 400 message', () => {
    expect(() => ctrl.submit(member, 'two-sum', { ...accepted, verdict: 'PASSED' })).toThrow(/invalid body — verdict:/);
  });

  it('limits Submit per member with the user throttler', () => {
    const guards = Reflect.getMetadata('__guards__', ProblemsController.prototype.submit);
    expect(guards).toEqual([UserThrottlerGuard]);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', ProblemsController.prototype.submit)).toBe(SUBMIT_RATE_LIMIT.limit);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', ProblemsController.prototype.submit)).toBe(SUBMIT_RATE_LIMIT.ttl);
    expect(SUBMIT_RATE_LIMIT.limit / (SUBMIT_RATE_LIMIT.ttl / 60_000)).toBeGreaterThanOrEqual(20);
    for (const read of ['get', 'battery', 'listSubmissions', 'getSubmission'] as const) {
      expect(Reflect.getMetadata('__guards__', ProblemsController.prototype[read])).toBeUndefined();
    }
  });

  it('lists the caller’s submissions by default', () => {
    ctrl.listSubmissions(member, 'two-sum');
    expect(submissions.list).toHaveBeenCalledWith(member, 'two-sum', undefined);
  });

  it('forwards a userId filter and ignores a repeated one', () => {
    ctrl.listSubmissions(member, 'two-sum', M2);
    expect(submissions.list).toHaveBeenLastCalledWith(member, 'two-sum', M2);
    ctrl.listSubmissions(member, 'two-sum', ['a', 'b']);
    expect(submissions.list).toHaveBeenLastCalledWith(member, 'two-sum', undefined);
  });

  const BAD_SLUGS = ['two-sum\u0000', '\u0000', 'Two-Sum', 'two_sum', 'two--sum', '-two', 'two sum', '../x', 'a'.repeat(101)];
  const BAD_IDS = ['s1\u0000', '\u0000', 's 1', ' s1', 's1\n', "s1'", 's1;', 's/1', 's.1', 'é1', 'a'.repeat(65)];

  it.each(BAD_SLUGS)('answers 404 for the slug %j before any query', (slug) => {
    expect(() => ctrl.get(slug)).toThrow(NotFoundException);
    expect(() => ctrl.battery(slug)).toThrow(NotFoundException);
    expect(() => ctrl.submit(member, slug, accepted)).toThrow(NotFoundException);
    expect(() => ctrl.listSubmissions(member, slug)).toThrow(NotFoundException);
    expect(() => ctrl.getSubmission(member, slug, S1)).toThrow(NotFoundException);
    expect(() => ctrl.open(member, slug)).toThrow(NotFoundException);
    expect(() => ctrl.solution(member, slug)).toThrow(NotFoundException);
    for (const fn of [service.getBySlug, ...Object.values(submissions), ...Object.values(progress)]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it.each(BAD_IDS)('answers 404 for the submission id %j before any query', (id) => {
    expect(() => ctrl.getSubmission(member, 'two-sum', id)).toThrow(NotFoundException);
    expect(submissions.get).not.toHaveBeenCalled();
  });

  it.each(BAD_IDS)('answers 404 for the userId %j before any query', (id) => {
    expect(() => ctrl.listSubmissions(member, 'two-sum', id)).toThrow(NotFoundException);
    expect(submissions.list).not.toHaveBeenCalled();
  });

  it('accepts the slugs and ids this schema produces', () => {
    service.getBySlug.mockResolvedValue({});
    for (const slug of ['two-sum', 'product-of-array-except-self', '3sum', 'a']) void ctrl.get(slug);
    expect(service.getBySlug).toHaveBeenCalledTimes(4);
    const ids = ['cmb1x2y3z0000abcd1234efgh', 'seed-admin', 'user_1', 'S1', 'a', 'a'.repeat(64)];
    for (const id of ids) {
      ctrl.getSubmission(member, 'two-sum', id);
      ctrl.listSubmissions(member, 'two-sum', id);
      expect(submissions.get).toHaveBeenLastCalledWith(member, 'two-sum', id);
      expect(submissions.list).toHaveBeenLastCalledWith(member, 'two-sum', id);
    }
  });

  it('reads one submission', () => {
    ctrl.getSubmission(member, 'two-sum', S1);
    expect(submissions.get).toHaveBeenCalledWith(member, 'two-sum', S1);
  });

  it('records the open for the caller and returns their progress', async () => {
    const state = { firstOpenedAt: '2026-12-09T15:00:00.000Z', solutionViewedAt: null, firstSolvedAt: null };
    progress.open.mockResolvedValue(state);
    await expect(ctrl.open(member, 'two-sum')).resolves.toEqual(state);
    expect(progress.open).toHaveBeenCalledWith(member, 'two-sum');
  });

  it('serves the solution for the caller, answering 200', async () => {
    const served = { code: 'def two_sum(): ...', explanation: 'x', progress: {} };
    progress.openSolution.mockResolvedValue(served);
    await expect(ctrl.solution(member, 'two-sum')).resolves.toEqual(served);
    expect(progress.openSolution).toHaveBeenCalledWith(member, 'two-sum');
    expect(Reflect.getMetadata('__httpCode__', ProblemsController.prototype.solution)).toBe(200);
  });

  it.each([
    ['open', PROGRESS_RATE_LIMIT],
    ['solution', SOLUTION_RATE_LIMIT],
  ] as const)('limits %s per member to 60 a minute with the user throttler', (method, limit) => {
    const handler = ProblemsController.prototype[method];
    expect(Reflect.getMetadata('__guards__', handler)).toEqual([UserThrottlerGuard]);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(60);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60_000);
    expect(limit).toEqual({ limit: 60, ttl: 60_000 });
  });

  it('records the open and serves the solution through POST', () => {
    expect(Reflect.getMetadata('method', ProblemsController.prototype.open)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata('method', ProblemsController.prototype.solution)).toBe(RequestMethod.POST);
  });
});
