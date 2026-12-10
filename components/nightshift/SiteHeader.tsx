'use client';

import {usePathname} from 'next/navigation';
import SiteSearch from './SiteSearch';

const sections = [
  {href: '/pro', name: 'Pro Hub'},
  {href: '/ranked', name: 'Ranked matches'},
];

export default function SiteHeader() {
  const pathname = usePathname();
  return <header className="site-header">
    <div className="site-header-inner">
      <a className="brand" href="/" aria-label="DLPRO home"><strong>DL<span>PRO</span></strong></a>
      <nav className="main-nav" aria-label="Main navigation">
        {sections.map(({href, name}) => {
          const current = pathname === href || pathname.startsWith(`${href}/`) ||
            (href === '/pro' && pathname.startsWith('/teams/'));
          return <a href={href} target="_self" key={href} aria-current={current ? 'page' : undefined}>{name}</a>;
        })}
      </nav>
      <SiteSearch/>
    </div>
  </header>;
}
