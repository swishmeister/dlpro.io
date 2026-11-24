import assert from 'node:assert/strict';
import test from 'node:test';
import {tournamentIndex, wikiTournament} from '../lib/pro-collection.mjs';

test('the tournament index includes events ending on or after the patch date', () => {
  const row = (path, date) => `<tr><td>Icon</td><td><a href="/deadlock/${path}">Event</a></td><td>${date}</td></tr>`;
  assert.deepEqual(tournamentIndex([
    row('Early_Event', 'Sep 27, 2026'),
    row('Cross_Month', 'Sep 27–Oct 02, 2026'),
    row('Tournament/1', 'Nov 10–15, 2026'),
  ].join('')), ['Cross Month', 'Tournament/1']);
});

test('brackets parse group-stage maps and distinguish missing IDs from unplayed maps', () => {
  const page = (title, content) => ({title, revisions: [{revid: 123, slots: {main: {content}}}]});
  const event = page('Example Cup', '{{Infobox league|name=Example Cup|sdate=2026-11-10|country=Europe}}\n[[Example_Cup/Group_Stage|Group stage]]');
  const stage = page('Example Cup/Group Stage', `
{{Matchlist|title=Day 1
|M1={{Match|bestof=2|opponent1={{TeamOpponent|A|substitutes={{Persons|X}}}}|opponent2={{TeamOpponent|B}}
|date=2026-11-11 12:30 {{Abbr/CET}}
|map1={{Map|winner=2|matchid=150|team2side=amber|length=30:03}}
|map2={{Map|winner=1|matchid=}}
|map3={{Map|winner=skip}}
}}
}}
`);
  assert.deepEqual(wikiTournament(event).stages, ['Example Cup/Group Stage']);
  const {games, missingIds} = wikiTournament(stage, event);
  assert.equal(missingIds, 1);
  assert.equal(games.length, 1);
  assert.deepEqual(games[0].teams, ['A', 'B']);
  assert.equal(games[0].stage, 'Group Stage');
  assert.equal(games[0].region, 'EU');
  assert.equal(games[0].bestOf, 2);
});
