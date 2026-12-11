import MatchResults from '@/components/nightshift/MatchResults';
import {official} from '@/lib/pro-archive';

/* Match Results. The archive renders here on the server and the browser gets only what the list shows: each game
   without its players and draft, which the series window loads when opened (app/api/pro-series). Sending the
   archive whole made this page's script about 10 MB. */
const listed = official.map(match => ({...match, players: [], event: {...match.event, draft: undefined}}));

export default function MatchResultsPage() {
  return <MatchResults events={listed}/>;
}
