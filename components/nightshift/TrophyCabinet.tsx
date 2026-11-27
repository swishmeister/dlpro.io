import {useId} from 'react';
import {Trophy as TrophyIcon} from 'lucide-react';
import type {Trophy} from '@/lib/trophies';
import {EventTierBadge} from './ArchiveBadges';

const date = new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'});

function TrophyList({trophies}: {trophies: Trophy[]}) {
  return <ul>{trophies.map(trophy => <li key={trophy.event}>
    <a href={trophy.sourceUrl} target="_blank" rel="noreferrer">
      <img className="trophy-host-logo" src={`/branding/${trophy.host.logo}`} alt={trophy.host.name} loading="lazy"/>
      <span className="trophy-details"><strong title={trophy.event}>{trophy.event}</strong>
        <span className="trophy-meta"><EventTierBadge tier={trophy.tier}/>
          <time dateTime={trophy.date}>{date.format(new Date(`${trophy.date}T12:00:00Z`))}</time>
        </span>
      </span>
    </a>
  </li>)}</ul>;
}

export default function TrophyCabinet({trophies}: {trophies: Trophy[]}) {
  const id = useId();

  return <section className="team-trophies" aria-labelledby={id}>
    <h2 id={id}><TrophyIcon size={19} aria-hidden="true"/> Trophy cabinet</h2>
    {trophies.length ? <>
      <TrophyList trophies={trophies.slice(0, 6)}/>
      {trophies.length > 6 && <details>
        <summary>Earlier titles ({trophies.length - 6})</summary>
        <TrophyList trophies={trophies.slice(6)}/>
      </details>}
    </> : <p className="team-ranking-note">No verified titles since City Never Sleeps.</p>}
  </section>;
}
