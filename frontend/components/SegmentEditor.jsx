'use client';
import {useEffect,useRef,useState} from 'react';
import {clock,estimate} from '../../shared/domain.js';
import {Badge,Icon,Notice} from './Ui.jsx';

export function Segment({segment:s,active,atPlayhead,draft,busy,onSelect,onChange,onSave,onTiming,onDraft,onPreview}) {
  const changed=draft!==undefined;
  const text=changed?draft:s.descriptionText;
  const available=s.endTime-s.startTime;
  const duration=estimate(text);
  return <article className={'segment'+(active?' selected':'')}>
    <button className="segment-heading" type="button" aria-current={atPlayhead?'time':undefined} aria-expanded={active} aria-controls={'controls-'+s.id} onClick={onSelect}>
      <span className="mono">{clock(s.startTime,true)} – {clock(s.endTime,true)}</span><span className="segment-badges">{s.deliveryMode==='pause'&&<span className="badge">หยุดภาพ</span>}{s.source==='ai'&&<span className="badge ai">ร่างโดย AI</span>}{s.source==='demo-ai'&&<span className="badge ai">ร่าง AI ตัวอย่าง</span>}<Badge status={s.status}/></span>
      {!active&&<span className="collapsed-text">{text}</span>}
    </button>
    <div id={'controls-'+s.id} hidden={!active}>
      {active&&<>
        <label className="sr-only" htmlFor={'caption-'+s.id}>คำบรรยายภาษาไทย</label>
        <textarea id={'caption-'+s.id} rows={3} maxLength={500} disabled={busy} value={text} onChange={e=>onChange(e.target.value)}/>
        <div className="fit-line"><span className={s.deliveryMode!=='pause'&&duration>available?'warning':''}>{s.deliveryMode==='pause'?'หยุดภาพระหว่างบรรยาย · ประมาณ '+duration.toFixed(1)+' วินาที':'ประมาณ '+duration.toFixed(1)+' / '+available.toFixed(1)+' วินาที'}</span>
          {changed&&<span>{s.status==='approved'?'บันทึกแล้วต้องอนุมัติอีกครั้ง':'ยังไม่ได้บันทึก'}</span>}
          {!changed&&s.audioDuration>0&&s.deliveryMode!=='pause'&&<span>เวลาสำรอง {(available-s.audioDuration).toFixed(1)} วิ</span>}
        </div>
        <div className="segment-actions">
          {s.status==='approved'?changed&&<button className="button primary small" disabled={busy} onClick={()=>onSave(false)}>บันทึกการแก้ไข</button>:<>
            <button className="button primary small" disabled={busy||!text.trim()} onClick={()=>onSave(true)}><Icon name="check" size={15}/> {changed?'บันทึกและอนุมัติ':'อนุมัติ'}</button>
            {changed&&<button className="text-link small" disabled={busy||!text.trim()} onClick={()=>onSave(false)}>บันทึกฉบับร่าง</button>}
          </>}
        </div>
        <details className="segment-options"><summary>ตัวเลือกช่วงนี้</summary><div>
          <button type="button" className="text-link small" disabled={busy} onClick={onTiming}>ปรับเวลา</button>
          {s.audioPath&&<button type="button" className="text-link small" onClick={onPreview}><Icon name="sound" size={15}/> ฟังเสียง</button>}
          {s.status==='approved'&&<button type="button" className="text-link small" disabled={busy} onClick={onDraft}>คืนเป็นฉบับร่าง</button>}
        </div></details>
      </>}
    </div>
  </article>;
}

export function SegmentDialog({segment,duration,range,draft,busy,error,onClose,onSubmit,onDelete}) {
  const dialog=useRef(null);
  const [start,setStart]=useState(segment?.startTime??range[0]);
  const [end,setEnd]=useState(segment?.endTime??range[1]);
  const [text,setText]=useState(draft??segment?.descriptionText??'');
  const [deliveryMode,setDeliveryMode]=useState(segment?.deliveryMode??'inline');
  useEffect(()=>{
    const node=dialog.current;
    if(!node.open)node.showModal();
  },[]);
  return <dialog ref={dialog} className="segment-dialog" aria-labelledby="dialog-title" onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();onSubmit({startTime:Number(start),endTime:Number(end),descriptionText:text,deliveryMode,revision:segment?.revision});}}>
      <h2 id="dialog-title">{segment?'ปรับช่วงคำบรรยาย':'เพิ่มช่วงคำบรรยาย'}</h2>
      <div className="time-fields">
        <label>เวลาเริ่ม (วินาที)<input type="number" required min="0" max={duration} step="any" value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label>เวลาสิ้นสุด (วินาที)<input type="number" required min="0" max={duration} step="any" value={end} onChange={e=>setEnd(e.target.value)}/></label>
      </div>
      <label>คำบรรยายภาษาไทย<textarea required rows={4} maxLength={500} value={text} onChange={e=>setText(e.target.value)}/></label>
      <label>วิธีเล่นเสียงบรรยาย<select value={deliveryMode} onChange={e=>setDeliveryMode(e.target.value)}>
        <option value="inline">แทรกเสียงตามจังหวะวิดีโอ</option>
        <option value="pause">หยุดภาพ → บรรยาย → เล่นต่อ</option>
      </select></label>
      {deliveryMode==='pause'&&<p className="muted">เมื่อเปิด AD บนเว็บ วิดีโอจะหยุดที่เวลาเริ่ม แล้วเล่นต่อเมื่อเล่าภาพจบ</p>}
      <p className="muted">เสียงประมาณ {estimate(text).toFixed(1)} วินาที · ช่วงเวลา {(Number(end)-Number(start)).toFixed(1)} วินาที</p>
      {segment?.status==='approved'&&<p className="callout">เมื่อแก้ไข ต้องอนุมัติและสร้างเสียงใหม่</p>}
      <Notice message={error} error/>
      <div className="actions">
        {segment&&<button className="text-link danger" type="button" disabled={busy} onClick={onDelete}>ลบช่วงนี้</button>}
        <button className="button secondary" type="button" onClick={()=>dialog.current.close()}>ยกเลิก</button>
        <button className="button primary" type="submit" disabled={busy}>บันทึก</button>
      </div>
    </form>
  </dialog>;
}
