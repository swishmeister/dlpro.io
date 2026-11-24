import type {RankedHero} from './ranked';

export type ScrimTeam = {
  name: string;
  players: {accountId: number; name: string}[];
};

export type ScrimSide = {
  name: string | null;
  registeredPlayers: number;
  heroes: RankedHero[];
};

export type ScrimMatch = {
  id: string;
  startTime: number;
  duration: number;
  winner: number;
  sides: ScrimSide[];
};
