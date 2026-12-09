import { describe, expect, it } from 'vitest';
import { ApiErrorResponse } from '../api/client';
import { comingSoonOrNone } from './coming-soon';

const row = { title: '3Sum', number: 15, url: 'https://leetcode.com/problems/3sum/', difficulty: 'MEDIUM', topics: [] };

describe('comingSoonOrNone', () => {
  it('returns the rows the API answers with', async () => {
    await expect(comingSoonOrNone(async () => [row])).resolves.toEqual([row]);
  });

  it('takes a 404 as an API without the route: no rows', async () => {
    const notFound = new ApiErrorResponse(404, { code: 'NOT_FOUND', message: 'problem not found' });
    await expect(comingSoonOrNone(() => Promise.reject(notFound))).resolves.toEqual([]);
  });

  it('takes an answer that is not a list as no rows', async () => {
    await expect(comingSoonOrNone(async () => ({}))).resolves.toEqual([]);
  });

  it('passes any other failure on', async () => {
    const failure = new ApiErrorResponse(500, null);
    await expect(comingSoonOrNone(() => Promise.reject(failure))).rejects.toBe(failure);
    await expect(comingSoonOrNone(() => Promise.reject(new TypeError('network')))).rejects.toBeInstanceOf(TypeError);
  });
});
