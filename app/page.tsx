import PlayerSearch from '@/components/nightshift/PlayerSearch';
import {listPlayerHistories} from '@/lib/player-history';

export default function HomePage() {
  return <PlayerSearch players={listPlayerHistories()}/>;
}
