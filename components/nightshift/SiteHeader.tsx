'use client';

import {CalendarDays, ChartNoAxesColumnIncreasing, Crosshair} from 'lucide-react';
import {usePathname} from 'next/navigation';

const sections = [
  {href: '/pro', name: 'Pro matches', Icon: CalendarDays},
  {href: '/ranked', name: 'Ranked matches', Icon: ChartNoAxesColumnIncreasing},
];

export default function SiteHeader() {
  const pathname = usePathname();
  return <header className="site-header">
    <div className="site-header-inner">
      <a className="brand" href="/" aria-label="DLPRO home"><Crosshair size={24}/><strong>DL<span>PRO</span></strong></a>
      <nav className="main-nav" aria-label="Main navigation">
        {sections.map(({href, name, Icon}) => {
          const current = pathname === href || pathname.startsWith(`${href}/`) ||
            (href === '/pro' && pathname.startsWith('/teams/'));
          return <a href={href} target="_self" key={href} aria-current={current ? 'page' : undefined}><Icon size={17} aria-hidden="true"/>{name}</a>;
        })}
      </nav>
    </div>
  </header>;
}
