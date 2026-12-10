'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {audible,clock,descriptionAt,published} from '../../shared/domain.js';
import {api} from '../lib/api.js';
import {downloadChickenDemo} from '../lib/chicken-demo.js';
import {Icon,Notice,PageTitle,Shell,Stages} from './Ui.jsx';
import VideoPlayer from './VideoPlayer.jsx';

const formats=[['mp4','วิดีโอพร้อมเสียงบรรยาย (.mp4)',true],['wav','แทร็กเสียงบรรยาย (.wav)',true],['txt','บทคำบรรยาย (.txt)',false],['json','ข้อมูลช่วงเวลา (.json)',false]];

export function Playback({initial,token}) {
  const [project,setProject]=useState(initial);
  const path=token?'/share/'+token:'/projects/'+initial.id;
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setInterval(async()=>{
      try{setProject(await api(path,'GET',undefined,controller.signal));}
      catch{if(!controller.signal.aborted)setProject(current=>({...current,segments:[]}));}
    },3000);
    return ()=>{clearInterval(timer);controller.abort();};
  },[path]);
  return <Shell><div className="container page playback">
    {!token&&<Link href={'/review/'+initial.id} className="text-link"><Icon name="back"/> กลับไปตรวจทาน</Link>}
    <PageTitle title={project.title} description={project.description}/>
    <div className="video-panel"><VideoPlayer project={project} endpoint={'/api'+path} viewer/></div>
    <p className="player-help">เปิด AD เพื่อฟังคำบรรยายภาพ ปรับระดับเสียงต้นฉบับและเสียงบรรยายแยกกันได้</p>
    {!audible(project.segments).length&&<p className="callout">วิดีโอนี้ยังไม่มีเสียงบรรยายที่พร้อมเล่น</p>}
  </div></Shell>;
}

export default function Delivery({initial,previewTime,onClose,onReview,onProjectChange,guard}) {
  const [project,setProject]=useState(initial);
  const [status,setStatus]=useState({message:''});
  const [busy,setBusy]=useState(false);
  const [voice,setVoice]=useState(initial.voices[0]||'coral');
  const [shareBusy,setShareBusy]=useState(false);
  const [format,setFormat]=useState('mp4');
  const [currentId,setCurrentId]=useState(()=>descriptionAt(initial.segments,previewTime??0)?.id);
  const shareInput=useRef(null);
  const current=project.segments.find(segment=>segment.id===currentId);
  const approved=published(project.segments);
  const playable=audible(project.segments);
  const hasPause=playable.some(segment=>segment.deliveryMode==='pause');
  const canExportAudio=playable.length>0&&!hasPause;
  const exportFormat=!canExportAudio&&['mp4','wav'].includes(format)?'txt':format;
  const missing=approved.filter(s=>!playable.some(other=>other.id===s.id));
  const sample=project.tts==='sample';
  const generatable=project.mode==='chicken'?missing.filter(s=>s.canGenerateAudio):sample&&project.mode!=='sample'?[]:missing;
  const canGenerate=generatable.length>0;
  const path='/projects/'+project.id;
  const url='/api'+path;
  function updateProject(next) {
    setProject(next);
    onProjectChange?.(next);
  }
  async function generate() {
    setBusy(true);
    const errors=[];
    try{
      for(const [index,segment] of generatable.entries()){
        setStatus({message:'กำลังสร้างเสียง '+(index+1)+' / '+generatable.length+'…'});
        try{updateProject(await api(path+'/segments/'+segment.id+'/tts','POST',{revision:segment.revision,voice}));}
        catch(err){errors.push(clock(segment.startTime,true)+' '+err.message);}
      }
      setStatus(errors.length?{message:errors.join(' · '),error:true}:{message:'สร้างเสียงเรียบร้อย เปิด AD เพื่อฟังได้เลย'});
    }finally{setBusy(false);}
  }
  async function download(e) {
    e.preventDefault();setBusy(true);setStatus({message:'กำลังเตรียมไฟล์…'});
    try{
      const response=await (project.demoLocal?downloadChickenDemo(project,exportFormat):fetch(url+'/export/'+exportFormat));
      if(!response.ok){
        const failure=await response.json().catch(()=>null);
        throw new Error(failure?.error||'ส่งออกไม่สำเร็จ กรุณาลองอีกครั้ง');
      }
      const objectUrl=URL.createObjectURL(await response.blob());
      const a=document.createElement('a');a.href=objectUrl;a.download='ad-copilot.'+exportFormat;a.click();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),10000);
      setStatus({message:'ไฟล์พร้อมดาวน์โหลดแล้ว'});
    }catch(err){setStatus({message:err.message,error:true});}
    finally{setBusy(false);}
  }
  async function toggleShare() {
    if(!project.share&&!window.confirm('เปิดลิงก์ให้ผู้ที่มีลิงก์ดูวิดีโอนี้ได้หรือไม่'))return;
    setShareBusy(true);
    try{updateProject(await api(path+'/share',project.share?'DELETE':'POST'));setStatus({message:project.share?'ปิดลิงก์แล้ว':'เปิดลิงก์แล้ว'});}
    catch(err){setStatus({message:err.message,error:true});}
    finally{setShareBusy(false);}
  }
  async function copyShare() {
    const input=shareInput.current;
    try{
      await navigator.clipboard.writeText(input.value);
      setStatus({message:'คัดลอกลิงก์แล้ว'});
    }catch{
      input.focus();
      input.select();
      setStatus({message:'เลือกลิงก์แล้ว กดคัดลอกเพื่อแชร์'});
    }
  }
  const content=<div className={onClose?'deliver-page deliver-overlay-content':'container page studio deliver-page'}>
    {!onClose&&<><PageTitle title={project.title} description={project.mode==='sample'?'โครงการตัวอย่าง':''}/>
    <Stages id={project.id} active="export"/></>}
    <div className="studio-grid">
      <section className="video-column" aria-labelledby="preview-heading"><h2 id="preview-heading">ฟังเสียงบรรยายพร้อมวิดีโอ</h2>
        <div className="video-panel"><VideoPlayer project={project} endpoint={url} viewer startTime={previewTime}
          onTime={time=>setCurrentId(descriptionAt(project.segments,time)?.id)}/></div>
        {project.segments.length>0&&<div className="delivery-current">
          <strong>ช่วงคำบรรยายปัจจุบัน</strong>
          {current?<><span className="mono">{clock(current.startTime,true)} – {clock(current.endTime,true)}</span>
            <p>{current.descriptionText}</p></>:<p>ช่วงนี้ไม่มีคำบรรยายภาพ</p>}
        </div>}
        {playable.length>0&&<p className="player-help">เปิด AD เพื่อฟังเสียงบรรยายภาพ</p>}
      </section>
      <section className="deliver-rail" aria-labelledby="deliver-heading"><h2 id="deliver-heading">เตรียมผลงาน</h2>
        <Notice {...status}/>
        {approved.length>0?<div className="delivery-count"><p><strong>{playable.length} / {approved.length}</strong> ช่วงมีเสียงพร้อมฟัง</p>
          <progress value={playable.length} max={approved.length} aria-label="ช่วงที่มีเสียงพร้อมฟัง"/></div>:
          <div className="delivery-next"><h3>{project.segments.length?'รออนุมัติคำบรรยาย':'ยังไม่มีคำบรรยายภาพ'}</h3>
          <p>{project.segments.length?'อนุมัติอย่างน้อยหนึ่งช่วงเพื่อสร้างเสียง':'เพิ่มคำบรรยายช่วงแรก จากนั้นอนุมัติและสร้างเสียงเพื่อเปิด AD'}</p>
          {onReview?<button type="button" className="button primary" onClick={onReview}>
            <Icon name={project.segments.length?'arrow':'plus'} size={16}/> {project.segments.length?'ไปยังช่วงรอตรวจ':'เพิ่มคำบรรยายช่วงแรก'}
          </button>:<Link className="button primary" href={'/review/'+project.id}>กลับไปตรวจทาน</Link>}</div>}
        {canGenerate&&<section className="deliver-section">
          <h3>สร้างเสียงบรรยาย</h3><p>สร้างเสียงได้อีก {generatable.length} ช่วง</p>
          {project.tts==='cloud'&&project.mode!=='chicken'&&<details><summary>เลือกเสียง</summary><label>เสียงภาษาไทย<select value={voice} onChange={e=>setVoice(e.target.value)}>{project.voices.map(value=><option key={value}>{value}</option>)}</select></label></details>}
          {sample&&<p>เสียงตัวอย่างใช้ได้กับข้อความเดิมของโครงการ</p>}
          <button className="button primary" type="button" onClick={generate} disabled={busy||shareBusy}><Icon name="sound"/> สร้างเสียงบรรยาย</button>
        </section>}
        {missing.length>generatable.length&&<p className="callout">{project.mode==='chicken'?'เสียงเดโมใช้กับข้อความตัวอย่างเดิมได้ การสร้างเสียงจากข้อความที่แก้ต้องเชื่อมผู้ให้บริการเสียง':'ต้องตั้งค่าผู้ให้บริการเสียงเพื่อสร้างเสียงสำหรับโครงการนี้'}</p>}
        {approved.length>0&&<details className="deliver-section" open={!canGenerate}><summary>ดาวน์โหลดผลงาน</summary>
          {hasPause&&<p>{project.demoLocal?'เปลี่ยนช่วงหยุดภาพเป็นแทรกเสียงก่อนดาวน์โหลดวิดีโอหรือเสียง':'ใช้ลิงก์สำหรับผู้ชมเพื่อเล่นช่วงหยุดภาพพร้อมเสียงบรรยาย'}</p>}
          <form onSubmit={download}><label>ประเภทไฟล์<select value={exportFormat} onChange={e=>setFormat(e.target.value)}>
            {formats.map(([ext,title,needsAudio])=><option key={ext} value={ext} disabled={needsAudio&&!canExportAudio}>{title}</option>)}</select></label>
            <button className={'button '+(canGenerate?'secondary':'primary')} type="submit" disabled={busy}><Icon name="download"/> ดาวน์โหลด</button>
          </form>
        </details>}
        {!project.demoLocal&&<details className="share-panel"><summary>ลิงก์สำหรับผู้ชม</summary><p>ผู้ที่มีลิงก์ดูวิดีโอและฟังคำบรรยายที่อนุมัติแล้วได้</p>
          {project.share&&<input ref={shareInput} readOnly value={typeof window!=='undefined'?location.origin+'/watch/'+project.share:'/watch/'+project.share}
            aria-label="ลิงก์หน้าผู้ชม" onFocus={e=>e.target.select()}/>}
          <div className="share-actions">
            {project.share&&<><button type="button" className="button secondary small" onClick={copyShare}>คัดลอกลิงก์</button>
              <Link className="text-link" href={'/watch/'+project.share} onNavigate={guard}>เปิดหน้าผู้ชม <Icon name="arrow" size={15}/></Link></>}
            <button className={project.share?'text-link':'button secondary small'} type="button" onClick={toggleShare} disabled={shareBusy||busy}>{project.share?'ปิดลิงก์ผู้ชม':'เปิดลิงก์ผู้ชม'}</button>
          </div>
        </details>}
      </section>
    </div>
  </div>;
  return onClose?content:<Shell upload>{content}</Shell>;
}
