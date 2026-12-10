'use client';
import {forwardRef,useEffect,useImperativeHandle,useRef,useId,useState} from 'react';
import {audible,clock} from '../../shared/domain.js';
import {attachPlayer} from '../lib/player.js';
import {Icon} from './Ui.jsx';

const VideoPlayer=forwardRef(function VideoPlayer({project,endpoint,viewer=false,onTime,startTime},ref) {
  const root=useRef(null);
  const seekId=useId();
  const controller=useRef(null);
  const videoElement=useRef(null);
  const [mediaState,setMediaState]=useState('loading');
  const callback=useRef(onTime);
  useEffect(()=>{callback.current=onTime;},[onTime]);
  useEffect(()=>{
    const active=attachPlayer(root.current,project,endpoint,time=>callback.current?.(time));
    controller.current=active;
    const video=root.current.querySelector('video');
    const setStart=()=>{if(startTime>0)active.seek(Math.min(startTime,project.duration));};
    if(video.readyState>0)setStart();
    else video.addEventListener('loadedmetadata',setStart,{once:true});
    return ()=>{
      video.removeEventListener('loadedmetadata',setStart);
      active.destroy();
      controller.current=null;
    };
  },[endpoint,project.duration,startTime]);
  useEffect(()=>{controller.current?.update(project.segments);},[project.segments]);
  useImperativeHandle(ref,()=>({
    seek:(time)=>controller.current?.seek(time),
    pause:()=>root.current?.querySelector('video')?.pause()
  }),[]);
  const available=audible(project.segments).length>0;
  const settings=<><label className="volume"><Icon name="sound"/><span className="sr-only">ระดับเสียงต้นฉบับ</span><input data-volume type="range" min="0" max="1" step=".05" defaultValue="1"/></label><label><span className="sr-only">ความเร็วการเล่น</span><select data-rate defaultValue="1">{[.75,1,1.25,1.5,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select></label></>;
  return <div className="media-player" ref={root}>
    <div className="video-frame">
      <video ref={videoElement} playsInline preload="metadata" src={endpoint+'/video'} poster={endpoint+'/poster'}
        aria-label={'วิดีโอ '+project.title} onLoadedMetadata={()=>setMediaState('ready')} onError={()=>setMediaState('error')}/>
      {mediaState!=='ready'&&<div className="media-state" data-error={mediaState==='error'}>
        <span role="status">{mediaState==='error'?'โหลดวิดีโอไม่ได้':'กำลังโหลดวิดีโอ…'}</span>
        {mediaState==='error'&&<button type="button" className="button secondary small" onClick={()=>{
          setMediaState('loading');
          videoElement.current.load();
        }}>ลองอีกครั้ง</button>}
      </div>}
    </div>
    <div className="transport">
      <label className="sr-only" htmlFor={seekId}>ตำแหน่งการเล่น</label><input id={seekId} data-seek type="range" min="0" max={project.duration} step=".05" defaultValue="0"/>
      <div className="transport-row"><button type="button" className="transport-play" data-play aria-label="เล่นวิดีโอ">▶</button>
        <span className="mono" data-time>00:00 / {clock(project.duration)}</span>
        <div className="transport-end">{viewer?settings:<details className="transport-settings"><summary aria-label="ตั้งค่าการเล่นวิดีโอ"><Icon name="sound"/></summary><div>{settings}</div></details>}
        <button className="ad-toggle" type="button" data-ad disabled={!available} aria-pressed="false"
          aria-describedby={seekId+'-ad-status'} aria-label="เสียงบรรยายภาพ">AD <span className="switch" aria-hidden="true"/></button></div>
      </div>

    </div>
    <div className="ad-feedback">
      <span id={seekId+'-ad-status'} role="status" data-ad-status/>
      {available&&<button type="button" className="ad-listen" onClick={()=>controller.current?.listen()}><Icon name="headphones" size={15}/> ฟังช่วงเสียงบรรยาย</button>}
    </div>
    {viewer&&<div className="ad-mix" hidden={!available}><label><Icon name="headphones"/> ระดับเสียงบรรยายภาพ <input data-ad-volume type="range" min="0" max="1" step=".05" defaultValue={project.mode==='chicken'?'1':'.85'}/></label></div>}
  </div>;
});
export default VideoPlayer;
