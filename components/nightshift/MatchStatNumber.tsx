import type {ReactNode} from 'react';
import type {LeaderStat} from '@/lib/match-leaders.mjs';

export default function MatchStatNumber({children, leading, metric, title}: {
  children: ReactNode;
  leading?: boolean;
  metric?: LeaderStat;
  title?: string;
}) {
  return <span className="match-stat-number" data-metric={metric} data-leader={leading || undefined} title={title}>
    {children}{leading && <span className="sr-only"> Match leader</span>}
  </span>;
}
