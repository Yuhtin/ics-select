import { NotFoundException } from '@nestjs/common';

// A slug is lowercase words joined by hyphens; ids are the cuids this schema generates.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MAX_LENGTH = 100;
const CUID = /^c[a-z0-9]{24}$/;

/** A value of another shape names nothing that exists, so it is answered with 404 before any query. */
export function problemSlug(value: string): string {
  if (value.length > SLUG_MAX_LENGTH || !SLUG.test(value)) throw new NotFoundException('problem not found');
  return value;
}

export function submissionId(value: string): string {
  if (!CUID.test(value)) throw new NotFoundException('submission not found');
  return value;
}

export function memberId(value: string): string {
  if (!CUID.test(value)) throw new NotFoundException('member not found');
  return value;
}
