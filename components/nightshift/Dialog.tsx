'use client';

import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {X} from 'lucide-react';

/** A popup's title bar: the title on the left and the close button on the right, pinned to the top while the popup scrolls. */
export function DialogTitlebar({children, label, onClose, className = ''}: {
 children: ReactNode; label: string; onClose: () => void; className?: string;
}) {
 return <header className={`dialog-titlebar ${className}`}>
  {children}
  <button className="icon-button dialog-close" type="button" aria-label={`Close ${label.toLowerCase()}`} onClick={onClose}><X size={22}/></button>
 </header>;
}

export default function Dialog({children,onClose,label,title,wide=false,layered=false,className=''}: {
 children: ReactNode; onClose: () => void; label: string;
 /** The title bar's title. Without one the content brings its own bar (DialogTitlebar). */
 title?: ReactNode;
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
   <div className={`dialog ${wide?'wide':''} ${className}`}>
    {title!==undefined&&<DialogTitlebar label={label} onClose={onClose}><h2 className="dialog-title">{title}</h2></DialogTitlebar>}
    {children}
   </div>
  </div>
 </dialog>;
}
