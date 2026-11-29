import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {exec, ff, probe, renderExport} from '../backend/media.js';

test('MP4 pauses preserve video, narration and program audio timing', async t => {
  const directory = await mkdtemp(join(tmpdir(),'ad-export-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const source = join(directory,'source.mp4');
  const speech = join(directory,'speech.wav');
  const output = join(directory,'result.mp4');
  await ff(['-f','lavfi','-i','testsrc2=size=160x96:rate=30:duration=8',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=8','-c:v','libx264','-c:a','aac',source]);
  await ff(['-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=1.5',speech]);
  const cue = (startTime,deliveryMode) => ({startTime,endTime:startTime+1.5,deliveryMode,audioDuration:1.5,audioPath:speech});
  await renderExport(source,[cue(0,'pause'),cue(3,'pause'),cue(5,'inline')],8,output,'mp4');
  assert.ok(Math.abs(Number((await probe(output)).format.duration)-11)<.06);

  async function frame(time) {
    return (await exec('ffmpeg',['-v','error','-ss',String(time),'-i',output,'-frames:v','1',
      '-pix_fmt','gray','-f','rawvideo','pipe:1'],{encoding:'buffer'})).stdout;
  }
  function difference(before,after) {
    assert.equal(before.length,160*96);
    assert.equal(before.length,after.length);
    return before.reduce((sum,sample,index)=>sum+Math.abs(sample-after[index]),0)/before.length;
  }
  const heldFrame = await frame(5.5);
  assert.ok(difference(await frame(.2),await frame(1.2))<2,'initial frame is held');
  assert.ok(difference(await frame(4.7),heldFrame)<2,'second frame is held');
  assert.ok(difference(heldFrame,await frame(6.4))>3,'picture resumes after the hold');

  async function frequencies(time) {
    const {stdout} = await exec('ffmpeg',['-v','error','-ss',String(time),'-i',output,'-t','0.2','-vn',
      '-ar','8000','-ac','1','-f','s16le','pipe:1'],{encoding:'buffer'});
    assert.ok(stdout.length>1000);
    return [440,880].map(frequency=>{
      let cosine = 0;
      let sine = 0;
      for(let i=0;i<stdout.length/2;i++){
        const sample = stdout.readInt16LE(2*i);
        const phase = i*2*Math.PI*frequency/8000;
        cosine += sample*Math.cos(phase);
        sine += sample*Math.sin(phase);
      }
      return Math.hypot(cosine,sine);
    });
  }
  const [heldProgram,heldVoice] = await frequencies(5);
  const [resumedProgram,resumedVoice] = await frequencies(6.5);
  const [duckedProgram,inlineVoice] = await frequencies(8.3);
  assert.ok(heldVoice>heldProgram*10,'program audio is silent during the freeze');
  assert.ok(resumedProgram>resumedVoice*10,'program audio resumes afterward');
  assert.ok(resumedProgram>duckedProgram*3 && inlineVoice>duckedProgram*3,'inline narration is shifted and ducks program audio');

  const silent = join(directory,'silent.mp4');
  const silentExport = join(directory,'silent-result.mp4');
  await ff(['-i',source,'-an','-c:v','copy',silent]);
  await renderExport(silent,[cue(2,'pause')],8,silentExport,'mp4');
  assert.ok(Math.abs(Number((await probe(silentExport)).format.duration)-9.5)<.06);
});
