import assert from 'node:assert/strict';
import test from 'node:test';
import {wikiStructure} from '../lib/pro-collection.mjs';

const page = content => ({title: 'Example/1', revisions: [{slots: {main: {content}}}]});

test('group standings count every place that is not marked down as advancing', () => {
  const [standings] = wikiStructure(page(`==Group Stage==
{{GroupStandings
|title=Group Stage
|bg=1=seedup, 2-3=up, 4=stay, 5-7=down
}}`));
  assert.deepEqual(standings, {kind: 'standings', title: 'Group Stage', places: 7, advance: [[1, 4]]});
});

test('a bracket keeps its empty slots, so it can be drawn before teams are placed', () => {
  const [bracket] = wikiStructure(page(`==Playoffs==
{{Bracket|Bracket/4|id=abc
|R1M1={{Match|bestof=3|opponent1={{TeamOpponent|Leviathan}}|opponent2={{TeamOpponent|}}}}
|R1M2={{Match|bestof=3}}
|R2M1={{Match|bestof=5}}
}}`));
  assert.equal(bracket.kind, 'bracket');
  assert.equal(bracket.layout, 'Bracket/4');
  assert.deepEqual(bracket.rounds.map(round => round.matches.map(match => [match.key, match.teams, match.bestOf])), [
    [['R1M1', ['Leviathan', null], 3], ['R1M2', [null, null], 3]],
    [['R2M1', [null, null], 5]],
  ]);
});
