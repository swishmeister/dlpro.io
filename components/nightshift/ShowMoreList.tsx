'use client';

import {useId, useState, type ReactNode} from 'react';
import {ChevronDown, ChevronUp} from 'lucide-react';

/* A list that starts with `step` items and grows by `step` with the down arrow under it, like the ranked
   Trending list; the up arrow, there once it has grown, takes it back down by `step`. */
export default function ShowMoreList({items, step, noun}: {
  items: ReactNode[]; step: number;
  /** What the items are, singular and plural, for the arrows' labels. */
  noun: [string, string];
}) {
  const id = useId();
  const [shown, setShown] = useState(step);
  const more = Math.min(step, items.length - shown);
  const grown = shown > step;
  return <>
    <ol id={id}>{items.slice(0, shown)}</ol>
    {(more > 0 || grown) && <div className="ranked-trend-resize">
      {grown && <button type="button" className="ranked-trend-more" aria-controls={id} onClick={() => setShown(count => Math.max(step, count - step))}
        aria-label={`Show fewer ${noun[1]}`} title={`Show fewer ${noun[1]}`}>
        <ChevronUp size={22} aria-hidden="true"/>
      </button>}
      {more > 0 && <button type="button" className="ranked-trend-more" aria-controls={id} onClick={() => setShown(count => count + step)}
        aria-label={`Show ${more} more ${more === 1 ? noun[0] : noun[1]}`} title={`Show ${more} more ${more === 1 ? noun[0] : noun[1]}`}>
        <ChevronDown size={22} aria-hidden="true"/>
      </button>}
    </div>}
  </>;
}
