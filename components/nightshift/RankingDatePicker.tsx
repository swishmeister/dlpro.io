'use client';

import {CalendarDays} from 'lucide-react';
import {useRouter} from 'next/navigation';

/* Jump to the ranking on any day: a plain GET form (so it works without JavaScript through its button),
   sent as soon as a date is picked. */
export default function RankingDatePicker({region, value, min, max}: {region: string; value: string; min: string; max: string}) {
  const router = useRouter();
  return <form className="ranking-date-picker" method="get" action="/pro/rankings">
    <input type="hidden" name="region" value={region}/>
    <input type="hidden" name="by" value="date"/>
    <label>
      <CalendarDays size={16} aria-hidden="true"/>
      <span className="sr-only">Ranking date</span>
      <input type="date" name="date" defaultValue={value} min={min} max={max} required
        onChange={event => {
          const date = event.currentTarget.value;
          if (date) router.push(`/pro/rankings?${new URLSearchParams({region, date, by: 'date'})}`);
        }}/>
    </label>
    <button type="submit" className="sr-only">Show ranking</button>
  </form>;
}
