import assert from 'node:assert/strict';
import test from 'node:test';
import {inPortalScope, portalDates, portalTournaments} from '../lib/pro-collection.mjs';

test('portal dates cover single days, ranges within a month, across months and across years', () => {
  assert.deepEqual(portalDates('Dec 09, 2026'), {start: '2026-12-09', end: '2026-12-09'});
  assert.deepEqual(portalDates('Feb 23–28, 2027'), {start: '2027-02-23', end: '2027-02-28'});
  assert.deepEqual(portalDates('Nov 26 – Dec 10, 2026'), {start: '2026-11-26', end: '2026-12-10'});
  assert.deepEqual(portalDates('Dec 28 – Jan 03, 2027'), {start: '2026-12-28', end: '2027-01-03'});
  assert.deepEqual(portalDates('Dec 28, 2026 – Jan 03, 2027'), {start: '2026-12-28', end: '2027-01-03'});
  assert.equal(portalDates('TBA'), undefined);
});

const row = (tier, path, name, date, prize, places, participants) => `<tr class="table2&#95;&#95;row--body">
<td data-nowrap="">${tier}</td><td data-nowrap=""></td>
<td class="column&#95;&#95;tournament" data-nowrap=""><a href="/deadlock/${path}" title="${name}">${name}</a></td>
<td data-nowrap="">${date}</td><td data-nowrap="">${prize}</td>
<td data-nowrap=""><div>${places.map(place => `<span><span class="flag"><a href="/deadlock/Category:${place}"><img alt="${place}"/></a></span>&#160;${place}</span>`).join('')}</div></td>
<td data-nowrap="">${participants}</td><td>TBD</td><td>TBD</td></tr>`;

test('portal tournaments are read from the Upcoming and Ongoing tables only', () => {
  const html = `<h3 id="Upcoming">Upcoming</h3><table>
${row('<a>Week.</a>&#160;(<a>B-Tier</a>)', 'Deadlock_Night_Shift/68/EU', 'Deadlock Night Shift #68 - Europe', 'Dec 09, 2026', '$1,000', ['Europe'], '4')}
${row('<a>A-Tier</a>', '1win_tourney_deadlock/06', '1win tourney deadlock 06', 'Dec 08–13, 2026', '$11,000', ['Europe', 'CIS'], '-')}
${row('<a>C-Tier</a>', 'Nocturne_Swim/6', 'Nocturne Swim #06', 'Dec 06, 2026', '$525', ['Asia'], '4')}
</table><h3 id="Ongoing">Ongoing</h3><table>
${row('<a>C-Tier</a>', 'Arab_Deadlock_Championship', 'Arab Deadlock Championship', 'Nov 26 – Dec 10, 2026', '$650', ['MENA'], '14')}
</table><h3 id="Five_Most_Recent">Five Most Recent</h3><table>
${row('<a>A-Tier</a>', '1win_tourney_deadlock/05', '1win tourney deadlock 05', 'Nov 24–29, 2026', '$11,000', ['Europe'], '33')}
</table>`;
  const tournaments = portalTournaments(html);
  assert.deepEqual(tournaments.map(entry => [entry.status, entry.title]), [
    ['upcoming', 'Deadlock Night Shift/68/EU'], ['upcoming', '1win tourney deadlock/06'],
    ['upcoming', 'Nocturne Swim/6'], ['ongoing', 'Arab Deadlock Championship'],
  ]);
  assert.deepEqual(tournaments[0], {
    status: 'upcoming', title: 'Deadlock Night Shift/68/EU', name: 'Deadlock Night Shift #68 - Europe', tier: 'B', weekly: true,
    start: '2026-12-09', end: '2026-12-09', prize: '$1,000', locations: ['Europe'], participants: 4,
    url: 'https://liquipedia.net/deadlock/Deadlock_Night_Shift/68/EU',
  });
  assert.equal(tournaments[1].participants, undefined);
  assert.deepEqual(tournaments[1].locations, ['Europe', 'CIS']);
  assert.deepEqual(tournaments.filter(inPortalScope).map(entry => entry.title), ['Deadlock Night Shift/68/EU', '1win tourney deadlock/06']);
});
