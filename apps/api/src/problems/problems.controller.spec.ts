import { NotFoundException } from '@nestjs/common';
import { ProblemsController } from './problems.controller';

describe('ProblemsController', () => {
  const service = { getBySlug: jest.fn() };
  const ctrl = new ProblemsController(service as any);
  beforeEach(() => jest.clearAllMocks());

  it('returns the problem for the slug', async () => {
    service.getBySlug.mockResolvedValue({ slug: 'two-sum' });
    await expect(ctrl.get('two-sum')).resolves.toEqual({ slug: 'two-sum' });
    expect(service.getBySlug).toHaveBeenCalledWith('two-sum');
  });

  it('propagates 404 for an unknown slug', async () => {
    service.getBySlug.mockRejectedValue(new NotFoundException('problem not found'));
    await expect(ctrl.get('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
