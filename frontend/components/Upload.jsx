'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {acceptedVideo,fileError,takeUpload} from '../lib/upload.js';
import {Icon,Notice,PageTitle,Shell,Stages} from './Ui.jsx';

export default function Upload({mode}) {
  const router=useRouter();
  const input=useRef(null);
  const request=useRef(null);
  const [file,setFile]=useState(null);
  const [source,setSource]=useState('');
  const [title,setTitle]=useState('');
  const [drag,setDrag]=useState(false);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(null);
  const [status,setStatus]=useState({message:'',error:false});
  const ai=mode==='ai';
  function choose(candidate) {
    if(!candidate||request.current)return;
    const error=fileError(candidate);
    if(error){setStatus({message:error,error:true});return;}
    setFile(candidate);
    setTitle(current=>current||candidate.name.replace(/\.[^.]+$/,'').slice(0,120)||'วิดีโอใหม่');
    setProgress(null);
    setStatus({message:'',error:false});
  }
  useEffect(()=>{
    choose(takeUpload());
    return ()=>{request.current?.abort();request.current=null;};
  },[]);
  useEffect(()=>{
    if(!file)return;
    const url=URL.createObjectURL(file);
    setSource(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);

  function submit(e) {
    e.preventDefault();
    if(!file||request.current)return;
    const data=new FormData(e.currentTarget);
    const query=new URLSearchParams({title,description:data.get('description')||'',rights:data.get('rights')==='on'?'1':'0',name:file.name});
    const xhr=new XMLHttpRequest();
    request.current=xhr;setBusy(true);setProgress(0);setStatus({message:'กำลังอัปโหลดวิดีโอ'});
    xhr.open('POST','/api/upload?'+query);
    xhr.upload.onprogress=event=>{
      if(!event.lengthComputable)return;
      setProgress(event.loaded/event.total*100);
      if(event.loaded===event.total)setStatus({message:'กำลังตรวจสอบไฟล์วิดีโอ'});
    };
    function failure(message) {
      request.current=null;setBusy(false);setStatus({message,error:true});
    }
    xhr.onerror=()=>failure('อัปโหลดไม่สำเร็จ กรุณาลองใหม่');
    xhr.onload=()=>{
      try {
        const result=JSON.parse(xhr.responseText);
        if(xhr.status===201){request.current=null;router.replace('/processing/'+result.id);}
        else failure(result.error||'อัปโหลดไม่สำเร็จ');
      } catch {failure('อัปโหลดไม่สำเร็จ กรุณาลองใหม่');}
    };
    xhr.send(file);
  }
  function browse() {input.current.value='';input.current.click();}
  return <Shell><div className="container page upload-page">
    <Stages active="upload"/>
    <PageTitle title="อัปโหลดวิดีโอ" description="เลือกไฟล์ที่คุณต้องการเพิ่มเสียงบรรยายภาพ"/>
    <form id="upload-form" onSubmit={submit}>
      <input ref={input} hidden type="file" accept={acceptedVideo} aria-label="เลือกไฟล์วิดีโอ" onChange={e=>choose(e.target.files[0])}/>
      {!file&&<div className={'drop'+(drag?' drag':'')} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false);}} onDrop={e=>{e.preventDefault();setDrag(false);choose(e.dataTransfer.files[0]);}}>
        <span className="drop-icon"><Icon name="upload" size={26}/></span><strong>ลากวิดีโอมาวางที่นี่</strong>
        <button className="button primary" type="button" onClick={browse}>เลือกวิดีโอ</button><span>MP4, MOV หรือ WebM · สูงสุด 200 MB · 10 นาที</span>
      </div>}
      {file&&<section id="selected-file">
        {source&&<video id="upload-preview" src={source} controls playsInline preload="metadata" aria-label="ตัวอย่างวิดีโอที่เลือก"/>}
        <div className="file-summary"><strong>{file.name}</strong><button className="text-link" type="button" disabled={busy} onClick={browse}>เปลี่ยนไฟล์</button></div>
        <label className="upload-title">ชื่อโครงการ<input name="title" maxLength={120} required value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label className="check"><input name="rights" type="checkbox" required/><span>ฉันเป็นเจ้าของวิดีโอหรือได้รับอนุญาตให้นำมาใช้{ai?' และยินยอมให้ส่งภาพตัวอย่างไปวิเคราะห์':''}</span></label>
        <details className="upload-advanced"><summary>การตั้งค่าเพิ่มเติม</summary><label>รายละเอียดโครงการ<textarea name="description" maxLength={1000} rows={3}/></label></details>
        {!ai&&<p className="muted demo-upload-note">โหมดสาธิต · ระบบจะบันทึกวิดีโอจริงไว้ให้คุณเพิ่มคำบรรยายเอง</p>}
        {progress!==null&&<progress max="100" value={progress} aria-label="ความคืบหน้าการอัปโหลด"/>}
        <button type="submit" className="button primary" disabled={busy}>{ai?'เริ่มวิเคราะห์วิดีโอ':'อัปโหลดและเริ่มตรวจทาน'} <Icon name="arrow"/></button>
      </section>}
      <Notice {...status}/>
    </form>
  </div></Shell>;
}
