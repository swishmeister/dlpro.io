'use client';

import {useState, type ReactNode} from 'react';
import {ChevronDown, ExternalLink, X} from 'lucide-react';
import type {BuildIdentity} from '@/lib/deadlock-build-code';
import {heroes} from '@/lib/data/catalog.json';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {LeaderStat} from '@/lib/match-leaders.mjs';
import type {RankedTelemetry} from '@/lib/ranked';
import AbilityGrid, {type Ability, type AbilityStep} from './AbilityGrid';
import CopyBuildButton from './CopyBuildButton';
import ItemTimeline, {ItemTile, type ShopItem} from './ItemTimeline';
import MatchStatNumber from './MatchStatNumber';
import PlayerDetailTabs, {type RankedDetailTab} from './PlayerDetailTabs';
import PlayerNameLink from './PlayerNameLink';
import SourceChart from './SourceChart';

const buildHeroes: Readonly<Record<number, {image?: string} | undefined>> = heroes;

type DetailPlayer = {
  name: string;
  heroId: number;
  hero: string;
  image: string;
  accountId: number;
  steamId: string;
  kda: (number | null)[];
  damage: number | null;
  netWorth: number | null;
};

type DetailViewProps = {
  matchId: string;
  player: DetailPlayer;
  leadingStats: LeaderStat[];
  eyebrow: string;
  subtitle: ReactNode;
  duration: number;
  items: ShopItem[];
  inventoryAt: (time: number) => ShopItem[];
  abilities: Ability[];
  steps: AbilityStep[];
  telemetry?: RankedTelemetry;
  playerSelection?: {
    slot: number;
    options: {slot: number; name: string; hero: string}[];
    onSelect: (slot: number) => void;
  };
  onClose: () => void;
  onBack?: () => void;
};

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const formatStat = (value: number | null) => value === null ? '—' : (value >= 10000 ? compact : number).format(value);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function Portrait({image, hero}: {image: string; hero: string}) {
  const [failed, setFailed] = useState(false);
  return image && !failed
    ? <img className="portrait large" src={image} alt={hero} loading="lazy" onError={() => setFailed(true)}/>
    : <span className="image-fallback portrait large" aria-label={hero}>{hero.slice(0, 2)}</span>;
}

export function BuildExplorer({build, duration, items, inventoryAt, abilities, steps, at, onTimeChange}: {
  build: BuildIdentity;
  duration: number;
  items: ShopItem[];
  inventoryAt: (time: number) => ShopItem[];
  abilities: Ability[];
  steps: AbilityStep[];
  at: number;
  onTimeChange: (time: number) => void;
}) {
  const inventory = inventoryAt(at);
  const boonPortrait = heroMinimapIcon(build.heroId, buildHeroes[build.heroId]?.image ?? '');
  return <>
    <section>
      <div className="section-heading">
        <div><span className="eyebrow">BUILD EXPLORER</span><h3>Inventory at {clock(at)}</h3></div>
        {build.heroId > 0 && items.length > 0 && <CopyBuildButton key={`${build.matchId}-${build.heroId}-${build.playerName}`}
          identity={build} source={{items, steps}}/>}
      </div>
      <input className="inventory-slider" aria-label="Inventory time" type="range" min={0}
        max={duration} value={at} onChange={event => onTimeChange(Number(event.target.value))}/>
      <div className="range-labels">
        <span>0:00</span>
        <button type="button" onClick={() => onTimeChange(duration)}>Final build · {clock(duration)}</button>
      </div>
      <div className="inventory">
        {inventory.map(item => <ItemTile item={item} key={item.index} showEffects useBuildArt boonPortrait={boonPortrait}/>)}
        {!inventory.length && <p className="muted">No items recorded at this time.</p>}
      </div>
    </section>
    <ItemTimeline items={items} at={at} onSelect={onTimeChange} boonPortrait={boonPortrait}/>
    <AbilityGrid abilities={abilities} steps={steps} boonPortrait={boonPortrait}/>
  </>;
}

export default function PlayerDetailView({
  matchId, player, leadingStats, eyebrow, subtitle, duration, items, inventoryAt, abilities, steps, telemetry, playerSelection, onClose, onBack,
}: DetailViewProps) {
  const [tab, setTab] = useState<RankedDetailTab>('Build & abilities');
  const [at, setAt] = useState(duration);

  return <>
    <header className="player-header">
      <div className="player-identity">
        <Portrait key={player.image} image={player.image} hero={player.hero}/>
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2><PlayerNameLink accountId={player.accountId} name={player.name}/> <span>{player.hero}</span></h2>
          <p>{subtitle}</p>
        </div>
      </div>
      <div className="dialog-header-controls">
        {onBack && <button className="secondary" type="button" onClick={onBack}>Back to match</button>}
        <button className="icon-button close" type="button" aria-label="Close player details" onClick={onClose}><X size={22}/></button>
      </div>
    </header>
    <div className="player-toolbar">
      <div className="player-metrics">
        <span><strong>
          <MatchStatNumber metric="kills" leading={leadingStats.includes('kills')}>{player.kda[0] ?? '—'}</MatchStatNumber>
          {' / '}{player.kda[1] ?? '—'}{' / '}
          <MatchStatNumber metric="assists" leading={leadingStats.includes('assists')}>{player.kda[2] ?? '—'}</MatchStatNumber>
        </strong>K / D / A</span>
        <span><strong><MatchStatNumber metric="damage" leading={leadingStats.includes('damage')}>
          {formatStat(player.damage)}
        </MatchStatNumber></strong>Hero damage</span>
        <span><strong>{formatStat(telemetry?.soulsEarned ?? null)}</strong>Souls collected</span>
        <span><strong><MatchStatNumber metric="netWorth" leading={leadingStats.includes('netWorth')}>
          {formatStat(player.netWorth)}
        </MatchStatNumber></strong>Net worth</span>
      </div>
      {playerSelection && <label className="select">
        <select aria-label="Select player" value={playerSelection.slot} onChange={event => {
          playerSelection.onSelect(Number(event.target.value));
          setAt(duration);
        }}>
          {playerSelection.options.map(option =>
            <option value={option.slot} key={option.slot}>{option.name} · {option.hero}</option>)}
        </select>
        <ChevronDown size={15}/>
      </label>}
    </div>
    <PlayerDetailTabs tab={tab} onChange={setTab}/>
    <div className="player-body">
      {tab === 'Build & abilities' ? <BuildExplorer duration={duration} at={at} onTimeChange={setAt}
        build={{matchId, heroId: player.heroId, heroName: player.hero, playerName: player.name}}
        items={items} inventoryAt={inventoryAt} abilities={abilities} steps={steps}/> : telemetry
          ? <SourceChart key={`${player.accountId}-${tab}`} player={telemetry}
            kind={tab === 'Damage by type' ? 'damage' : 'souls'} duration={duration}/>
          : <p className="empty-state">The match archive has no timeline samples for this player.</p>}
    </div>
    <div className="player-footer">
      <span>Steam ID {player.steamId} · Data from Deadlock API</span>
      <a href={`https://steamcommunity.com/profiles/${player.steamId}`} target="_blank" rel="noreferrer">
        Steam profile <ExternalLink size={13}/>
      </a>
    </div>
  </>;
}
