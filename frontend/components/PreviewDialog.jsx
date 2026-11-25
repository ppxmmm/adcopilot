'use client';

import {useLayoutEffect,useRef} from 'react';
import Delivery from './Delivery.jsx';

export default function PreviewDialog({project,time,onClose,onProjectChange,guard}) {
  const dialog=useRef(null);
  const reviewRequested=useRef(false);
  useLayoutEffect(()=>{
    const {body,documentElement}=document;
    const scrollX=window.scrollX;
    const scrollY=window.scrollY;
    const savedBody={position:body.style.position,top:body.style.top,left:body.style.left,right:body.style.right};
    const savedOverflow=documentElement.style.overflow;
    const savedGutter=documentElement.style.scrollbarGutter;
    const usesScrollbar=window.innerWidth>documentElement.clientWidth;
    if(usesScrollbar)documentElement.style.scrollbarGutter='stable';
    documentElement.style.overflow='hidden';
    Object.assign(body.style,{position:'fixed',top:(-scrollY)+'px',left:(-scrollX)+'px',right:scrollX+'px'});
    if(!dialog.current.open)dialog.current.showModal();
    return ()=>{
      Object.assign(body.style,savedBody);
      documentElement.style.overflow=savedOverflow;
      documentElement.style.scrollbarGutter=savedGutter;
      window.scrollTo({left:scrollX,top:scrollY,behavior:'instant'});
    };
  },[]);
  return <dialog ref={dialog} className="preview-dialog" aria-labelledby="preview-dialog-title" onClose={()=>onClose(reviewRequested.current)}>
    <header className="preview-dialog-header">
      <div><h2 id="preview-dialog-title">ดูตัวอย่างและส่งออก</h2><p>{project.title}</p></div>
      <button type="button" aria-label="ปิดตัวอย่าง" className="preview-close" autoFocus onClick={()=>dialog.current.close()}>×</button>
    </header>
    <Delivery initial={project} previewTime={time} onClose={()=>dialog.current.close()} onReview={()=>{
      reviewRequested.current=true;
      dialog.current.close();
    }} onProjectChange={onProjectChange} guard={guard}/>
  </dialog>;
}
