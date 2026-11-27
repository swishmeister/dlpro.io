const attributeTones = {
  '#ec9719': 'weapon',
  '#0f9': 'vitality',
  '#ce90ff': 'spirit',
};

/** @param {string} tag */
function spanTone(tag) {
  const classes = tag.match(/\bclass="([^"]*)"/i)?.[1].split(/\s+/) ?? [];
  if (classes.includes('diminish')) return 'muted';
  if (classes.includes('highlight')) return 'highlight';
  if (classes.includes('isNegative')) return 'negative';
  if (classes.some(name => /^highlight_(?:weapon|courage)$/.test(name))) return 'weapon';
  if (classes.some(name => /^highlight_(?:tech|spirit)$/.test(name))) return 'spirit';
  if (classes.some(name => /^highlight_(?:armor|fortitude)$/.test(name))) return 'vitality';
  if (!classes.includes('inline-attribute-label')) return;

  const color = tag.match(/\bstyle="[^"]*\bcolor:\s*(#[\da-f]+)\b/i)?.[1].toLowerCase();
  if (color && Object.hasOwn(attributeTones, color)) return attributeTones[color];
  return classes.some(name => /^(?:bonus)?spirit(?:damage|dps)?$/i.test(name)) ? 'spirit' : 'highlight';
}

/**
 * Preserve game emphasis as text runs. No markup or inline styles reach the browser.
 * @param {string | null} [source]
 */
export function itemTooltipText(source = '') {
  /** @type {{text: string, tone?: string}[]} */
  const runs = [];
  /** @type {(string | undefined)[]} */
  const tones = [];
  const tokens = (source ?? '').replace(/<(svg|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .match(/<[^>]*>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (/^<span\b/i.test(token)) {
      tones.push(spanTone(token) ?? tones.at(-1));
      continue;
    }
    if (/^<\/span\s*>$/i.test(token)) {
      tones.pop();
      continue;
    }
    const lineBreak = /^<br\s*\/?>$/i.test(token);
    if (!lineBreak && token.startsWith('<')) continue;
    const tone = tones.at(-1);
    const last = runs.at(-1);
    let text = lineBreak ? '\n' : token.replace(/\s+/g, ' ');
    if (!last || /\s$/.test(last.text)) text = lineBreak ? text : text.trimStart();
    if (!text) continue;
    if (last && last.tone === tone) last.text += text;
    else runs.push(tone ? {text, tone} : {text});
  }
  while (runs.length) {
    const last = runs.at(-1);
    if (!last) break;
    last.text = last.text.trimEnd();
    if (last.text) break;
    runs.pop();
  }
  return runs.some(run => run.tone) ? runs : runs.map(run => run.text).join('');
}
