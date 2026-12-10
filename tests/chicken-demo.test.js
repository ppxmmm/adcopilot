import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {probe} from '../backend/media.js';
import {api} from '../frontend/lib/api.js';
import {chickenDemoPath,downloadChickenDemo} from '../frontend/lib/chicken-demo.js';

async function replica(t) {
  const directory=await mkdtemp(join(tmpdir(),'ad-chicken-replica-'));
  const child=spawn(process.execPath,['backend/index.js'],{
    env:{...process.env,HOST:'127.0.0.1',PORT:'0',DATA_DIR:directory,DEMO_MODE:'1',LOCAL_TTS:'0',OPENAI_API_KEY:''},
    stdio:['ignore','pipe','pipe']
  });
  const exited=new Promise(resolve=>child.once('close',resolve));
  t.after(async()=>{
    child.kill();
    await exited;
    await rm(directory,{recursive:true,force:true});
  });
  let errors='';
  child.stderr.on('data',chunk=>{errors+=chunk;});
  const origin=await new Promise((resolve,reject)=>{
    child.on('error',reject);
    child.once('close',()=>reject(new Error(errors)));
    child.stdout.on('data',chunk=>{
      const port=String(chunk).match(/listening on port (\d+)/)?.[1];
      if(port)resolve('http://127.0.0.1:'+port);
    });
  });
  return {directory,origin};
}

test('Chicken demo drafts, audio and export survive a change of backend instance', {timeout:60000}, async(t)=>{
  const [first,second]=await Promise.all([replica(t),replica(t)]);
  const values=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)
  }});
  const http=globalThis.fetch;
  let origin=first.origin;
  t.mock.method(globalThis,'fetch',(path,options)=>http(new URL(path,origin),options));

  const initial=await api(chickenDemoPath);
  assert.equal(initial.canDraft,true);
  assert.deepEqual(initial.segments,[]);
  origin=second.origin;
  let project=await api(chickenDemoPath+'/draft-ai','POST');
  assert.equal(project.segments.length,16);
  for(const [index,draft] of project.segments.entries()){
    origin=index%2===0?first.origin:second.origin;
    const segmentPath=chickenDemoPath+'/segments/'+draft.id;
    const approved=await api(segmentPath+'/approve','POST',{revision:draft.revision});
    const cue=approved.segments.find(segment=>segment.id===draft.id);
    project=await api(segmentPath+'/tts','POST',{revision:cue.revision,voice:'coral'});
  }
  origin=second.origin;
  const reopened=await api(chickenDemoPath);
  assert.equal(reopened.segments.filter(cue=>cue.audioPath).length,16);
  const audio=await fetch('/api'+chickenDemoPath+'/audio/'+reopened.segments[0].id+'?v='+reopened.segments[0].audioPath);
  assert.equal(audio.status,200);
  assert.equal(audio.headers.get('content-type'),'audio/mpeg');
  await audio.arrayBuffer();
  const video=await fetch('/api'+chickenDemoPath+'/video',{headers:{range:'bytes=0-127'}});
  assert.equal(video.status,206);
  assert.equal((await video.arrayBuffer()).byteLength,128);
  for(const format of ['mp4','wav']){
    const download=await downloadChickenDemo(reopened,format);
    assert.equal(download.status,200,download.ok?'':await download.text());
    const bytes=Buffer.from(await download.arrayBuffer());
    assert.ok(bytes.length>1_000_000&&bytes.length<4_500_000,format+' response size: '+bytes.length);
    const file=join(first.directory,'export.'+format);
    await writeFile(file,bytes);
    const media=await probe(file);
    assert.ok(Math.abs(Number(media.format.duration)-initial.duration)<.1);
    assert.deepEqual(media.streams.map(stream=>stream.codec_type),format==='mp4'?['video','audio']:['audio']);
  }
});
