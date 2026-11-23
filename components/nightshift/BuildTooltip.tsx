'use client';

import {useRef, useState, type ReactElement, type ReactNode} from 'react';
import {Tooltip} from 'radix-ui';

function fitWithinViewport(popup: HTMLDivElement | null) {
  if (!popup) return;
  const update = () => {
    const available = Math.max(1, document.documentElement.clientHeight - 24);
    const scale = Math.min(1, available / Math.max(1, popup.offsetHeight));
    popup.style.setProperty('--item-popup-scale', String(scale));
  };
  update();
  const observer = new ResizeObserver(update);
  observer.observe(popup);
  window.addEventListener('resize', update);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', update);
  };
}

export default function BuildTooltip({trigger, children, width, className, category, fitViewport = false}: {
  trigger: ReactElement;
  children: ReactNode;
  width: number;
  className: string;
  category?: string;
  fitViewport?: boolean;
}) {
  const anchor = useRef<HTMLElement>(null);
  const [placement, setPlacement] = useState<{container: HTMLElement | null; offset: number}>({container: null, offset: 0});

  return <Tooltip.Root onOpenChange={open => {
    if (!open || !anchor.current) return;
    const container = anchor.current.closest('dialog');
    if (fitViewport) {
      setPlacement({container, offset: 0});
      return;
    }
    const padding = 12;
    const bounds = anchor.current.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    const popupWidth = Math.min(width, viewport - 2 * padding);
    const centered = bounds.left + (bounds.width - popupWidth) / 2;
    const left = Math.max(padding, Math.min(centered, viewport - padding - popupWidth));
    setPlacement({container, offset: left - bounds.left});
  }}>
    <Tooltip.Trigger asChild ref={node => {anchor.current = node;}}>{trigger}</Tooltip.Trigger>
    <Tooltip.Portal container={placement.container ?? undefined}>
      <Tooltip.Content ref={fitViewport ? fitWithinViewport : undefined} className={`build-tooltip ${className}`} data-category={category}
        style={{width: `min(${width}px, calc(100vw - 24px))`}}
        side="top" align={fitViewport ? 'center' : 'start'} alignOffset={placement.offset} sideOffset={8}
        collisionPadding={12} avoidCollisions={fitViewport} sticky={fitViewport ? 'always' : 'partial'} hideWhenDetached>
        {children}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}
