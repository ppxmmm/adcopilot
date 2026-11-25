'use client';

import {useEffect,useRef} from 'react';
import Wordmark from './Wordmark.jsx';

export default function Welcome({onFinished}) {
  const dialog=useRef(null);
  useEffect(()=>{
    const screen=dialog.current;
    if(!screen.open)screen.showModal();
    const timer=window.setTimeout(()=>screen.close(),2150);
    return ()=>window.clearTimeout(timer);
  },[onFinished]);
  function finish() {
    onFinished(true);
    document.getElementById('main')?.focus({preventScroll:true});
  }
  return <dialog ref={dialog} className="welcome-screen" aria-label="ยินดีต้อนรับสู่ AD Copilot" onClose={finish}>
    <div className="welcome-art" aria-hidden="true"/>
    <div className="welcome-lockup" aria-hidden="true">
      <div className="welcome-wordmark"><Wordmark decorative variant="across"/></div>
    </div>
    <button type="button" className="button secondary welcome-enter" autoFocus onClick={()=>dialog.current.close()}>
      เข้าสู่เว็บไซต์ <span lang="en">↗</span>
    </button>
  </dialog>;
}
