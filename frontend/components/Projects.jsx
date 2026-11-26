'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {api} from '../lib/api.js';
import {Badge,Icon,Notice,Shell} from './Ui.jsx';
import ProjectCover from './ProjectCover.jsx';

function Progress({project}) {
  if(project.status!=='ready')return <Badge status={project.status}/>;
  if(!project.total)return <span>ยังไม่มีช่วงคำบรรยาย</span>;
  return <><span>{project.approved} / {project.total} ช่วงได้รับอนุมัติ</span><progress aria-label="คำบรรยายที่อนุมัติ" value={project.approved} max={project.total||1}/></>;
}
export default function Projects({projects}) {
  const router=useRouter();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const recent=[...projects].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const [latest,...others]=recent;
  const href=p=>(p.status==='ready'?'/review/':'/processing/')+p.id;
  const date=new Intl.DateTimeFormat('th-TH',{dateStyle:'medium',timeZone:'Asia/Bangkok'});
  const changed=p=>date.format(new Date(p.updatedAt.replace(' ','T')+'Z'));
  async function demo() {
    setBusy(true);
    try {const {id}=await api('/demo','POST');router.push('/review/'+id);}
    catch(err){setError(err.message);setBusy(false);}
  }
  return <Shell><div className="projects-story">
    <section className="projects-open" aria-labelledby="projects-title">
      <div className="story-container projects-open-grid">
        <div className="projects-open-copy">
          <div className="hero-leader" aria-hidden="true">
            <span className="hero-sprocket">{Array.from({length:7},(_,index)=><i key={index} style={{'--i':index}}/>)}</span>
            <span className="hero-meter">{Array.from({length:11},(_,index)=><i key={index} style={{'--i':index}}/>)}</span>
          </div>
          <h1 id="projects-title">โครงการของฉัน</h1>
          {latest?<>
            <p className="recent-label"><Icon name="film" size={15}/> ทำต่อจากโครงการล่าสุด</p>
            <h2 id="recent-title">{latest.title}</h2>
            <p className="project-date">แก้ไขล่าสุด {changed(latest)}</p>
            <div className="recent-progress"><Progress project={latest}/></div>
          </>:
            <p>อัปโหลดวิดีโอ ตรวจทานคำบรรยายทีละช่วง แล้วฟังพร้อมภาพก่อนส่งออก</p>}
          <Notice message={error} error/>
          <div className="projects-actions">
            {latest&&<Link href={href(latest)} className="button primary">เปิดโครงการ <Icon name="arrow"/></Link>}
            <Link href="/new" className={latest?'button secondary':'button primary'}><Icon name="plus"/> สร้างโครงการใหม่</Link>
          </div>
        </div>
        <div className="projects-open-still">
          {latest?<ProjectCover project={latest}/>:<figure className="story-still"><img src="/demo/classroom.jpg" alt="นักเรียนถือสมุดอยู่ในห้องเรียนยามเย็น" width="1280" height="720"/><figcaption><Icon name="film" size={16}/> ฉากตัวอย่าง · ห้องเรียนหลังเลิกเรียน</figcaption></figure>}
        </div>
      </div>
    </section>
    {others.length>0&&<section className="projects-library" aria-labelledby="library-title"><div className="story-container">
      <h2 id="library-title">โครงการอื่น ๆ</h2>
      <ul>{others.map(project=><li key={project.id}><article className="projects-card">
        <ProjectCover project={project}/>
        <Link href={href(project)} className="projects-card-copy"><div className="project-card-heading"><strong>{project.title}</strong><Icon name="arrow" size={18}/></div>
          <span className="muted">แก้ไขล่าสุด {changed(project)}</span><div className="list-state"><Progress project={project}/></div>
        </Link>
      </article></li>)}</ul>
    </div></section>}
    {!recent.some(p=>p.mode==='sample')&&<div className="story-container sample-entry"><span>อยากลองก่อนอัปโหลดวิดีโอของคุณ?</span><button className="text-link" onClick={demo} disabled={busy}>เปิดโครงการตัวอย่าง <Icon name="arrow"/></button></div>}
    <footer className="projects-foot"><div className="story-container"><span>AD Copilot</span><span className="hero-sprocket" aria-hidden="true">{Array.from({length:7},(_,index)=><i key={index}/>)}</span><span>เสียงบรรยายภาพภาษาไทย · ตรวจทานก่อนสร้างเสียง</span></div></footer>
  </div></Shell>;
}
