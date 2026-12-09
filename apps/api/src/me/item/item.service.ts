import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { isPlanWeekCurrent } from '../../common/cycle/current-week.js';
import { linkedProblemsFor, type LinkedProblemDto } from '../../problems/linked-problems.js';

@Injectable()
export class ItemService {
  private readonly logger = new Logger(ItemService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getItem(itemId: string, userId: string, now: Date = new Date()) {
    const row = await this.prisma.weeklyPlanItem.findUnique({
      where: { id: itemId },
      include: {
        weeklyPlan: { select: { userId: true, weekStart: true, weekEnd: true } },
        libraryItem: {
          include: {
            topics: {
              include: {
                topic: { select: { id: true, slug: true, label: true } },
              },
            },
          },
        },
        carriedFrom: {
          include: {
            weeklyPlan: { select: { weekStart: true } },
          },
        },
      },
    });

    if (!row) throw new NotFoundException('Item not found');
    if (row.weeklyPlan.userId !== userId) {
      throw new ForbiddenException('Cannot view this item');
    }
    // Only the current week's items are accessible — a stale carried copy from a
    // closed week must not be reachable (e.g. via calendar history) and marked.
    if (!isPlanWeekCurrent(row.weeklyPlan.weekStart, row.weeklyPlan.weekEnd, now)) {
      throw new ForbiddenException('Este item não está na sua semana atual.');
    }

    // The problem solved on the platform for this material, with the caller's own progress on it.
    // The item is answered without it when the lookup fails.
    let problem: LinkedProblemDto | null = null;
    try {
      problem = (await linkedProblemsFor(this.prisma, userId, [row.libraryItem.id])).get(row.libraryItem.id) ?? null;
    } catch (err) {
      this.logger.warn(`linked problem lookup failed for item ${row.id}: ${(err as Error).message}`);
    }

    return {
      id: row.id,
      planId: row.weeklyPlanId,
      order: row.order,
      outcome: row.outcome,
      skippable: row.libraryItem.topics.some((t) => t.topic.slug === 'foundations'),
      reflection: row.reflection ?? null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
      scheduledMinutes: row.scheduledMinutes ?? null,
      libraryItem: {
        id: row.libraryItem.id,
        title: row.libraryItem.title,
        description: row.libraryItem.description ?? null,
        url: row.libraryItem.url ?? null,
        format: row.libraryItem.format,
        estimatedMinutes: row.libraryItem.estimatedMinutes,
        topic: (() => {
          const primary = row.libraryItem.topics.find((t) => t.isPrimary);
          return primary
            ? { slug: primary.topic.slug, label: primary.topic.label }
            : null;
        })(),
      },
      problem,
      carriedFrom: row.carriedFrom
        ? {
            outcome: row.carriedFrom.outcome,
            reflection: row.carriedFrom.reflection ?? null,
            completedAt: row.carriedFrom.completedAt
              ? row.carriedFrom.completedAt.toISOString()
              : null,
            weekStart: row.carriedFrom.weeklyPlan.weekStart.toISOString().slice(0, 10),
          }
        : null,
    };
  }
}
