import assert from 'node:assert/strict';
import test from 'node:test';
import {packRows} from '../lib/home-layout.ts';

const settings = {columns: 6, outOfOrder: .75, gap: 2};
const headline = [{span: 4, cost: 0}, {span: 6, cost: 2}];
const mid = [{span: 3, cost: 0}, {span: 2, cost: 1}, {span: 4, cost: 1.5}];
const minor = [{span: 2, cost: 0}, {span: 3, cost: 1}];
const layout = boxes => packRows(boxes.map(([id, options]) => ({id, options})), settings).map(({id, span}) => `${id}:${span}`);
const rows = spans => spans.reduce((list, span) => {
  const last = list.at(-1);
  if (last && last.reduce((sum, value) => sum + value, 0) + span <= 6) last.push(span);
  else list.push([span]);
  return list;
}, []);

test('Two headlines each share a row with a smaller box, and the minor boxes fill the last row', () => {
  assert.deepEqual(layout([['match', headline], ['result', headline], ['recent', mid], ['rankings', mid],
    ['pro', minor], ['ranked', minor], ['patch', minor]]),
  ['match:4', 'recent:2', 'result:4', 'rankings:2', 'pro:2', 'ranked:2', 'patch:2']);
});

test('On patch day three headlines fit with every row full and nothing left alone at the end', () => {
  const placed = packRows(['match', 'result', 'patch'].map(id => ({id, options: headline}))
    .concat(['recent', 'rankings'].map(id => ({id, options: mid})), ['pro', 'ranked'].map(id => ({id, options: minor}))), settings);
  assert.equal(placed.length, 7);
  for (const row of rows(placed.map(box => box.span))) assert.equal(row.reduce((sum, span) => sum + span, 0), 6);
  for (const id of ['match', 'result', 'patch']) assert.ok(placed.find(box => box.id === id).span >= 4);
});

test('A layout that cannot fill every row leaves the gap at the end', () => {
  assert.deepEqual(layout([['match', headline], ['result', headline]]), ['match:6', 'result:6']);
  assert.deepEqual(layout([['only', minor]]), ['only:3']);
});

test('The top-ranked box is always placed first, even when another order would fill rows more cheaply', () => {
  const placed = layout([['patch', minor], ['match', headline], ['result', headline]]);
  assert.equal(placed[0].split(':')[0], 'patch');
});
