import {useId} from 'react';
import {currentTeamName, teamBrand, teamSlug} from '@/lib/team-brand';

const keepBlue = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -5 0 5 0 -.12';
// Dark ink turns light, and white turns clear. Alpha is the pixel's own alpha less its brightness, so a pixel with
// nothing in it (outside the image, or before it has loaded) stays clear instead of showing as a white square.
const lightInk = '0 0 0 0 .94  0 0 0 0 .95  0 0 0 0 .97  -.32 -.62 -.06 1 0';
const logoFilters: Record<string, string> = {
  aimerz: keepBlue,
  yfp: keepBlue,
  'buff-enjoyers': lightInk,
  kastalia: lightInk,
  'new-legacy': '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1 4 1 0 -.73',
  ntmr: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 4 -2 0 -.8',
};

export function TeamLogo({team}: {team: string}) {
  const filterId = useId();
  const logo = teamBrand(team)?.logo;
  const filter = logo && logoFilters[logo];
  const image = logo ? `/branding/${logo}.webp` : undefined;

  return <span className="series-logo" data-logo={logo} aria-hidden="true">
    {filter ? <svg viewBox="0 0 96 96" focusable="false">
      <defs><filter id={filterId} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values={filter}/>
      </filter></defs>
      <image href={image} width="96" height="96" filter={`url(#${filterId})`}/>
    </svg> : image ? <img src={image} alt="" loading="lazy"/> : team.slice(0, 2).toUpperCase()}
  </span>;
}

export function TeamName({name, logo = false}: {name: string | null; logo?: boolean}) {
  if (!name || ['Opponents', 'The Amber Hand', 'The Sapphire Flame'].includes(name)) return <>{name ?? 'Opponents'}</>;
  const label = currentTeamName(name);
  return <a target="_self" href={`/teams/${teamSlug(name)}`} className="team-name-link" title={label}>
    {logo && <TeamLogo team={name}/>}
    <span className="team-name-text">{label}</span>
  </a>;
}
