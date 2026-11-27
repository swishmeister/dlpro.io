'use client';

import {useRef, useState, type ReactElement, type ReactNode} from 'react';
import {Tooltip} from 'radix-ui';

function fitWithinViewport(popup: HTMLDivElement | null) {
  if (!popup) return;
  const update = () => {
    const available = Math.max(1, document.documentElement.clientHeight - 24);
    const scale = Math.min(1, available / Math.max(1, popup.offsetHeight));
    popup.style.setProperty('--tooltip-scale', String(scale));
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

export default function BuildTooltip({trigger, children, width, className, category}: {
  trigger: ReactElement;
  children: ReactNode;
  width: number;
  className: string;
  category?: string;
}) {
  const anchor = useRef<HTMLElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  // The popup holds nothing interactive, so it closes as soon as the cursor leaves the trigger and never
  // blocks the neighbouring item: no hover grace area, no pointer capture (see .build-tooltip in globals.css).
  return <Tooltip.Root disableHoverableContent onOpenChange={open => {
    if (open) setContainer(anchor.current?.closest('dialog') ?? null);
  }}>
    <Tooltip.Trigger asChild ref={node => {anchor.current = node;}}>{trigger}</Tooltip.Trigger>
    <Tooltip.Portal container={container ?? undefined}>
      <Tooltip.Content ref={fitWithinViewport} className={`build-tooltip ${className}`} data-category={category}
        style={{width: `min(${width}px, calc(100vw - 24px))`}}
        onClick={event => event.stopPropagation()}
        side="top" align="center" sideOffset={4} collisionPadding={12} sticky="always" hideWhenDetached>
        {children}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}
