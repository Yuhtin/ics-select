'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { User } from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../lib/auth/auth-context';
import { isMemberNavActive, MEMBER_NAV_ITEMS, MOBILE_NAV_LABEL_SIZE, type MemberNavItem } from './member-nav';

const PROFILE_ITEM: MemberNavItem = {
  href: '/me/settings',
  label: 'Profile',
  icon: User,
  mobile: true,
};

function initialsOf(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '—'
  );
}

export function BottomTabBar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-token bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Main navigation"
    >
      <ul className="mx-auto flex max-w-xl">
        {[...MEMBER_NAV_ITEMS.filter((item) => item.mobile), PROFILE_ITEM].map((item) => {
          const { href, label, icon: Icon } = item;
          const active = isMemberNavActive(pathname, item);
          const isProfile = href === '/me/settings';
          return (
            <li key={href} className="min-w-0 flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  MOBILE_NAV_LABEL_SIZE,
                  'flex h-16 min-w-0 flex-col items-center justify-center gap-1 border-t-2 font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  active ? 'border-primary bg-primary-soft text-primary dark:text-fg' : 'border-transparent text-fg-mute hover:bg-surface-hover hover:text-fg',
                )}
              >
                {isProfile && user ? (
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'inline-grid h-5 w-5 place-items-center overflow-hidden rounded-full border bg-bg-subtle font-sans text-[9px] font-semibold text-fg-soft',
                      active ? 'border-primary' : 'border-border-token',
                    )}
                  >
                    {user.pictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.pictureUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initialsOf(user.name)}</span>
                    )}
                  </span>
                ) : (
                  <Icon
                    aria-hidden="true"
                    className="h-5 w-5"
                    strokeWidth={active ? 2 : 1.5}
                  />
                )}
                <span className="max-w-full truncate px-0.5">{item.mobileLabel ?? label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
