import { NotFoundException } from '@nestjs/common';

// A slug is lowercase words joined by hyphens. An id is a short run of
// letters, digits, `_` and `-`: generated ids and hand-written ones alike.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 100;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** True for a slug the problem routes accept. */
export function isProblemSlug(value: string): boolean {
  return value.length <= SLUG_MAX_LENGTH && SLUG.test(value);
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

export function cycleId(value: string): string {
  if (!ID.test(value)) throw new NotFoundException('cycle not found');
  return value;
}
