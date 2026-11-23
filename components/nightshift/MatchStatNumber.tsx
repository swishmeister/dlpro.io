import type {ReactNode} from 'react';

export default function MatchStatNumber({children, leading, title}: {
  children: ReactNode;
  leading?: boolean;
  title?: string;
}) {
  return <span className={leading ? 'match-stat-leader-number' : undefined} title={title}>
    {children}{leading && <span className="sr-only"> Match leader</span>}
  </span>;
}
