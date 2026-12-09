import { Controller, HttpException, Post, UseGuards, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerModule } from '@nestjs/throttler';
import { RATE_LIMITED_CODE, UserThrottlerGuard } from './user-throttler.guard';

@Controller('probe')
class ProbeController {
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post()
  hit() {
    return { ok: true };
  }
}

const contextFor = (user: { sub: string } | undefined, ip: string): ExecutionContext => {
  const req = { user, ip, ips: [], headers: {} };
  const res = { header: jest.fn() };
  return {
    getHandler: () => ProbeController.prototype.hit,
    getClass: () => ProbeController,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
};

describe('UserThrottlerGuard', () => {
  let guard: UserThrottlerGuard;

  beforeEach(async () => {
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 600_000, limit: 5 }])],
      controllers: [ProbeController],
      providers: [UserThrottlerGuard, Reflector],
    }).compile();
    await mod.init();
    guard = mod.get(UserThrottlerGuard);
  });

  const hit = (user: { sub: string } | undefined, ip = '10.0.0.1') => guard.canActivate(contextFor(user, ip));

  it('allows requests up to the limit and answers 429 in the error envelope after it', async () => {
    for (let i = 0; i < 3; i += 1) await expect(hit({ sub: 'm1' })).resolves.toBe(true);
    const err = await hit({ sub: 'm1' }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(429);
    expect(err.getResponse()).toEqual({ error: { code: RATE_LIMITED_CODE, message: expect.any(String) } });
  });

  it('counts each member on their own, even behind one address', async () => {
    for (let i = 0; i < 3; i += 1) await hit({ sub: 'm1' });
    await expect(hit({ sub: 'm1' })).rejects.toBeInstanceOf(HttpException);
    await expect(hit({ sub: 'm2' })).resolves.toBe(true);
  });

  it('follows the member across addresses', async () => {
    for (let i = 0; i < 3; i += 1) await hit({ sub: 'm1' }, `10.0.0.${i}`);
    await expect(hit({ sub: 'm1' }, '10.0.0.9')).rejects.toBeInstanceOf(HttpException);
  });

  it('falls back to the address when the request has no user', async () => {
    for (let i = 0; i < 3; i += 1) await hit(undefined, '10.0.0.1');
    await expect(hit(undefined, '10.0.0.1')).rejects.toBeInstanceOf(HttpException);
    await expect(hit(undefined, '10.0.0.2')).resolves.toBe(true);
  });
});
