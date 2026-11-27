import assert from 'node:assert/strict';
import test from 'node:test';
import {itemTooltipText} from '../lib/item-tooltip-text.mjs';

test('item descriptions preserve emphasis on individual phrases', () => {
  assert.deepEqual(itemTooltipText('When you <span class="highlight">Dash-Jump</span> you gain <span class="highlight">Fire Rate</span>.'), [
    {text: 'When you '},
    {text: 'Dash-Jump', tone: 'highlight'},
    {text: ' you gain '},
    {text: 'Fire Rate', tone: 'highlight'},
    {text: '.'},
  ]);
});

test('item descriptions map known stat tones and discard markup and icons', () => {
  assert.deepEqual(itemTooltipText('<svg><path d="..."/></svg><span class="inline-attribute-label SpiritDamage">spirit damage</span><br><span class="diminish">A <span>note</span>.</span>'), [
    {text: 'spirit damage', tone: 'spirit'},
    {text: '\n'},
    {text: 'A note.', tone: 'muted'},
  ]);
  assert.equal(itemTooltipText(' Just a <img src="example" onerror="alert(1)"> description. '), 'Just a description.');
  assert.equal(itemTooltipText(null), '');
});
