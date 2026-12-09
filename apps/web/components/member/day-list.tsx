'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CodeXml } from 'lucide-react';
import clsx from 'clsx';
import type { HomeItem } from '../../lib/queries/me-home';
import { ListRow } from '../ui/list-row';
import { DayHeader } from '../ui/day-header';
import { formatTimeLocal, formatMinutes } from '../../lib/format/time';
import { platformLabel, detectPlatform } from '../../lib/format/platform';
import { problemHrefFromItem } from '../../lib/problems/plan-link';

interface DayListProps {
  /** Header label. Pass null or empty string to render without the internal header. */
  label?: string | null;
  hint?: string;
  items: HomeItem[];
  activeItemId?: string | null;
  /** Current time for "late" detection. Defaults to Date.now() at render. */
  now?: Date;
}

function intentFor(item: HomeItem, now: Date): 'default' | 'late' | 'carried' {
  if (item.carriedFromItemId) return 'carried';
  if (item.outcome === 'PENDING' && item.scheduledAt) {
    const startMs = new Date(item.scheduledAt).getTime();
    const durationMs = (item.scheduledMinutes ?? 0) * 60_000;
    if (startMs + durationMs < now.getTime()) return 'late';
  }
  return 'default';
}

function badgeFor(intent: 'default' | 'late' | 'carried'): string | null {
  if (intent === 'late') return 'Late';
  if (intent === 'carried') return 'Carried over';
  return null;
}

export function DayList({ label, hint, items, activeItemId, now }: DayListProps) {
  const router = useRouter();
  const ref = now ?? new Date();
  return (
    <div className="min-w-0">
      {label && <DayHeader label={label} hint={hint} />}
      {items.length === 0 ? (
        <p className="border-b border-border-token py-6 font-sans text-sm text-fg-mute">Nothing scheduled.</p>
      ) : (
        items.map((item) => {
          const platform = detectPlatform(item.url, item.format);
          const meta = `${platformLabel(platform).toUpperCase()} · ${formatMinutes(item.estimatedMinutes).toUpperCase()}`;
          const intent = intentFor(item, ref);
          const badge = badgeFor(intent);
          const highlight = activeItemId === item.id ? 'bg-primary-soft/60' : undefined;
          const row = (className: string | undefined) => (
            <ListRow
              key={item.id}
              className={className}
              time={formatTimeLocal(item.scheduledAt) ?? undefined}
              outcome={item.outcome}
              active={activeItemId === item.id}
              intent={intent}
              title={item.title}
              meta={meta}
              badge={badge}
              onClick={() => router.push(`/me/item/${item.id}`)}
            />
          );
          if (!item.problem) return row(highlight);
          // The row opens the item; the action beside it opens the problem.
          return (
            <div
              key={item.id}
              data-testid="plan-row"
              className={clsx('flex items-center gap-2 border-b border-border-token last:border-b-0', highlight)}
            >
              <div className="min-w-0 flex-1">{row(undefined)}</div>
              <Link
                href={problemHrefFromItem(item.problem.slug, item.id)}
                aria-label={`Solve here: ${item.title}`}
                className="inline-flex min-h-11 min-w-11 flex-none items-center justify-center gap-1.5 rounded-input px-2 font-sans text-xs font-semibold text-fg-soft underline decoration-1 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                <CodeXml aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                {/* Narrow screens keep the icon; the link's name carries the words. */}
                <span className="hidden sm:inline">Solve here</span>
              </Link>
            </div>
          );
        })
      )}
    </div>
  );
}
