'use client';
import {usePathname,useRouter} from 'next/navigation';
import Link from 'next/link';
import Wordmark from './Wordmark.jsx';

const paths={
  arrow:'M4 12h15m-6-6 6 6-6 6',back:'m10 6-6 6 6 6m-6-6h16',
  upload:'M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4',play:'m8 5 12 7-12 7z',
  film:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4',
  wave:'M2 12h2l2-5 3 10 3-14 3 18 3-14 2 5h2',
  plus:'M12 5v14M5 12h14',check:'m5 12 4 4L19 6',
  sound:'M3 9h4l5-5v16l-5-5H3zm13 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12',
  headphones:'M3 14v-2a9 9 0 0 1 18 0v2M3 14v5h4v-7H4zm18 0v5h-4v-7h3z',
  sparkle:'M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10z',edit:'m13 6 5 5M4 20l4-1L21 6l-4-4L4 15z',
  download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4'
};
export function Icon({name,size=18}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
let usageScroll=0;
function scrollToUsage(event) {
  const target=document.getElementById('usage');
  if(!target)return;
  event.preventDefault();
  history.pushState(null,'','#usage');
  const top=Math.max(0,target.getBoundingClientRect().top+window.scrollY-24);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){window.scrollTo(0,top);return;}
  const start=window.scrollY;
  const change=top-start;
  const duration=1400;
  const begin=performance.now();
  cancelAnimationFrame(usageScroll);
  function step(now) {
    const progress=Math.min(1,(now-begin)/duration);
    window.scrollTo(0,start+change*(1-Math.pow(1-progress,3)));
    if(progress<1)usageScroll=requestAnimationFrame(step);
  }
  usageScroll=requestAnimationFrame(step);
}
export function Shell({children,marketing=false,upload=false,guard}) {
  const router=useRouter();
  const pathname=usePathname();
  const onProjects=pathname==='/projects';
  const onStory=onProjects||pathname==='/new'||pathname.startsWith('/review');
  function openPage(href) {
    return event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
      if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      guard?.(event);
      if(event.defaultPrevented)return;
      event.preventDefault();
      document.getElementById('main')?.classList.add('page-exit');
      window.setTimeout(()=>router.push(href),380);
    };
  }
  function followLink(event) {
    const link=event.target.closest?.('a[href]');
    if(!link||link.target||link.hasAttribute('download'))return;
    const url=new URL(link.href,window.location.href);
    if(url.origin!==window.location.origin)return;
    if(url.pathname===window.location.pathname&&url.hash)return;
    openPage(url.pathname+url.search)(event);
  }
  const story=marketing||onStory;
  return <div className={story?'site marketing':'site workspace'}>
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="logotype" onNavigate={guard}><Wordmark/></Link>
        <nav aria-label="เมนูหลัก">
          {marketing&&<a className="story-nav" href="#usage" onClick={scrollToUsage}>วิธีใช้งาน</a>}
          {onProjects
            ?<Link href="/" onNavigate={guard} onClick={openPage('/')}>หน้าแรก <Icon name="arrow" size={15}/></Link>
            :<Link href="/projects" onNavigate={guard} onClick={openPage('/projects')}>โครงการของฉัน <Icon name="arrow" size={15}/></Link>}
        </nav>
        {upload&&<Link href="/new" className="button primary header-upload" onNavigate={guard}><Icon name="upload"/> อัปโหลดวิดีโอ</Link>}
      </div>
    </header>
    <main id="main" tabIndex={-1} onClick={followLink}>{children}</main>
  </div>;
}
export function PageTitle({title,description,children}) {
  return <div className="page-head"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children&&<div className="actions">{children}</div>}</div>;
}
export function Stages({id,active,guard,onPreview}) {
  return <nav className="stages" aria-label="ขั้นตอนโครงการ">
    {[['upload','อัปโหลด'],['review','ตรวจทานคำบรรยาย'],['export','ดูตัวอย่างและส่งออก']].map(([step,label],index)=>{
      const content=<><span className="stage-index">{index===0&&active!=='upload'?<Icon name="check" size={12}/>:index+1}</span>{label}</>;
      if(step==='export'&&onPreview)return <button key={step} type="button" aria-haspopup="dialog" onClick={onPreview}>{content}</button>;
      if(id&&step!=='upload'&&step!==active)return <Link key={step} href={'/'+step+'/'+id} onNavigate={guard}>{content}</Link>;
      return <span key={step} aria-current={active===step?'step':undefined}>{content}</span>;
    })}
  </nav>;
}
export const statusNames={ready:'พร้อมตรวจทาน',processing:'กำลังเตรียมวิดีโอ',failed:'เตรียมวิดีโอไม่สำเร็จ',approved:'อนุมัติแล้ว',review:'รอตรวจทาน',draft:'ฉบับร่าง'};
export function Badge({status}) { return <span className={'badge '+status}><i/>{statusNames[status]||status}</span>; }
export function Notice({message,error=false}) {return <div className={'notice'+(error?' bad':'')} role="status" aria-live="polite">{message}</div>;}
