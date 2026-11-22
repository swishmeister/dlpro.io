'use client';

import {useLayoutEffect, useRef, type ReactNode} from 'react';

export default function Dialog({children,onClose,label,wide=false,layered=false,className=''}: {
 children: ReactNode; onClose: () => void; label: string;
 wide?: boolean; layered?: boolean; className?: string;
}) {
 const modal=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{
  const element=modal.current;
  if(!element)return;
  element.showModal();
  return ()=>{if(element.open)element.close()};
 },[]);
 return <dialog ref={modal} className="dialog-layer" aria-label={label} onCancel={event=>{
   event.preventDefault();
   onClose();
  }}>
  <div className={`overlay ${layered?'layered-overlay':''}`} onClick={event=>{
    if(event.target===event.currentTarget)onClose();
   }}>
   <div className={`dialog ${wide?'wide':''} ${className}`}>{children}</div>
  </div>
 </dialog>;
}
