import {Info} from 'lucide-react';

const week = 7 * 24 * 60 * 60 * 1000;

export default function PatchNotice({patch, asOf}: {patch: string; asOf: number}) {
  const publishedAt = Date.parse(patch);
  if (!Number.isFinite(publishedAt) || asOf >= publishedAt + week) return null;
  return <p className="patch-notice" role="status">
    <Info size={16} aria-hidden="true"/>
    <span><strong>New patch.</strong> Match data is limited while we collect results.</span>
  </p>;
}
