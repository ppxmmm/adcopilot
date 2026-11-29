import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import {ff} from '../backend/media.js';

test('AI rerun confirms frame use and appends unapproved drafts without replacing a saved description', {timeout:60000},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'ad-ai-drafts-'));
  const fixture=join(directory,'scenes.mp4');
  const mock=join(directory,'provider.mjs');
  let child;
  async function launch(enabled, rejectDrafts=false) {
    child=spawn(process.execPath,[...(enabled?['--import',mock]:[]),'backend/index.js'],{
      env:{...process.env,PORT:'0',HOST:'127.0.0.1',DATA_DIR:directory,DEMO_MODE:enabled?'0':'1',OPENAI_API_KEY:enabled?'test-fixture':'',OLLAMA_URL:'',LOCAL_TTS:'0',MOCK_VISION_FAIL:rejectDrafts?'1':'0'},
      stdio:['ignore','pipe','pipe']
    });
    return new Promise((resolve,reject)=>{
      let error='';
      child.stderr.on('data',chunk=>{error+=chunk;});
      child.stdout.on('data',chunk=>{
        const match=String(chunk).match(/listening on port (\d+)/);
        if(match)resolve('http://127.0.0.1:'+match[1]+'/api');
      });
      child.once('error',reject);
      child.once('exit',()=>reject(new Error(error)));
    });
  }
  async function stop() {
    if(!child||child.exitCode!==null||child.signalCode!==null)return;
    const exited=once(child,'exit');
    child.kill();
    await exited;
  }
  try {
    await ff(['-f','lavfi','-i','color=c=red:s=320x180:r=15:d=10','-f','lavfi','-i','color=c=blue:s=320x180:r=15:d=10','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',fixture]);
    await writeFile(mock,`globalThis.fetch=async (url,options)=>{
      if(url!=='https://api.openai.com/v1/chat/completions')throw new Error('Unexpected upstream request');
      const body=JSON.parse(options.body);
      if(!body.messages[1].content.some(item=>item.type==='image_url'&&item.image_url.url.startsWith('data:image/jpeg;base64,')))throw new Error('Missing sample frame');
      if(process.env.MOCK_VISION_FAIL==='1')return new Response(null,{status:503});
      return Response.json({choices:[{message:{content:JSON.stringify({description:'ภาพพื้นหลังสีฟ้า'})}}]});
    };`);
    let origin=await launch(false);
    const empty=await fetch(origin+'/projects');
    const cookie=empty.headers.get('set-cookie').split(';')[0];
    const request=(path,method='GET',data)=>fetch(origin+path,{
      method,headers:{cookie,...(data?{'Content-Type':'application/json'}:{})},
      ...(data?{body:JSON.stringify(data)}:{})
    });
    const upload=await fetch(origin+'/upload?name=scenes.mp4&title=Scenes&rights=1',{method:'POST',headers:{cookie},body:await readFile(fixture)});
    assert.equal(upload.status,201);
    const {id}=await upload.json();
    const path='/projects/'+id;
    async function waitFor(predicate) {
      for(let attempt=0;attempt<70;attempt++){
        const value=await (await request(path)).json();
        if(predicate(value))return value;
        await delay(250);
      }
      throw new Error('Project did not reach the expected state');
    }
    const manual = await waitFor(p=>p.status==='ready');
    assert.ok(manual.diagnostics.candidates.length>0,'a video without an audio stream has narration openings');
    const saved=await (await request(path+'/segments','POST',{startTime:1,endTime:3,descriptionText:'คำบรรยายจากผู้ตรวจทาน'})).json();
    const original=saved.segments[0];
    assert.equal((await request(path+'/segments/'+original.id+'/approve','POST',{revision:original.revision})).status,200);
    assert.equal((await request(path+'/draft-ai','POST',{consent:true})).status,503);
    await stop();
    origin=await launch(true);
    assert.equal((await request(path+'/draft-ai','POST',{consent:false})).status,400);
    assert.equal((await request(path+'/draft-ai','POST',{consent:true})).status,202);
    assert.equal((await request(path+'/draft-ai','POST',{consent:true})).status,409);
    const finished=await waitFor(p=>p.job?.status!=='processing');
    assert.equal(finished.job.status,'ready',finished.job.errorMessage);
    assert.equal(finished.status,'ready');
    const prior=finished.segments.find(s=>s.id===original.id);
    assert.equal(prior.status,'approved');
    assert.equal(prior.descriptionText,original.descriptionText);
    const drafts=finished.segments.filter(s=>s.source==='ai');
    assert.equal(drafts.length,1);
    assert.equal(drafts[0].status,'draft');
    assert(drafts[0].startTime>=10);
    const script=await (await request(path+'/export/json')).json();
    assert.deepEqual(script.map(s=>s.descriptionText),[original.descriptionText]);

    await stop();
    origin=await launch(true,true);
    const failingUpload=await fetch(origin+'/upload?name=scenes.mp4&title=AI+fallback&rights=1&draft=1',{
      method:'POST',headers:{cookie},body:await readFile(fixture)
    });
    assert.equal(failingUpload.status,201);
    const failingPath='/projects/'+(await failingUpload.json()).id;
    let fallback;
    for(let attempt=0;attempt<70;attempt++){
      fallback=await (await request(failingPath)).json();
      if(fallback.status!=='processing')break;
      await delay(250);
    }
    assert.equal(fallback.status,'ready');
    assert.equal(fallback.mode,'demo');
    assert.equal(fallback.job.status,'failed');
    assert.ok(fallback.diagnostics.candidates.length);
    assert.equal((await request(failingPath+'/segments','POST',{startTime:1,endTime:3,descriptionText:'เขียนด้วยตัวเอง'})).status,200);
  } finally {
    await stop();
    await rm(directory,{recursive:true,force:true});
  }
});
