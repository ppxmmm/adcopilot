import assert from 'node:assert/strict';
import {test} from 'node:test';
import {attachPlayer} from '../frontend/lib/player.js';

class Control {
  setAttribute(name,value) { this[name]=value; }
}

class Media extends EventTarget {
  paused=true;
  currentTime=0;
  playbackRate=1;
  volume=1;
  muted=false;
  play() {
    this.paused=false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }
  pause() {
    if(this.paused)return;
    this.paused=true;
    this.dispatchEvent(new Event('pause'));
  }
}

test('player follows seek, pause, rate, volume, and approval changes',async t=>{
  const video=new Media();
  const narration=new Media();
  globalThis.Audio=class {constructor(){return narration;}};
  globalThis.requestAnimationFrame=()=>1;
  globalThis.cancelAnimationFrame=()=>{};

  const controls={
    video,
    '[data-ad]':new Control(),
    '[data-ad-status]':new Control(),
    '[data-play]':new Control(),
    '[data-seek]':new Control(),
    '[data-time]':new Control(),
    '[data-volume]':new Control(),
    '[data-ad-volume]':Object.assign(new Control(),{value:'.85'}),
    '[data-rate]':new Control()
  };
  const approved={id:'cue',startTime:12,endTime:16,status:'approved',audioPath:'voice.mp3',audioDuration:3};
  const player=attachPlayer({querySelector:selector=>controls[selector]},{duration:30,segments:[approved]},'/api/project');
  t.after(()=>{
    player.destroy();
    delete globalThis.Audio;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  await video.play();
  player.seek(13);
  assert.equal(narration.paused,true);
  controls['[data-ad]'].onclick();
  assert.equal(narration.paused,false);
  assert.equal(narration.currentTime,1);
  assert.match(narration.src,/cue\?v=voice\.mp3$/);
  await new Promise(setImmediate);

  video.pause();
  assert.equal(narration.paused,true);
  player.seek(14);
  await video.play();
  assert.equal(narration.currentTime,2);
  await new Promise(setImmediate);
  video.playbackRate=1.5;
  video.dispatchEvent(new Event('ratechange'));
  controls['[data-volume]'].value='.5';
  controls['[data-volume]'].oninput();
  assert.equal(narration.playbackRate,1.5);
  assert.equal(video.volume,.125);
  assert.equal(narration.volume,.85);
  controls['[data-ad-volume]'].value='.3';
  controls['[data-ad-volume]'].oninput();
  assert.equal(narration.volume,.3);
  assert.equal(video.volume,.125);

  video.seeking=true;
  video.dispatchEvent(new Event('seeking'));
  assert.equal(narration.paused,true);
  assert.equal(video.volume,.5);
  video.seeking=false;
  video.currentTime=12.2;
  video.dispatchEvent(new Event('seeked'));
  assert.ok(Math.abs(narration.currentTime-.2)<1e-9);
  assert.equal(narration.paused,false);
  player.update([{...approved,status:'review'}]);
  assert.equal(narration.paused,true);
});
