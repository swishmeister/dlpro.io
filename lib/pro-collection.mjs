export function isApacEvent({region, title, name} = {}) {
  return region === 'APAC' || [title, name].some(value => /\b(?:APAC|Asia[\s_-]+Pacific)\b/i.test(value ?? ''));
}

export const proArchiveStart = '2026-09-29';
export const proArchiveStartSeconds = Date.parse('2026-09-29T20:25:00Z') / 1000;
const dayFormat = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'});

export function liquipediaTournamentTitle(sourceUrl) {
  const path = sourceUrl?.match(/^https:\/\/liquipedia\.net\/deadlock\/([^?#]+)/i)?.[1];
  if (!path) return undefined;
  return decodeURIComponent(path).replaceAll('_', ' ').replace(/\/(group stage|playoffs|results|qualifiers?)$/i, '');
}

export function prizePoolTier(prizePoolUsd, format) {
  if (!Number.isFinite(prizePoolUsd)) return undefined;
  if (prizePoolUsd >= 10_000 && format === 'offline') return 'S';
  if (prizePoolUsd >= 5_000) return 'A';
  if (prizePoolUsd >= 1_000) return 'B';
  if (prizePoolUsd >= 300) return 'C';
  if (prizePoolUsd >= 100) return 'D';
  return undefined;
}

function tournamentPrize(tournament) {
  const currency = tournament.get('localcurrency')?.toUpperCase();
  const raw = tournament.get('prizepoolusd') || ((!currency || ['USD', '$', 'US$'].includes(currency)) ? tournament.get('prizepool') : undefined);
  if (!raw || !/^(?:USD\s*)?\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:\s*USD)?$/i.test(raw)) return undefined;
  const type = tournament.get('type')?.toLowerCase();
  const format = type === 'online' || type === 'offline' ? type : type ? 'other' : undefined;
  return {prizePoolUsd: Number(raw.replace(/[^\d.]/g, '')), format};
}

/** Liquipedia's tournament table links an event in its name cell, followed by its date. */
export function tournamentIndex(html) {
  const titles = new Set();
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => cell);
    const title = cells[1]?.match(/href="\/deadlock\/([^"#?]+)"/i)?.[1];
    const date = cells[2]?.replace(/<[^>]*>/g, '').replace(/&#(?:8211|8212);|&ndash;|&mdash;/g, '–').trim() ?? '';
    const end = date.match(/(?:(\p{L}{3,9})\s+)?(\d{1,2}),\s*(\d{4})$/u);
    const month = end?.[1] ?? date.match(/^[A-Za-z]+/)?.[0];
    if (!title || !month || !end) continue;
    const time = Date.parse(`${month} ${end[2]}, ${end[3]} UTC`);
    if (time >= Date.parse(proArchiveStart)) titles.add(decodeURIComponent(title).replaceAll('_', ' '));
  }
  return [...titles];
}

function templateEnd(text, start) {
  let depth = 1;
  const pairs = /\{\{|\}\}/g;
  pairs.lastIndex = start + 2;
  for (let next; (next = pairs.exec(text));) {
    depth += next[0] === '{{' ? 1 : -1;
    if (!depth) return pairs.lastIndex;
  }
  throw new Error('Unclosed Liquipedia template.');
}

function fields(template) {
  const parts = template.slice(2, -2).split(/(\{\{|\}\}|\[\[|\]\]|\|)/);
  let depth = 0;
  let current = '';
  const values = new Map();
  function add() {
    const index = current.indexOf('=');
    if (index > 0) values.set(current.slice(0, index).trim().toLowerCase(), current.slice(index + 1).trim());
  }
  for (const part of parts) {
    if (part === '|' && !depth) {
      add();
      current = '';
    } else {
      if (part === '{{' || part === '[[') depth++;
      if (part === '}}' || part === ']]') depth--;
      current += part;
    }
  }
  add();
  return values;
}

export function wikiTournament(page, rootPage) {
  const revision = page.revisions?.[0];
  if (!revision) throw new Error(`Missing Liquipedia revision for ${page.title}.`);
  const clean = source => source.replace(/<!--[\s\S]*?-->/g, '');
  const source = clean(revision.slots.main.content);
  const root = rootPage ? clean(rootPage.revisions[0].slots.main.content) : source;
  const infobox = root.match(/\{\{Infobox league\b/i);
  if (!infobox) return {games: [], missingIds: 0, stages: [], series: []};
  const tournament = fields(root.slice(infobox.index, templateEnd(root, infobox.index)));
  const tournamentTitle = rootPage?.title ?? page.title;
  const prize = tournamentPrize(tournament);
  const date = tournament.get('date') || tournament.get('sdate');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return {games: [], missingIds: 0, stages: [], series: []};

  const nightShift = (rootPage?.title ?? page.title).match(/^Deadlock Night Shift\/(\d+)\/(NA|EU|APAC)$/);
  const area = tournament.get('region') || tournament.get('country') || '';
  const region = nightShift?.[2] ?? ({Europe: 'EU', CIS: 'EU', 'North America': 'NA', 'United States': 'NA',
    Asia: 'APAC', 'Asia-Pacific': 'APAC', Australia: 'APAC', 'South America': 'SA', Americas: 'Americas'}[area] ?? 'International');
  const name = nightShift ? `Night Shift #${nightShift[1]}` : tournament.get('name') || (rootPage?.title ?? page.title);
  const sourceUrl = `https://liquipedia.net/deadlock/${encodeURIComponent(page.title.replaceAll(' ', '_')).replaceAll('%2F', '/')}`;
  const qualifier = /qualifier/i.test(page.title);
  const groupStage = /group stage/i.test(page.title);
  const games = [];
  const series = [];
  let missingIds = 0;
  const matches = /\{\{\s*Match\s*\|/gi;

  for (let next; (next = matches.exec(source));) {
    const start = next.index;
    const end = templateEnd(source, start);
    matches.lastIndex = end;
    const match = fields(source.slice(start, end));
    const teams = [1, 2].map(side => match.get(`opponent${side}`)?.match(/\{\{\s*TeamOpponent\s*\|([^|}\n]+)/i)?.[1].trim());
    if (teams.some(team => !team || /^(tbd|bye)$/i.test(team)) || teams[0] === teams[1]) continue;

    const round = source.slice(source.lastIndexOf('\n', start - 1) + 1, start).match(/\|([\w-]+)\s*=\s*$/)?.[1] ?? 'match';
    const headerKey = round.replace(/M\d+$/, '');
    const before = source.slice(0, start);
    const headers = [...before.matchAll(/^\s*\|([\w-]+)header\s*=\s*([^\n|]+)/gmi)];
    const header = headers.findLast(([, key]) => key === round || key === headerKey)?.[2].trim();
    const maps = [...match].filter(([key, value]) => /^map\d+$/.test(key) && /^\{\{\s*Map\b/i.test(value))
      .map(([key, value]) => [Number(key.slice(3)), fields(value)]);
    const bestOf = Number(match.get('bestof')) || Math.max(1, ...maps.map(([index]) => index));
    const final = /^R(\d+)M1$/i.test(round) && ![...source.slice(end).matchAll(/\|R(\d+)M\d+\s*=\s*\{\{Match\b/gi)]
      .some(([, following]) => Number(following) >= Number(round.match(/\d+/)[0]));
    const stage = nightShift
      ? (header && /qualif/i.test(header) ? 'Qualifier' : header && /challeng/i.test(header) ? 'Challenger' : bestOf === 1 ? 'Challenger' : /^R\d+M\d+$/i.test(round) && !final ? 'Qualifier' : 'Finals')
      : qualifier ? 'Qualifier' : groupStage ? 'Group Stage' : header || (final ? 'Finals' : 'Playoffs');
    const schedule = match.get('date');
    const scheduled = schedule?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    const seriesId = [page.title, round, scheduled ?? date, ...teams].join(':');
    const entry = {seriesId, teams, bestOf, stage, region, name, sourceUrl, scheduled: scheduled ?? date,
      scheduledAt: bracketStartTime(schedule), date: nightShift ? date : (scheduled ?? date), patch: tournament.get('patch'),
      edition: nightShift ? Number(nightShift[1]) : undefined, revision: revision.revid, title: page.title};
    const recorded = [];
    const reservedIds = [];
    for (const [game, map] of maps.sort(([a], [b]) => a - b)) {
      const listedId = map.get('matchid');
      const validId = /^[1-9]\d{0,15}$/.test(listedId ?? '');
      if (validId) reservedIds.push(listedId);
      const winner = Number(map.get('winner'));
      if (winner !== 1 && winner !== 2) continue;
      const row = {...entry, listedId: validId ? listedId : undefined, game, winner, map, vod: map.get('vod') || match.get('vod')};
      recorded.push(row);
      if (validId) games.push(row);
      else missingIds++;
    }
    if (recorded.length || reservedIds.length || scheduled) series.push({...entry, games: recorded, reservedIds});
  }
  const parent = rootPage?.title ?? page.title;
  const stages = rootPage ? [] : [...source.matchAll(/(?:\|(?:link\d+|page|source)\s*=\s*|\[\[)([^|\]\n}]+)/gi)]
    .map(([, title]) => title.trim().replaceAll('_', ' '))
    .filter(title => title.startsWith(`${parent}/`) && /group stage|qualifier|playoffs|results/i.test(title));
  return {games, missingIds, stages: [...new Set(stages)], series, prize, tournamentTitle};
}

function bracketStartTime(date) {
  const match = date?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\s+\{\{Abbr\/([A-Z]+)\}\})?$/);
  if (!match) return undefined;
  const [, day, time, seconds = '00', zone = 'UTC'] = match;
  const offsets = {UTC: '+00:00', GMT: '+00:00', BRT: '-03:00', EDT: '-04:00', EST: '-05:00',
    CDT: '-05:00', CST: '-06:00', CET: '+01:00', CEST: '+02:00', MSK: '+03:00', AEST: '+10:00', AEDT: '+11:00'};
  return offsets[zone] ? Date.parse(`${day}T${time}:${seconds}${offsets[zone]}`) / 1000 : undefined;
}

export function proGameDate(game, start) {
  return game.edition ? game.date : dayFormat.format(start * 1000);
}
