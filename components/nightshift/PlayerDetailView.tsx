'use client';

import {useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {DialogTitlebar} from './Dialog';
import SelectMenu from './SelectMenu';
import type {BuildIdentity} from '@/lib/deadlock-build-code';
import {heroes} from '@/lib/data/catalog.json';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {RankedTelemetry} from '@/lib/ranked';
import AbilityGrid, {type Ability, type AbilityStep} from './AbilityGrid';
import CopyBuildButton from './CopyBuildButton';
import ItemTimeline, {ItemTile, type ShopItem} from './ItemTimeline';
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
  team: string;
  /** "Scrim", or the tournament's name (and region). */
  matchType: string;
  /** The stage and game of a tournament match; empty for scrims. */
  matchDetail: string;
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
};

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const formatStat = (value: number | null) => value === null ? '—' : (value >= 10000 ? compact : number).format(value);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function HeroIcon({heroId, image, hero}: {heroId: number; image: string; hero: string}) {
  const [failed, setFailed] = useState(false);
  const src = heroMinimapIcon(heroId, image);
  return src && !failed
    ? <img className="player-titlebar-icon" src={src} alt="" loading="lazy" onError={() => setFailed(true)}/>
    : <span className="image-fallback player-titlebar-icon" aria-hidden="true">{hero.slice(0, 2)}</span>;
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
  matchId, player, team, matchType, matchDetail, duration, items, inventoryAt, abilities, steps, telemetry, playerSelection, onClose,
}: DetailViewProps) {
  const [tab, setTab] = useState<RankedDetailTab>('Build & abilities');
  const [at, setAt] = useState(duration);

  return <>
    <DialogTitlebar className="player-titlebar" label="Player details" onClose={onClose}>
      <HeroIcon key={player.heroId} heroId={player.heroId} image={player.image} hero={player.hero}/>
      <h2 className="player-titlebar-name"><PlayerNameLink accountId={player.accountId} name={player.name}/></h2>
      <span className="player-titlebar-hero">{player.hero}</span>
      <span className="player-titlebar-context">
        <span>{team}</span>
        <span>{matchType}</span>
        {matchDetail && <span className="player-titlebar-detail">{matchDetail}</span>}
      </span>
    </DialogTitlebar>
    <div className="player-toolbar">
      <div className="player-metrics">
        {/* Plain numbers: no colours or marks for the match's stat leaders here. */}
        <span><strong>{player.kda[0] ?? '—'}{' / '}{player.kda[1] ?? '—'}{' / '}{player.kda[2] ?? '—'}</strong>K / D / A</span>
        <span><strong>{formatStat(player.damage)}</strong>Hero damage</span>
        <span><strong>{formatStat(telemetry?.soulsEarned ?? null)}</strong>Souls collected</span>
        <span><strong>{formatStat(player.netWorth)}</strong>Net worth</span>
      </div>
      {playerSelection && <SelectMenu className="player-select-menu" label="Select player" value={playerSelection.slot}
        options={playerSelection.options.map(option => ({value: option.slot, label: `${option.name} · ${option.hero}`}))}
        onChange={slot => {
          playerSelection.onSelect(slot);
          setAt(duration);
        }}/>}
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
      <span>Match #{matchId} · Steam ID {player.steamId} · Data from Deadlock API</span>
      <a href={`https://steamcommunity.com/profiles/${player.steamId}`} target="_blank" rel="noreferrer">
        Steam profile <ExternalLink size={13}/>
      </a>
    </div>
  </>;
}
