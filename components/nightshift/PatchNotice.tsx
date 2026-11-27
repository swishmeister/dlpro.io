import {Info} from 'lucide-react';
import {isNewPatch} from '@/lib/ranked';

export default function PatchNotice({matchCount}: {matchCount: number}) {
  if (!isNewPatch(matchCount)) return null;
  return <p className="patch-notice" role="status">
    <Info size={16} aria-hidden="true"/>
    <span><strong>New patch.</strong> Match data is limited while we collect results.</span>
  </p>;
}
