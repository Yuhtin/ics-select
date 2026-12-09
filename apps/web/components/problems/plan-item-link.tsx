'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { planItemIdFrom } from '../../lib/problems/plan-link';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

/** The plan item this visit to the problem came from, when the address names one. */
function usePlanItemHref(): string | null {
  const itemId = planItemIdFrom(useSearchParams().get('from'));
  return itemId && `/me/item/${itemId}`;
}

function BackLink() {
  const href = usePlanItemHref();
  if (!href) return null;
  return (
    <Link
      href={href}
      className={`mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-input font-sans text-sm text-fg-mute hover:text-fg ${FOCUS}`}
    >
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} /> Back to plan item
    </Link>
  );
}

function OutcomeNote() {
  const href = usePlanItemHref();
  if (!href) return null;
  return (
    <p data-testid="plan-item-note" className="font-sans text-sm text-fg-mute">
      This problem is part of your weekly plan. How it went is yours to say:{' '}
      <Link href={href} className={`rounded-input text-fg-soft underline decoration-1 underline-offset-2 hover:text-primary ${FOCUS}`}>
        set the outcome of the plan item
      </Link>
      .
    </p>
  );
}

/** A link back to the plan item the problem was opened from; nothing on any other visit. */
export function BackToPlanItem() {
  return (
    <Suspense fallback={null}>
      <BackLink />
    </Suspense>
  );
}

/**
 * Shown after an accepted submission on a visit that came from a plan item:
 * invites the member to set the item's outcome there. It changes nothing.
 */
export function PlanItemOutcomeNote() {
  return (
    <Suspense fallback={null}>
      <OutcomeNote />
    </Suspense>
  );
}
