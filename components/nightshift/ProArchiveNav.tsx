/* The Pro Hub's tabs. Match Results stays at /pro so existing links keep working. */
const tabs = [
  {key: 'upcoming', href: '/pro/upcoming', label: 'Upcoming Matches'},
  {key: 'night-shift', href: '/pro', label: 'Match Results'},
  {key: 'scrims', href: '/pro/scrims', label: 'Scrims'},
  {key: 'rankings', href: '/pro/rankings', label: 'Rankings'},
  {key: 'drafts', href: '/pro/drafts', label: 'Draft Stats'},
  {key: 'meta', href: '/pro/meta', label: 'Meta Analysis'},
] as const;

export type ProHubTab = typeof tabs[number]['key'];

export default function ProArchiveNav({current}: {current: ProHubTab}) {
  return <nav className="profile-filters pro-archive-nav" aria-label="Pro Hub sections">
    {tabs.map(tab => <a key={tab.key} href={tab.href} target="_self"
      aria-current={tab.key === current ? 'page' : undefined}>{tab.label}</a>)}
  </nav>;
}
