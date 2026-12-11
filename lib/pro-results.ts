/* Match Results (app/pro/page.tsx): shared between the server page, its client list and the series API. */

/** A game's series, or the game itself when it has none: the key the list groups by and the series API reads. */
export const archiveSeriesKey = (match: {id: string; event: {series?: {id: string} | null}}) =>
  match.event.series ? `series-${match.event.series.id}` : `match-${match.id}`;
