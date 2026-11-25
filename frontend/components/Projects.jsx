'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {api} from '../lib/api.js';
import {Badge,Icon,Notice,PageTitle,Shell} from './Ui.jsx';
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
  const createProject=<Link href="/new" className="button primary"><Icon name="plus"/> สร้างโครงการใหม่</Link>;
  return <Shell><div className="container page projects-page">
    <PageTitle title="โครงการของฉัน" description="สร้างและตรวจทานเสียงบรรยายภาพของคุณ">{createProject}</PageTitle>
    <Notice message={error} error/>
    {latest?<section className="recent-project" aria-labelledby="recent-title"><div className="project-feature-copy">
      <div className="recent-label"><Icon name="film" size={15}/> ทำต่อจากโครงการล่าสุด</div>
      <h2 id="recent-title">{latest.title}</h2>
      <p className="project-date">แก้ไขล่าสุด {changed(latest)}</p>
      <div className="recent-progress"><Progress project={latest}/></div>
      <Link href={href(latest)} className="button primary">เปิดโครงการ <Icon name="arrow"/></Link>
    </div><ProjectCover project={latest}/></section>:<section className="first-project"><div className="project-feature-copy">
      <h2>สร้างเสียงบรรยายให้วิดีโอแรกของคุณ</h2><p>อัปโหลดวิดีโอ ตรวจทานคำบรรยายทีละช่วง แล้วฟังพร้อมภาพก่อนส่งออก</p>
    </div><div className="first-image"><img src="/demo/classroom.jpg" alt=""/></div></section>}
    {others.length>0&&<section className="project-list"><h2>โครงการอื่น ๆ</h2><ul>{others.map(project=><li key={project.id}>
      <article className="project-library-card">
        <ProjectCover project={project}/>
        <Link href={href(project)} className="project-card-copy"><div className="project-card-heading"><strong>{project.title}</strong><Icon name="arrow" size={18}/></div>
          <span className="muted">แก้ไขล่าสุด {changed(project)}</span><div className="list-state"><Progress project={project}/></div>
        </Link>
      </article>
    </li>)}</ul></section>}
    {!recent.some(p=>p.mode==='sample')&&<div className="sample-entry"><span>อยากลองก่อนอัปโหลดวิดีโอของคุณ?</span><button className="text-link" onClick={demo} disabled={busy}>เปิดโครงการตัวอย่าง <Icon name="arrow"/></button></div>}
  </div></Shell>;
}
