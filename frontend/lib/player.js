import {activeAt, audible, clock} from '../../shared/domain.js';

export function attachPlayer(host, project, api, onTime) {
  const video = host.querySelector('video');
  const audio = new Audio();
  audio.preload = 'auto';
  const toggle = host.querySelector('[data-ad]');
  const status = host.querySelector('[data-ad-status]');
  const play = host.querySelector('[data-play]');
  const seek = host.querySelector('[data-seek]');
  const time = host.querySelector('[data-time]');
  const volume = host.querySelector('[data-volume]');
  const adVolume = host.querySelector('[data-ad-volume]');
  const rate = host.querySelector('[data-rate]');
  let cues = audible(project.segments);
  const bedGain = project.mode==='chicken'?(project.demoRevision===2?0.055:0.1):0.25;
  let enabled = false;
  let current = null;
  let pending = false;
  let audioError = '';
  let priming = false;
  let destroyed = false;
  let buffering = false;
  let frame;
  let lastClock;
  let held=null;
  const playedPauses=new Set();
  let programVolume = Number.isFinite(video.volume) ? video.volume : 1;
  function nextCue() {
    return activeAt(cues.filter(cue=>cue.deliveryMode!=='pause'),video.currentTime)||
      cues.find(cue=>cue.startTime>=video.currentTime&&!playedPauses.has(cue.id));
  }
  function announce(message) {
    if(status.textContent!==message)status.textContent=message;
  }
  function loadCue(cue) {
    if(current===cue.audioPath)return;
    current=cue.audioPath;
    audio.src=api+'/audio/'+cue.id+'?v='+encodeURIComponent(current);
  }
  function reportAudioError(error) {
    if(error.name==='AbortError')return;
    audioError=error.name==='NotAllowedError'
      ? 'เบราว์เซอร์ระงับเสียง ลองกดฟังเสียงบรรยายเพื่อเริ่มใหม่'
      : 'โหลดเสียงบรรยายไม่ได้ ลองปิดแล้วเปิด AD อีกครั้ง';
    announce(audioError);
  }
  function playAudio() {
    pending=true;
    void audio.play().catch(reportAudioError).finally(()=>{
      pending=false;
      if(!destroyed)sync();
    });
  }
  function finishPause(resume) {
    if(!held)return;
    held=null;
    audio.pause();
    if(resume&&!destroyed)video.play().catch(()=>announce('กดเล่นเพื่อดูวิดีโอต่อ'));
  }
  audio.onended=()=>finishPause(true);
  function startPause(cue,level) {
    playedPauses.add(cue.id);
    held=cue;
    video.pause();
    loadCue(cue);
    audio.currentTime=0;
    audio.volume=level;
    audio.muted=!adVolume&&video.muted;
    audio.playbackRate=video.playbackRate;
    void audio.play().catch(error=>{
      if(held!==cue)return;
      reportAudioError(error);
      finishPause(true);
    });
  }
  function primeAudio(cue) {
    if(!cue||pending||!audio.paused)return;
    loadCue(cue);
    priming=true;
    pending=true;
    audio.volume=0;
    void audio.play().catch(reportAudioError).finally(()=>{
      audio.pause();
      priming=false;
      pending=false;
      if(!destroyed)sync();
    });
  }
  function sync() {
    seek.value=video.currentTime;
    const stamp=clock(video.currentTime);
    if(stamp!==lastClock){
      lastClock=stamp;
      seek.setAttribute('aria-valuetext',stamp);
      time.textContent=stamp+' / '+clock(project.duration);
    }
    onTime?.(video.currentTime);
    const level=adVolume?Number(adVolume.value):programVolume;
    if(held){
      audio.volume=level;
      announce('หยุดภาพชั่วคราว · กำลังเล่นเสียงบรรยาย');
      return;
    }
    const pauseCue=enabled&&level>0&&(!video.muted||adVolume)&&!video.paused&&!video.seeking&&!buffering&&!pending&&!audioError&&
      cues.find(cue=>cue.deliveryMode==='pause'&&!playedPauses.has(cue.id)&&video.currentTime>=cue.startTime&&video.currentTime<cue.endTime);
    if(pauseCue){video.volume=programVolume;startPause(pauseCue,level);return;}
    const next=enabled?activeAt(cues.filter(cue=>cue.deliveryMode!=='pause'),video.currentTime):undefined;
    const upcoming=nextCue();
    const inRange=next&&!video.paused&&!video.seeking&&!buffering&&!video.ended;
    const audibleNow=inRange&&!priming&&!audioError&&!audio.paused&&level>0&&(!video.muted||adVolume);
    video.volume=audibleNow?programVolume*bedGain:programVolume;
    if(!inRange){
      if(!priming)audio.pause();
    }else if(!priming&&!audioError){
      loadCue(next);
      const offset=Math.max(0,video.currentTime-next.startTime);
      if(Math.abs(audio.currentTime-offset)>.22||audio.paused)audio.currentTime=offset;
      audio.playbackRate=video.playbackRate;
      audio.volume=level;
      audio.muted=!adVolume&&video.muted;
      if(audio.paused&&!pending)playAudio();
    }
    if(!cues.length)announce('ยังไม่มีเสียงบรรยายที่พร้อมเล่น ต้องอนุมัติข้อความและสร้างเสียงก่อน');
    else if(!enabled)announce('ปิด AD · เปิดเพื่อฟังเสียงบรรยายเมื่อถึงช่วงที่กำหนด');
    else if(audioError)announce(audioError);
    else if(level===0)announce('เปิด AD แล้ว · ระดับเสียงบรรยายอยู่ที่ 0');
    else if(audibleNow)announce('กำลังเล่นเสียงบรรยาย');
    else if(upcoming)announce('เปิด AD แล้ว · เสียงบรรยายช่วง '+clock(upcoming.startTime,true)+(video.paused?' · กดเล่นวิดีโอเพื่อฟัง':''));
    else announce('เปิด AD แล้ว · ไม่มีเสียงบรรยายหลังตำแหน่งนี้');
  }
  const tick = () => {sync(); frame = requestAnimationFrame(tick);};
  const updatePlay = () => {
    play.textContent = video.paused&&!held ? '▶' : '❚❚';
    play.setAttribute('aria-label',video.paused&&!held?'เล่นวิดีโอ':'หยุดวิดีโอชั่วคราว');
    sync();
  };
  function enable(value) {
    enabled=value;
    audioError='';
    toggle.setAttribute('aria-pressed',String(enabled));
  }
  toggle.onclick=()=>{
    if(!cues.length){sync();return;}
    enable(!enabled);
    if(!enabled)finishPause(true);
    if(!enabled&&priming){priming=false;audio.pause();}
    if(enabled&&(video.paused||!activeAt(cues,video.currentTime)))primeAudio(nextCue()||cues[0]);
    sync();
  };
  play.onclick=()=>{
    audioError='';
    if(held){finishPause(false);updatePlay();return;}
    if(video.paused){
      if(enabled&&!activeAt(cues,video.currentTime))primeAudio(nextCue());
      video.play().catch(()=>announce('เล่นวิดีโอไม่ได้'));
    }else video.pause();
  };
  function resetPause() {finishPause(false);playedPauses.clear();}
  seek.oninput = () => {resetPause();video.currentTime=Number(seek.value);sync();};
  volume.oninput = () => {programVolume=Number(volume.value);sync();};
  if (adVolume) adVolume.oninput = sync;
  rate.onchange = () => {video.playbackRate=Number(rate.value);sync();};
  const playbackEvents=['pause','play','ended'];
  const syncEvents=['seeking','seeked','ratechange','volumechange','loadedmetadata'];
  for (const event of playbackEvents) video.addEventListener(event,updatePlay);
  for (const event of syncEvents) video.addEventListener(event,sync);
  video.addEventListener('seeking',resetPause);
  video.onwaiting = () => {buffering=true;sync();};
  video.onplaying = () => {buffering=false;sync();};
  video.onerror = () => {status.textContent='ไม่สามารถโหลดวิดีโอได้';};
  tick();
  return {
    destroy() {
      destroyed=true;
      cancelAnimationFrame(frame);
      for (const event of playbackEvents) video.removeEventListener(event,updatePlay);
      for (const event of syncEvents) video.removeEventListener(event,sync);
      video.removeEventListener('seeking',resetPause);
      audio.onended=null;
      video.onwaiting=video.onplaying=video.onerror=null;
      video.pause();
      audio.pause();
      video.volume=programVolume;
    },
    seek(timecode) {resetPause();video.currentTime=timecode;sync();},
    update(next) {
      cues=audible(next);
      if(held&&!cues.some(cue=>cue.audioPath===held.audioPath))finishPause(true);
      if(!cues.length)enable(false);
      sync();
    },
    listen() {
      const cue=activeAt(cues,video.currentTime)||nextCue()||cues[0];
      if(!cue)return;
      resetPause();
      enable(true);
      video.currentTime=cue.startTime;
      primeAudio(cue);
      video.play().catch(()=>announce('เล่นวิดีโอไม่ได้'));
      sync();
    }
  };
}
