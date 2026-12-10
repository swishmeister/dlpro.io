
const tabs = [
  {label: 'Build & abilities'},
  {label: 'Damage by type'},
  {label: 'Souls by source'},
] as const;

export type RankedDetailTab = typeof tabs[number]['label'] | 'Match Stats';

type DetailTabsProps = {
  tab: RankedDetailTab;
  onChange: (tab: RankedDetailTab) => void;
  includeMatchStats?: boolean;
};

export default function PlayerDetailTabs({tab, onChange, includeMatchStats}: DetailTabsProps) {
  return <div className="detail-tabs" role="group" aria-label={includeMatchStats ? 'Match details views' : 'Player details'}>
    {includeMatchStats && <button type="button" className={tab === 'Match Stats' ? 'active' : ''}
      aria-pressed={tab === 'Match Stats'} onClick={() => onChange('Match Stats')}>
      <Table2 size={16} aria-hidden="true"/>Match Stats
    </button>}
    {tabs.map(({label}) => <button type="button" key={label} className={tab === label ? 'active' : ''}
      aria-pressed={tab === label} onClick={() => onChange(label)}>
      {label}
    </button>)}
  </div>;
}import {Table2} from 'lucide-react';

