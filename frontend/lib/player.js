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
  let enabled = false;
  let current = null;
  let pending = false;
  let audioError = '';
  let priming = false;
  let destroyed = false;
  let buffering = false;
  let frame;
  let lastClock;
  let programVolume = Number.isFinite(video.volume) ? video.volume : 1;
  function nextCue() {
    return activeAt(cues,video.currentTime)||cues.find(cue=>cue.startTime>video.currentTime);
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
    const next=enabled?activeAt(cues,video.currentTime):undefined;
    const upcoming=nextCue();
    const inRange=next&&!video.paused&&!video.seeking&&!buffering&&!video.ended;
    const level=adVolume?Number(adVolume.value):programVolume;
    const audibleNow=inRange&&!priming&&!audioError&&!audio.paused&&level>0&&(!video.muted||adVolume);
    video.volume=audibleNow?programVolume*.25:programVolume;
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
    play.textContent = video.paused ? '▶' : '❚❚';
    play.setAttribute('aria-label',video.paused?'เล่นวิดีโอ':'หยุดวิดีโอชั่วคราว');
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
    if(!enabled&&priming){priming=false;audio.pause();}
    if(enabled&&(video.paused||!activeAt(cues,video.currentTime)))primeAudio(nextCue()||cues[0]);
    sync();
  };
  play.onclick=()=>{
    audioError='';
    if(video.paused){
      if(enabled&&!activeAt(cues,video.currentTime))primeAudio(nextCue());
      video.play().catch(()=>announce('เล่นวิดีโอไม่ได้'));
    }else video.pause();
  };
  seek.oninput = () => {video.currentTime=Number(seek.value);sync();};
  volume.oninput = () => {programVolume=Number(volume.value);sync();};
  if (adVolume) adVolume.oninput = sync;
  rate.onchange = () => {video.playbackRate=Number(rate.value);sync();};
  const playbackEvents=['pause','play','ended'];
  const syncEvents=['seeking','seeked','ratechange','volumechange','loadedmetadata'];
  for (const event of playbackEvents) video.addEventListener(event,updatePlay);
  for (const event of syncEvents) video.addEventListener(event,sync);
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
      video.onwaiting=video.onplaying=video.onerror=null;
      video.pause();
      audio.pause();
      video.volume=programVolume;
    },
    seek(timecode) {video.currentTime=timecode;sync();},
    update(next) {
      cues=audible(next);
      if(!cues.length)enable(false);
      sync();
    },
    listen() {
      const cue=activeAt(cues,video.currentTime)||nextCue()||cues[0];
      if(!cue)return;
      enable(true);
      video.currentTime=cue.startTime;
      primeAudio(cue);
      video.play().catch(()=>announce('เล่นวิดีโอไม่ได้'));
      sync();
    }
  };
}
