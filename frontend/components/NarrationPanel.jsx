'use client';
import {useRef} from 'react';
import {clock} from '../../shared/domain.js';
import {Icon} from './Ui.jsx';

export default function NarrationPanel({view,onView,segments,suggestions,approved,busy,onAdd,onSuggestion,onJump,focusedRange,onNext,notice,aiControl,children}) {
  const buttons=useRef([]);
  const tabs=[['descriptions','คำบรรยายทั้งหมด',segments.length],['suggestions','ช่วงแนะนำ',suggestions.length]];
  function tabKey(event,index) {
    let target;
    switch(event.key) {
      case 'ArrowRight':
      case 'ArrowLeft': target=1-index;break;
      case 'Home': target=0;break;
      case 'End': target=1;break;
      default:return;
    }
    event.preventDefault();
    onView(tabs[target][0]);
    buttons.current[target]?.focus();
  }
  return <section className="review-panel narration-rail" aria-labelledby="review-title">
    <div className="narration-header">
      <div className="panel-head"><h2 id="review-title" tabIndex={-1}>คำบรรยายภาพ</h2>
        <button className="button primary small" type="button" onClick={onAdd} disabled={busy}><Icon name="plus" size={16}/> เพิ่มช่วง</button>
      </div>
      {segments.length>0&&<div className="review-progress">
        <div><strong>{approved} / {segments.length} อนุมัติแล้ว</strong>{approved<segments.length&&<button className="text-link small" type="button" onClick={onNext}>ช่วงรอตรวจถัดไป <Icon name="arrow" size={15}/></button>}</div>
        <progress aria-label="คำบรรยายที่อนุมัติ" value={approved} max={segments.length}/>
      </div>}
      <div className="narration-tabs" role="tablist" aria-label="เลือกประเภทช่วงเวลา">
        {tabs.map(([id,label,total],index)=><button type="button" role="tab" key={id}
          ref={node=>{buttons.current[index]=node;}}
          id={'tab-'+id} aria-controls={'panel-'+id} aria-selected={view===id} tabIndex={view===id?0:-1}
          onClick={()=>onView(id)} onKeyDown={e=>tabKey(e,index)}>
          {label}<span>{total}</span>
        </button>)}
      </div>
    </div>
    {aiControl}
    {notice}
    <div id="panel-descriptions" role="tabpanel" aria-labelledby="tab-descriptions" hidden={view!=='descriptions'} className="narration-content">
      {segments.length?<div className="cards">{children}</div>:
        <div className="narration-empty"><div className="narration-empty-icon"><Icon name="edit" size={23}/></div>
          <h3>ยังไม่มีคำบรรยาย</h3>
          <p>เลือกช่วงจากไทม์ไลน์หรือเพิ่มช่วงตามเวลาปัจจุบันเพื่อเริ่มเขียน</p>
          {suggestions.length>0&&<button type="button" className="text-link" onClick={()=>{onView('suggestions');buttons.current[1]?.focus();}}>ดูช่วงแนะนำ <Icon name="arrow" size={16}/></button>}
        </div>}
    </div>
    <div id="panel-suggestions" role="tabpanel" aria-labelledby="tab-suggestions" hidden={view!=='suggestions'} className="narration-content">
      {suggestions.length?<><p className="suggestions-intro">กดเวลาเพื่อดูภาพก่อน แล้วเลือกช่วงที่ต้องการเขียนคำบรรยาย</p>
        <ul className="suggestions-list">{suggestions.map(([start,end],index)=><li key={start+':'+end} data-color={index%4} data-focused={focusedRange?.[0]===start&&focusedRange?.[1]===end}>
          <div>
            <button type="button" className="suggestion-clock" onClick={()=>onJump([start,end])}
              aria-label={'ไปยังช่วง '+clock(start,true)+' ถึง '+clock(end,true)}>
              <Icon name="arrow" size={14}/><span className="mono">{clock(start,true)} – {clock(end,true)}</span>
            </button>
            <span className="suggestion-length">{(end-start).toFixed(1)} วินาที</span>
          </div>
          <button type="button" className="button secondary small suggestion-add" onClick={()=>onSuggestion([start,end])} disabled={busy}>
            <Icon name="plus" size={15}/> เพิ่มคำบรรยาย
          </button>
        </li>)}</ul></>:
        <div className="narration-empty"><div className="narration-empty-icon"><Icon name="wave" size={23}/></div><h3>ไม่มีช่วงแนะนำที่เหลือ</h3><p>เลื่อนไทม์ไลน์แล้วกดเพิ่มช่วงเพื่อเลือกเวลาด้วยตัวเอง</p></div>}
    </div>
  </section>;
}
