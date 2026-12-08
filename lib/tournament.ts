/* Event logos by event name: Night Shift, and the organisers whose artwork is in public/branding (also used for
   their trophies). Events without one get a plain trophy mark where a logo is shown. */
const logos: [RegExp, string][] = [
  [/^(?:Deadlock )?Night Shift\b/i, 'night-shift-na.webp'],
  [/^1win\b/i, '1win.webp'],
  [/^JAMRAVE\b/i, 'jamside.png'],
  [/^Polymarket\b/i, 'polymarket.webp'],
  [/^BUBCUP\b/i, 'bubcup.png'],
  [/^Deadlocker\b/i, 'deadlocker.png'],
];

export function tournamentLogo(eventName: string) {
  const logo = logos.find(([pattern]) => pattern.test(eventName))?.[1];
  return logo && `/branding/${logo}`;
}
