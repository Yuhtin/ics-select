import { NotFoundException } from '@nestjs/common';

// A slug is lowercase words joined by hyphens. An id is a short run of
// letters, digits, `_` and `-`: generated ids and hand-written ones alike.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Path of the list of problems still to come, under `/problems`. No problem can take it as its slug. */
export const COMING_SOON_PATH = 'coming-soon';

/** True for a slug the problem routes accept. */
export function isProblemSlug(value: string): boolean {
  return value.length <= SLUG_MAX_LENGTH && SLUG.test(value) && value !== COMING_SOON_PATH;
}

/** A value of another shape names nothing that exists, so it is answered with 404 before any query. */
export function problemSlug(value: string): string {
  if (!isProblemSlug(value)) throw new NotFoundException('problem not found');
  return value;
}

export function submissionId(value: string): string {
  if (!ID.test(value)) throw new NotFoundException('submission not found');
  return value;
}

export function memberId(value: string): string {
  if (!ID.test(value)) throw new NotFoundException('member not found');
  return value;
}
