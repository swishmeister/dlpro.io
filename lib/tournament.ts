export function tournamentLogo(eventName: string) {
  return /^(?:Deadlock )?Night Shift\b/i.test(eventName) ? '/branding/night-shift-na.webp' : undefined;
}
