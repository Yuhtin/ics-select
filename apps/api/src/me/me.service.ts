import { Injectable, NotFoundException } from '@nestjs/common';
import type { ThemePreference } from '@ics-select/shared';
import { PrismaService } from '../common/prisma/prisma.service.js';

/** How many problem submissions an export carries at most: the most recent ones. */
export const EXPORT_SUBMISSIONS_LIMIT = 1000;

@Injectable()
export class MeService {
  constructor(private readonly prisma: PrismaService) {}

  async exportForUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('user not found');
    const [problemProgress, problemSubmissionsTotal, problemSubmissions, availability, memberships, plans, attendance] = await Promise.all([
      // One row per problem the member has opened.
      this.prisma.problemProgress.findMany({
        where: { userId },
        orderBy: { firstOpenedAt: 'asc' },
        select: {
          problem: { select: { slug: true, title: true } },
          firstOpenedAt: true,
          solutionViewedAt: true,
          firstSolvedAt: true,
          // Active time on the problem, in seconds: the total, and the total at the first accepted submission.
          activeSeconds: true,
          activeSecondsAtFirstSolve: true,
          lastActiveAt: true,
        },
      }),
      this.prisma.problemSubmission.count({ where: { userId } }),
      // The most recent ones, newest first; the total says when there are more.
      this.prisma.problemSubmission.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: EXPORT_SUBMISSIONS_LIMIT,
        select: {
          id: true,
          problem: { select: { slug: true, title: true } },
          language: true,
          code: true,
          verdict: true,
          passedCases: true,
          totalCases: true,
          failedCase: true,
          batteryHash: true,
          elapsedMs: true,
          evaluatedBy: true,
          verified: true,
          createdAt: true,
        },
      }),
      this.prisma.memberAvailability.findUnique({ where: { userId } }),
      this.prisma.cycleMembership.findMany({ where: { userId }, include: { cycle: true } }),
      this.prisma.weeklyPlan.findMany({
        where: { userId },
        include: {
          items: {
            include: { libraryItem: true },
            orderBy: { order: 'asc' },
          },
        },
      }),
      this.prisma.classAttendance.findMany({
        where: { userId },
        include: { classSession: true },
      }),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        pictureUrl: user.pictureUrl,
        role: user.role,
        privacyAcceptedAt: user.privacyAcceptedAt,
        createdAt: user.createdAt,
      },
      availability,
      memberships,
      plans,
      attendance,
      problemProgress,
      problemSubmissions,
      problemSubmissionsTotal,
      problemSubmissionsTruncated: problemSubmissionsTotal > problemSubmissions.length,
    };
  }

  async deleteUser(userId: string) {
    // Prisma cascade rules already clean most relations. Google Calendar events are
    // best-effort cleaned up in a future hook; for now we just delete the user.
    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true };
  }

  async updateThemePreference(userId: string, preference: ThemePreference) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        themePreference: preference,
        themePreferenceAt: new Date(),
      },
    });
    return { ok: true };
  }
}
