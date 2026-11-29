'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {acceptedVideo,fileError,takeUpload} from '../lib/upload.js';
import {Icon,Notice,Shell} from './Ui.jsx';

export default function Upload({mode,visionProvider}) {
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
    if(ai&&data.get('draft')==='on')query.set('draft','1');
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
  function watchDrag(event) {
    event.preventDefault();
    if(!request.current)setDrag(true);
  }
  function sprocket(){return <span className="new-sprocket" aria-hidden="true">{Array.from({length:6},(_,index)=><i key={index}/>)}</span>;}
  return <Shell><div className="new-bench">
    <section className="new-bench-main" aria-labelledby="new-title">
      <div className="story-container new-bench-grid">
        <div className={'new-gate'+(drag?' is-drag':'')}
          onDragOver={watchDrag}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false);}}
          onDrop={e=>{e.preventDefault();setDrag(false);choose(e.dataTransfer.files[0]);}}>
          {file&&source
            ?<figure className="new-preview"><video id="upload-preview" src={source} controls playsInline preload="metadata" aria-label="ตัวอย่างวิดีโอที่เลือก"/><figcaption><span>{file.name}</span><button className="text-link" type="button" disabled={busy} onClick={browse}>เปลี่ยนไฟล์</button></figcaption></figure>
            :<button type="button" className="new-aperture" onClick={browse}>
              {sprocket()}
              <span className="new-aperture-copy"><Icon name="upload" size={22}/><strong>วางวิดีโอที่นี่</strong><span>หรือคลิกเพื่อเลือกไฟล์</span><span className="new-formats">MP4, MOV, WebM</span></span>
              {sprocket()}
            </button>}
        </div>
        <div className="new-desk">
          <h1 id="new-title">สร้างโครงการใหม่</h1>
          <p>{file?'ตั้งชื่อโครงการ แล้วยืนยันสิทธิ์ก่อนเริ่มตรวจทาน':'เริ่มจากวิดีโอที่คุณมีสิทธิ์นำมาใช้'}</p>
          <form id="upload-form" onSubmit={submit}>
            <input ref={input} hidden type="file" accept={acceptedVideo} aria-label="เลือกไฟล์วิดีโอ" onChange={e=>choose(e.target.files[0])}/>
            {!file&&<>
              <ol className="new-steps">
                <li><span>1</span>เลือกไฟล์วิดีโอ</li>
                <li><span>2</span>ตั้งชื่อและยืนยันสิทธิ์</li>
                <li><span>3</span>ตรวจทานคำบรรยายทีละช่วง</li>
              </ol>
              <div className="projects-actions"><button className="button primary" type="button" onClick={browse}><Icon name="upload"/> เลือกวิดีโอ</button></div>
            </>}
            {file&&<section id="selected-file" className="new-fields">
              <label>ชื่อโครงการ<input name="title" maxLength={120} required value={title} onChange={e=>setTitle(e.target.value)}/></label>
              <label className="check"><input name="rights" type="checkbox" required/><span>ฉันเป็นเจ้าของวิดีโอหรือได้รับอนุญาตให้นำมาใช้</span></label>
              {ai&&<label className="check"><input name="draft" type="checkbox" disabled={busy}/><span>ให้ AI ร่างคำบรรยายจากเฟรมตัวอย่าง{visionProvider==='openai'?' โดยส่งเฟรมไปยัง OpenAI':' บนเซิร์ฟเวอร์นี้'}</span></label>}
              <details className="upload-advanced"><summary>การตั้งค่าเพิ่มเติม</summary><label>รายละเอียดโครงการ<textarea name="description" maxLength={1000} rows={3}/></label></details>
              {progress!==null&&<progress max="100" value={progress} aria-label="ความคืบหน้าการอัปโหลด"/>}
              <div className="projects-actions"><button type="submit" className="button primary" disabled={busy}>อัปโหลดวิดีโอ <Icon name="arrow"/></button></div>
            </section>}
            <Notice {...status}/>
          </form>
        </div>
      </div>
    </section>
    <footer className="projects-foot"><div className="story-container"><span>AD Copilot</span><span className="hero-sprocket" aria-hidden="true">{Array.from({length:7},(_,index)=><i key={index}/>)}</span><span>เสียงบรรยายภาพภาษาไทย · ตรวจทานก่อนสร้างเสียง</span></div></footer>
  </div></Shell>;
}
