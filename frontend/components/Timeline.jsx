'use client';
import {forwardRef,useImperativeHandle,useRef,useState} from 'react';
import {clock} from '../../shared/domain.js';
import {api} from '../lib/api.js';

const Timeline=forwardRef(function Timeline({project,selected,onSelect,onSeek,getTime,suggestions=[],focusedRange,playbackRange},ref) {
  const track=useRef(null);
  const slider=useRef(null);
  const lastTime=useRef('');
  const [markers,setMarkers]=useState(project.markers||[]);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  async function saveMarker(time,method) {
    setSaving(true);
    setMessage('');
    try {
      const result=await api('/projects/'+project.id+'/markers',method,{time});
      setMarkers(result.markers);
      setMessage(method==='POST'?'บันทึกหมุดที่ '+clock(time,true):'ลบหมุดแล้ว');
    }catch(error){setMessage(error.message);}
    finally{setSaving(false);}
  }
  useImperativeHandle(ref,()=>({
    sync(time) {
      track.current?.style.setProperty('--cursor',(time/project.duration*100)+'%');
      if(!slider.current)return;
      slider.current.value=String(time);
      const label=clock(time);
      if(lastTime.current!==label){
        lastTime.current=label;
        slider.current.setAttribute('aria-valuetext',label);
      }
    }
  }),[project.duration]);
  function seekFromPointer(event) {
    const {left,width}=track.current.getBoundingClientRect();
    const fraction=Math.max(0,Math.min(1,(event.clientX-left)/width));
    onSeek(fraction*project.duration);
  }
  function startPlayheadDrag(event) {
    if(event.button!==0)return;
    event.preventDefault();
    slider.current.focus({preventScroll:true});
    event.currentTarget.setPointerCapture(event.pointerId);
    seekFromPointer(event);
  }
  function keyboardSeek(event) {
    const direction={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[event.key];
    if(!direction)return;
    event.preventDefault();
    const time=Number(event.currentTarget.value)+direction*(event.shiftKey?10:1);
    onSeek(Math.max(0,Math.min(project.duration,time)));
  }
  const {levels=[],cuts=[]}=project.diagnostics||{};
  const shown=cuts.filter((_,i)=>i%Math.max(1,Math.ceil(cuts.length/24))===0).slice(0,24);
  const position=time=>(time/project.duration*100)+'%';
  return <section aria-label="ไทม์ไลน์" className="timeline-panel">
    <div className="panel-head"><h2>ไทม์ไลน์</h2><button type="button" className="marker-add" disabled={saving} onClick={()=>saveMarker(getTime(),'POST')}>＋ ปักหมุดตรงนี้</button></div>
    <div id="timeline">
      <div className="time-ruler">{[0,.25,.5,.75,1].map(part=><span key={part}>{clock(part*project.duration)}</span>)}</div>
      <div className="track" ref={track}>
        {suggestions.map(([start,end],index)=><span key={start} className="timeline-suggestion" aria-hidden="true" data-color={index%4}
          data-focused={focusedRange?.[0]===start&&focusedRange?.[1]===end}
          style={{left:position(start),width:position(end-start)}}/>)}
        <div className="wave-bars diagnostic" aria-hidden="true">{levels.map((level,i)=><i key={i} style={{'--level':Math.max(3,level)+'%'}}/>)}</div>
        <div className="scene-marks diagnostic" aria-hidden="true">{shown.map((cut,i)=><i key={i} style={{left:position(cut)}}/>)}</div>
        <input ref={slider} type="range" className="timeline-seek" min={0} max={project.duration} step={.01} defaultValue={0}
          aria-label="เลื่อนเวลาบนไทม์ไลน์" aria-valuetext="00:00" onInput={e=>onSeek(Number(e.currentTarget.value))} onKeyDown={keyboardSeek}/>
        <div className="playhead" aria-hidden="true">
          <span className="playhead-grip" onPointerDown={startPlayheadDrag}
            onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId))seekFromPointer(event);}}/>
        </div>
        {project.segments.map((s,index)=><button type="button" className={'cue '+s.status} key={s.id} data-color={index%4}
          style={{left:position(s.startTime),width:position(s.endTime-s.startTime)}}
          aria-current={s.id===playbackRange?'time':undefined} aria-pressed={s.id===selected}
          aria-label={'ช่วง '+clock(s.startTime,true)+' ถึง '+clock(s.endTime,true)+(s.status==='approved'?' อนุมัติแล้ว':' รอตรวจทาน')}
          onClick={()=>onSelect(s.id)}>{s.status==='approved'&&<span aria-hidden="true">✓</span>}</button>)}
        {markers.map(time=><button type="button" key={time} className="timeline-pin" style={{left:position(time)}}
          aria-label={'ไปยังหมุด '+clock(time,true)} title={clock(time,true)} onClick={()=>onSeek(time)}/>)}
      </div>
      <div className="legend"><span className="legend-approved"><b aria-hidden="true">✓</b> อนุมัติแล้ว</span><span className="legend-pin"><i/> หมุดที่บันทึก</span></div>
      {markers.length>0&&<ul className="timeline-marker-list" aria-label="หมุดบนไทม์ไลน์">
        {markers.map(time=><li key={time}><button type="button" onClick={()=>onSeek(time)} aria-label={'เลื่อนไปที่ '+clock(time,true)}>{clock(time,true)}</button>
          <button type="button" disabled={saving} onClick={()=>saveMarker(time,'DELETE')} aria-label={'ลบหมุด '+clock(time,true)}>×</button></li>)}
      </ul>}
      <div role="status" className="marker-status">{message}</div>
      {(levels.length>0||cuts.length>0)&&<details className="timeline-details">
        <summary>ระดับเสียงและจุดเปลี่ยนฉาก</summary>
        {levels.length>0&&<p>แถบสีเทาแสดงระดับเสียงของวิดีโอ</p>}
        {cuts.length>0&&<label className="timeline-cut-select">ไปยังจุดเปลี่ยนฉาก <select defaultValue="" onChange={e=>{if(e.target.value)onSeek(Number(e.target.value));}}>
          <option value="" disabled>เลือกจาก {cuts.length} จุด</option>
          {cuts.map((cut,i)=><option key={i} value={cut}>{clock(cut,true)}</option>)}
        </select></label>}
      </details>}
      <p className="timeline-hint">คลิกหรือลากบนไทม์ไลน์เพื่อเลื่อนเวลา</p>
    </div>
  </section>;
});
export default Timeline;
