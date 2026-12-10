import {isNewPatch} from '@/lib/ranked';

export default function PatchNotice({matchCount}: {matchCount: number}) {
  if (!isNewPatch(matchCount)) return null;
  return <p className="patch-notice" role="status">
    <span><strong>New patch.</strong> Match data is limited while we collect results.</span>
  </p>;
}
