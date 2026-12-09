import { Briefcase, CalendarDays, CodeXml, House, UsersRound, type LucideIcon } from 'lucide-react';

export interface MemberNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  mobile: boolean;
  /** Shorter label for the bottom bar, where six items share a phone's width. */
  mobileLabel?: string;
}

/** Label size of the bottom bar: it steps down so six labels keep apart on the narrowest phones. */
export const MOBILE_NAV_LABEL_SIZE = 'text-[10px] min-[360px]:text-[11px] min-[390px]:text-xs';

export const MEMBER_NAV_ITEMS: readonly MemberNavItem[] = [
  { href: '/me', label: 'Today', icon: House, exact: true, mobile: true },
  { href: '/me/calendar', label: 'Calendar', icon: CalendarDays, mobile: true },
  { href: '/me/problems', label: 'Problems', icon: CodeXml, mobile: true },
  { href: '/me/cohort', label: 'Cohort', icon: UsersRound, mobile: true },
  { href: '/me/opportunities', label: 'Opportunities', icon: Briefcase, mobile: true, mobileLabel: 'Jobs' },
];

export function isMemberNavActive(pathname: string, item: MemberNavItem): boolean {
  return item.exact === true
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
