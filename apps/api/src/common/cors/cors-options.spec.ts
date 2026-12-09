import { Controller, HttpCode, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CORS_MAX_AGE_SECONDS, corsOptions } from './cors-options';

const WEB = 'http://localhost:3000';

@Controller('problems')
class PulseController {
  @Post(':slug/activity')
  @HttpCode(204)
  pulse(): void {}
}

describe('corsOptions', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ controllers: [PulseController] }).compile();
    app = mod.createNestApplication();
    app.enableCors(corsOptions([WEB]));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const preflight = (origin: string) =>
    request(app.getHttpServer())
      .options('/problems/two-sum/activity')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

  it('keeps the origins, the credentials and the two request headers', () => {
    expect(corsOptions([WEB, 'https://ics.example'])).toEqual({
      origin: [WEB, 'https://ics.example'],
      credentials: true,
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    });
  });

  it('answers a preflight from an allowed origin with a max age of ten minutes', async () => {
    const res = await preflight(WEB);
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(WEB);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-headers']).toBe('Authorization,Content-Type');
    expect(res.headers['access-control-max-age']).toBe(String(CORS_MAX_AGE_SECONDS));
  });

  it('names no allowed origin for another origin', async () => {
    const res = await preflight('https://elsewhere.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers the request itself with the origin and credentials headers', async () => {
    const res = await request(app.getHttpServer()).post('/problems/two-sum/activity').set('Origin', WEB).send({ seconds: 30 });
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(WEB);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
