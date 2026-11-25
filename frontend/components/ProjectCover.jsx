'use client';

import {useRef,useState} from 'react';
import {clock} from '../../shared/domain.js';
import {Icon} from './Ui.jsx';

const allowed=['image/jpeg','image/png','image/webp'];

export default function ProjectCover({project}) {
  const input=useRef(null);
  const [cover,setCover]=useState({hasCover:project.hasCover,coverVersion:project.coverVersion});
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const endpoint='/api/projects/'+project.id+'/cover';
  async function update(method,file) {
    setStatus('');
    if(file&&(!allowed.includes(file.type)||!file.size||file.size>10*1024*1024)){
      setStatus('เลือกภาพ JPG, PNG หรือ WebP ไม่เกิน 10 MB');
      return;
    }
    setBusy(true);
    try {
      const response=await fetch(endpoint,{method,...(file?{headers:{'Content-Type':file.type},body:file}:{})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'บันทึกภาพปกไม่ได้');
      setCover(result);
      setStatus(method==='POST'?'บันทึกภาพปกแล้ว':'คืนภาพปกเดิมแล้ว');
    } catch(error){setStatus(error.message);}
    finally{setBusy(false);}
  }
  return <div className="project-cover">
    <div className="project-poster">
      {cover.hasCover||project.status==='ready'?
        <img src={endpoint+'?v='+(cover.coverVersion||'video')} alt=""/>:<Icon name="film" size={28}/>}
      {project.status==='ready'&&project.duration>0&&<span className="project-runtime mono">{clock(project.duration)}</span>}
    </div>
    <input ref={input} type="file" accept={allowed.join(',')} hidden aria-label={'เลือกภาพปกสำหรับ '+project.title} onChange={e=>{
      const file=e.target.files[0];
      e.target.value='';
      if(file)void update('POST',file);
    }}/>
    <div className="project-cover-actions">
      <button type="button" className="button secondary small" disabled={busy} onClick={()=>input.current.click()}>
        <Icon name="upload" size={15}/>{busy?'กำลังบันทึก…':cover.hasCover?'เปลี่ยนภาพปก':'เพิ่มภาพปก'}
      </button>
      {cover.hasCover&&<button type="button" className="button secondary small" disabled={busy} onClick={()=>update('DELETE')}>ใช้ภาพเดิม</button>}
      <span className="project-cover-status" role="status">{status}</span>
    </div>
  </div>;
}
