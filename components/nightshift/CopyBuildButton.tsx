'use client';

import {Check, CircleAlert, ClipboardCopy, X} from 'lucide-react';
import {useEffect, useRef, useState, type MouseEvent} from 'react';
import {makeDeadlockBuildCode, type BuildAbilityStep, type BuildHistory, type BuildIdentity, type BuildPurchase} from '@/lib/deadlock-build-code';

export type BuildCodeSource = BuildHistory | {url: string; accountId: number};

async function archiveBuild({url, accountId}: {url: string; accountId: number}): Promise<BuildHistory> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the build. Try again.');
  const {players} = await response.json() as {
    players?: {accountId: number; purchases?: (BuildPurchase & {type: string})[]; abilityEvents?: BuildAbilityStep[]}[];
  };
  const player = players?.find(entry => entry.accountId === accountId);
  return {items: player?.purchases?.filter(item => item.type === 'upgrade') ?? [], steps: player?.abilityEvents};
}

function ManualBuildCode({code, onClose}: {code: string; onClose: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    field.current?.select();
  }, []);

  return <dialog className="build-code-dialog" ref={dialog} aria-label="Deadlock build code" onClose={onClose}
    onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <h3 className="build-code-title">Copy build code</h3>
    <button className="icon-button dialog-close" type="button" aria-label="Close build code" onClick={() => dialog.current?.close()}><X size={22}/></button>
    <p>Copy the selected code, then choose Paste Build in Deadlock’s build editor.</p>
    <textarea ref={field} aria-label="Build code" value={code} readOnly onFocus={event => event.currentTarget.select()}/>
    <button className="secondary" type="button" onClick={() => dialog.current?.close()}>Done</button>
  </dialog>;
}

export default function CopyBuildButton({identity, source, iconOnly = false}: {
  identity: BuildIdentity; source: BuildCodeSource; iconOnly?: boolean;
}) {
  const [copying, setCopying] = useState(false);
  const [status, setStatus] = useState('');
  const [manualCode, setManualCode] = useState('');
  const copied = status === 'Build code copied';
  const failed = status !== '' && !copied;
  const Icon = copied ? Check : failed ? CircleAlert : ClipboardCopy;

  async function copy(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setStatus('');
    setCopying(true);
    try {
      if ('items' in source) {
        const code = makeDeadlockBuildCode(identity, source.items, source.steps);
        try {
          await navigator.clipboard.writeText(code);
        } catch {
          setManualCode(code);
          return;
        }
      } else {
        const code = archiveBuild(source).then(({items, steps}) => makeDeadlockBuildCode(identity, items, steps));
        try {
          // Start the clipboard write in the click handler, before fetching archived items.
          if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
            await navigator.clipboard.writeText(await code);
          } else {
            await navigator.clipboard.write([new ClipboardItem({'text/plain': code.then(value => new Blob([value], {type: 'text/plain'}))})]);
          }
        } catch {
          setManualCode(await code);
          return;
        }
      }
      setStatus('Build code copied');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not copy this build. Try again.');
    } finally {
      setCopying(false);
    }
  }

  return <>
    <button type="button" className={iconOnly ? 'match-card-copy' : 'secondary build-code-copy'} onClick={copy}
      title={status || 'Copy build code'} aria-label={iconOnly ? `Copy ${identity.playerName}’s ${identity.heroName} build code` : undefined}
      data-copied={copied} data-copy-error={failed} disabled={copying}>
      {iconOnly && <Icon size={16} aria-hidden="true"/>}
      {!iconOnly && (copying ? 'Preparing code…' : copied ? 'Copied' : failed ? 'Retry copy' : 'Copy build code')}
    </button>
    <span role="status" className="sr-only">{status}</span>
    {manualCode && <ManualBuildCode code={manualCode} onClose={() => setManualCode('')}/>}
  </>;
}
