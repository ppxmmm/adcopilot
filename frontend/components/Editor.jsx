'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {CHICKEN_DEMO_ID,descriptionAt,published} from '../../shared/domain.js';
import {api} from '../lib/api.js';
import {Icon,Notice,PageTitle,Shell,Stages} from './Ui.jsx';
import VideoPlayer from './VideoPlayer.jsx';
import Timeline from './Timeline.jsx';
import NarrationPanel from './NarrationPanel.jsx';
import PreviewDialog from './PreviewDialog.jsx';
import {Segment,SegmentDialog} from './SegmentEditor.jsx';

export default function Editor({initial}) {
  const router=useRouter();
  const [project,setProject]=useState(initial);
  const [rail,setRail]=useState(!initial.segments.length&&initial.diagnostics?.candidates?.length?'suggestions':'descriptions');
  const [focusedRange,setFocusedRange]=useState(null);
  const [playbackRange,setPlaybackRange]=useState(null);
  const [selected,setSelected]=useState((initial.segments.find(s=>s.status!=='approved')||initial.segments[0])?.id);
  const [drafts,setDrafts]=useState({});
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [status,setStatus]=useState({message:''});
  const [dialog,setDialog]=useState(null);
  const [previewTime,setPreviewTime]=useState(null);
  const [dialogError,setDialogError]=useState('');
  const [drafting,setDrafting]=useState(initial.job?.status==='processing');
  const [draftProgress,setDraftProgress]=useState(initial.job?.progress||0);
  const [draftError,setDraftError]=useState(initial.job?.status==='failed'?initial.job.errorMessage:'');
  const video=useRef(null),timeline=useRef(null),cursor=useRef(0),preview=useRef(null);
  const path='/projects/'+project.id;
  const endpoint='/api'+path;
  const chicken=project.mode==='chicken';
  const pending=project.segments.filter(s=>s.status!=='approved');
  const approved=published(project.segments).length;
  useEffect(()=>{
    setPlaybackRange(descriptionAt(project.segments,cursor.current)?.id??null);
  },[project.segments]);
  const suggestions=(project.diagnostics?.candidates||[]).filter(([start,end])=>!project.segments.some(s=>start<s.endTime&&end>s.startTime));
  const unsaved=Object.keys(drafts).length>0;
  useEffect(()=>{
    if(!unsaved)return;
    function protect(e){e.preventDefault();e.returnValue='';}
    window.addEventListener('beforeunload',protect);
    return ()=>window.removeEventListener('beforeunload',protect);
  },[unsaved]);
  useEffect(()=>()=>preview.current?.pause(),[]);

  useEffect(()=>{
    if(!drafting)return;
    const controller=new AbortController();
    let timer;
    async function poll() {
      try {
        const updated=await api(path,'GET',undefined,controller.signal);
        if(controller.signal.aborted)return;
        setDraftProgress(updated.job?.progress||0);
        setDraftError('');
        if(updated.job?.status==='processing'){
          timer=setTimeout(poll,1400);
          return;
        }
        setProject(updated);
        setDrafting(false);
        if(updated.job?.status==='failed'){
          setDraftError(updated.job.errorMessage||'สร้างฉบับร่างไม่สำเร็จ');
          return;
        }
        const aiDrafts=updated.segments.filter(s=>s.source==='ai'&&s.status==='draft');
        if(aiDrafts.length){
          setSelected(current=>current??aiDrafts[0].id);
          setRail('descriptions');
          setStatus({message:'ฉบับร่าง AI พร้อมตรวจทาน '+aiDrafts.length+' ช่วง'});
        } else setStatus({message:'ไม่พบช่วงเพิ่มเติมที่เหมาะกับการร่างคำบรรยาย'});
      } catch(err) {
        if(!controller.signal.aborted){
          setDraftError(err.message);
          timer=setTimeout(poll,2500);
        }
      }
    }
    timer=setTimeout(poll,1000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[drafting,path]);
  async function generateDrafts() {
    if(drafting||!project.canDraft)return;
    if(!chicken&&!window.confirm('ส่งเฉพาะเฟรมตัวอย่างของวิดีโอนี้ไปยัง OpenAI เพื่อร่างคำบรรยายภาษาไทยหรือไม่?'))return;
    setDraftError('');
    setDraftProgress(0);
    setDrafting(true);
    try{
      const result=await api(path+'/draft-ai','POST',chicken?undefined:{consent:true});
      if(chicken){
        setProject(result);
        setSelected(result.segments.find(segment=>segment.source==='demo-ai')?.id);
        setRail('descriptions');
        setDrafting(false);
        setStatus({message:'ร่างตัวอย่างพร้อมตรวจทาน '+result.segments.filter(segment=>segment.source==='demo-ai').length+' ช่วง'});
        return;
      }
      setDraftProgress(result.job?.progress||0);
    }catch(err){setDraftError(err.message);setDrafting(false);}
  }

  function openPreview() {
    video.current?.pause();
    preview.current?.pause();
    setPreviewTime(cursor.current);
  }
  function guard(e){if(unsaved&&!window.confirm('มีข้อความที่ยังไม่ได้บันทึก ออกจากหน้านี้หรือไม่'))e.preventDefault();}
  function select(id) {
    const segment=project.segments.find(s=>s.id===id);
    if(!segment)return;
    preview.current?.pause();
    setSelected(id);
    setRail('descriptions');
    video.current.seek(segment.startTime);
  }
  function updateDraft(segment,value) {
    setDrafts(values=>{
      const result={...values};
      if(value.trim()===segment.descriptionText)delete result[segment.id];
      else result[segment.id]=value;
      return result;
    });
  }
  function clearDraft(id) {
    setDrafts(values=>{const next={...values};delete next[id];return next;});
  }
  async function run(task,message) {
    if(running.current)return;
    running.current=true;setBusy(true);setDialogError('');preview.current?.pause();
    try {await task();setStatus({message});}
    catch(err){if(dialog)setDialogError(err.message);else setStatus({message:err.message,error:true});}
    finally {running.current=false;setBusy(false);}
  }
  function save(segment,approve) {
    const segmentPath=path+'/segments/'+segment.id;
    return run(async()=>{
      let current=segment;
      if(drafts[segment.id]!==undefined){
        const updated=await api(segmentPath,'PATCH',{...segment,descriptionText:drafts[segment.id]});
        setProject(updated);clearDraft(segment.id);
        current=updated.segments.find(s=>s.id===segment.id);
      }
      if(approve)setProject(await api(segmentPath+'/approve','POST',{revision:current.revision}));
    },approve?'อนุมัติคำบรรยายแล้ว':'บันทึกคำบรรยายแล้ว');
  }
  function openTiming(segment,range) {
    const start=Math.min(Math.floor(cursor.current*10)/10,Math.max(0,project.duration-1));
    setDialogError('');
    setDialog({segment,range:range||[start,Math.min(project.duration,start+4)]});
  }
  function saveDialog(data) {
    const segment=dialog.segment;
    return run(async()=>{
      const updated=await api(path+'/segments'+(segment?'/'+segment.id:''),segment?'PATCH':'POST',data);
      setProject(updated);
      if(segment)clearDraft(segment.id);
      else {
        const added=updated.segments.find(s=>!project.segments.some(old=>old.id===s.id));
        if(added){selectAdded(added);}
      }
      setDialog(null);
    },'บันทึกคำบรรยายแล้ว');
  }
  function selectAdded(added) {
    setSelected(added.id);
    setRail('descriptions');
    video.current.seek(added.startTime);
  }
  function nextPending() {
    const current=project.segments.find(s=>s.id===selected);
    const next=pending.find(s=>s.startTime>(current?.startTime??-1))||pending[0];
    if(next)select(next.id);
  }
  function jumpToSuggestion(range) {
    preview.current?.pause();
    video.current.pause();
    video.current.seek(range[0]);
    setFocusedRange(range);
  }
  function addSuggestion(range) {
    jumpToSuggestion(range);
    openTiming(null,range);
  }
  function deleteSegment() {
    if(!window.confirm('ลบคำบรรยายช่วงนี้หรือไม่'))return;
    const id=dialog.segment.id;
    void run(async()=>{
      const next=await api(path+'/segments/'+id,'DELETE');
      setProject(next);clearDraft(id);
      if(selected===id)setSelected(next.segments[0]?.id);
      setDialog(null);
    },'ลบคำบรรยายแล้ว');
  }
  function playClip(segment) {
    video.current.pause();
    if(preview.current&&!preview.current.paused){
      const same=preview.current.datasetId===segment.id;
      preview.current.pause();
      if(same)return;
    }
    const audio=new Audio(endpoint+'/audio/'+segment.id+'?v='+encodeURIComponent(segment.audioPath));
    audio.datasetId=segment.id;
    preview.current=audio;
    audio.play().catch(()=>setStatus({message:'เล่นเสียงตัวอย่างไม่ได้',error:true}));
  }
  async function deleteProject() {
    if(!window.confirm('ลบโครงการ วิดีโอ และคำบรรยายทั้งหมดหรือไม่'))return;
    await run(async()=>{await api(path,'DELETE');router.replace('/projects');},'ลบโครงการแล้ว');
  }
  return <Shell guard={guard}>
    <div className="container page studio editing-studio">
      <nav className="project-back" aria-label="ตำแหน่งในโครงการ"><Link href="/projects" onNavigate={guard}><Icon name="back" size={15}/> กลับไปที่โครงการ</Link></nav>
      <PageTitle title={project.title} description={project.mode==='sample'?'โครงการตัวอย่าง':project.description}>
        <span className="save-state" role="status">{busy?'กำลังบันทึก…':unsaved?'ยังไม่ได้บันทึก':'บันทึกแล้ว'}</span>
        <button type="button" className="button secondary" aria-haspopup="dialog" onClick={openPreview}>ดูตัวอย่างและส่งออก <Icon name="arrow"/></button>
      </PageTitle>
      <Stages id={project.id} active="review" guard={guard} onPreview={openPreview}/>
      <div className="studio-grid">
        <section className="video-column" aria-label="วิดีโอและไทม์ไลน์">
          <div className="preview-label"><Icon name="film" size={17}/> ตัวอย่างวิดีโอ</div>
          <div className="video-panel"><VideoPlayer ref={video} project={project} endpoint={endpoint} onTime={time=>{
            cursor.current=time;
            timeline.current?.sync(time);
            setPlaybackRange(descriptionAt(project.segments,time)?.id??null);
          }}/></div>
          <Timeline key={project.id} ref={timeline} project={project} selected={selected} onSelect={select}
            suggestions={rail==='suggestions'?suggestions:[]} focusedRange={rail==='suggestions'?focusedRange:null} playbackRange={playbackRange}
            onSeek={time=>video.current.seek(time)} getTime={()=>cursor.current}/>
          <button type="button" className="text-link mobile-jump" onClick={()=>document.getElementById('review-title').focus()}>ไปที่คำบรรยาย <Icon name="arrow"/></button>
        </section>
        <NarrationPanel view={rail} onView={setRail} segments={project.segments} suggestions={suggestions} approved={approved} busy={busy}
          onAdd={()=>openTiming(null)} onSuggestion={addSuggestion} onJump={jumpToSuggestion} focusedRange={focusedRange}
          onNext={nextPending} notice={<Notice {...status}/>}
          aiControl={project.mode!=='sample'&&<div className="draft-ai-controls">
            {drafting?<><span role="status">กำลังร่างคำบรรยายด้วย AI</span><progress value={draftProgress} max={100} aria-label="ความคืบหน้าการร่างด้วย AI"/></>:
              project.canDraft?<button type="button" className="button secondary small" onClick={generateDrafts} disabled={busy}><Icon name="sparkle" size={15}/> {chicken?'สร้างร่างด้วย AI · เดโม':'ร่างคำบรรยายด้วย AI'}</button>:
              !chicken&&<p>AI ยังไม่ได้เชื่อมต่อ คุณเริ่มเขียนจากช่วงแนะนำได้</p>}
            {chicken&&<p>{project.canDraft?'เดโมใช้ชุดร่างที่เตรียมจากภาพในคลิป':'เลือกช่วงเพื่อเทียบร่างกับภาพ แล้วอนุมัติช่วงที่ต้องการนำไปสร้างเสียง'}{!project.canDraft&&project.tts==='sample'&&' เสียงที่เตรียมไว้ใช้กับข้อความเดิมและปรับเวลาได้'}</p>}
            {draftError&&<Notice message={draftError} error/>}
            {draftError&&chicken&&!project.demoLocal&&<Link className="text-link" href={'/review/'+CHICKEN_DEMO_ID} onNavigate={guard}>เปิดเดโมใหม่</Link>}
          </div>}>
          {project.segments.map(segment=><Segment key={segment.id} segment={segment} active={segment.id===selected}
            atPlayhead={segment.id===playbackRange} draft={drafts[segment.id]} busy={busy}
            onSelect={()=>select(segment.id)} onChange={value=>updateDraft(segment,value)} onSave={approve=>save(segment,approve)} onTiming={()=>openTiming(segment)}
            onDraft={()=>run(async()=>setProject(await api(path+'/segments/'+segment.id+'/draft','POST',{revision:segment.revision})),'คืนเป็นฉบับร่างแล้ว')} onPreview={()=>playClip(segment)}/>)}
        </NarrationPanel>
      </div>
      <div className="studio-foot"><details><summary>จัดการโครงการ</summary><button className="text-link danger" type="button" disabled={busy} onClick={deleteProject}>ลบโครงการ</button></details></div>
    </div>
    {previewTime!==null&&<PreviewDialog project={project} time={previewTime} onClose={review=>{
      setPreviewTime(null);
      if(review){
        if(project.segments.length)nextPending();
        else openTiming(null);
      }
    }} onProjectChange={setProject} guard={guard}/>}
    {dialog&&<SegmentDialog duration={project.duration} segment={dialog.segment} range={dialog.range} draft={drafts[dialog.segment?.id]} busy={busy} error={dialogError} onClose={()=>setDialog(null)} onSubmit={saveDialog} onDelete={deleteSegment}/>}
  </Shell>;
}
