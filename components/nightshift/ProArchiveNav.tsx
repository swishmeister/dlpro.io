const tabs = [
  {key: 'night-shift', href: '/pro', label: 'Official matches'},
  {key: 'scrims', href: '/pro/scrims', label: 'Scrims'},
];

export default function ProArchiveNav({current}: {current: string}) {
  return <nav className="profile-filters pro-archive-nav" aria-label="Pro matches sections">
    {tabs.map(tab => <a key={tab.key} href={tab.href} target="_self"
      aria-current={tab.key === current ? 'page' : undefined}>{tab.label}</a>)}
  </nav>;
}
