import type {PlayerNationality} from '@/lib/player-nationality';

const regions: Record<string, {name: string; flags?: string[]}> = {
  NA: {name: 'North America', flags: ['us', 'ca']},
  EU: {name: 'Europe', flags: ['eu']},
  SA: {name: 'South America'},
  Americas: {name: 'Americas'},
  International: {name: 'International'},
};

export function RegionBadge({region, showFlags = true}: {region: string; showFlags?: boolean}) {
  const detail = regions[region];
  return <span className="archive-badge region-badge" title={detail?.name ?? region}>
    {showFlags && detail?.flags?.map(flag => <img key={flag} className="region-flag" src={`/branding/regions/${flag}.png`} alt=""/>)}
    <span aria-label={detail?.name}>{region}</span>
  </span>;
}

const countryNames = new Intl.DisplayNames('en-US', {type: 'region'});

export function NationalityFlags({nationality}: {nationality?: PlayerNationality}) {
  if (!nationality) return null;
  const names = nationality.countries.map(code => code === 'GB-SCT' ? 'Scotland' : countryNames.of(code));
  const label = `Nationality: ${names.join(', ')} · Liquipedia`;
  return <a className="player-nationality-flags" href={nationality.sourceUrl} title={label} aria-label={label}
    target="_blank" rel="noreferrer">
    {nationality.countries.map(code => <img key={code} src={`/branding/regions/${code.toLowerCase()}.png`} alt=""/>)}
  </a>;
}

export function EventTierBadge({tier}: {tier?: string}) {
  return <span className="archive-badge event-tier-badge" data-tier={tier}>
    {tier ? `${tier}-tier` : 'Tier unavailable'}
  </span>;
}
