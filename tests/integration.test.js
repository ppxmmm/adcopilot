import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {probe} from '../backend/media.js';

test('upload, private covers, review, sharing, audio generation, and published exports', {timeout:90000}, async()=>{
  const directory=await mkdtemp(join(tmpdir(),'ad-copilot-test-'));
  const server=spawn(process.execPath,['backend/index.js'],{
    env:{...process.env,PORT:'0',HOST:'127.0.0.1',DATA_DIR:directory,DEMO_MODE:'1',OPENAI_API_KEY:'',AZURE_SPEECH_KEY:'',LOCAL_TTS:'0',MAX_UPLOAD_PROJECTS:'1',MAX_VIDEO_JOBS:''},
    stdio:['ignore','pipe','pipe']
  });
  let diagnostics='';
  server.stderr.on('data',chunk=>{diagnostics+=chunk;});
  try {
    const port=await new Promise((resolve,reject)=>{
      server.stdout.on('data',chunk=>{
        const match=/listening on port (\d+)/.exec(chunk);
        if(match)resolve(match[1]);
      });
      server.once('error',reject);
      server.once('exit',()=>reject(new Error(diagnostics)));
    });
    const origin='http://127.0.0.1:'+port;
    const call=(path,options={})=>fetch(origin+'/api'+path,options);
    const session=await call('/projects');
    const cookie=session.headers.get('set-cookie').split(';')[0];
    const auth=(path,method='GET',payload)=>call(path,{method,headers:{cookie,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
    const query='?name=test.mp4&title=Video&rights=1';
    const rejected=await call('/upload'+query,{method:'POST',headers:{cookie},body:'invalid video'});
    assert.equal(rejected.status,400);
    const file=await readFile('backend/demo/classroom.mp4');
    const rejectedRights=await call('/upload?name=test.mp4&title=Video',{method:'POST',headers:{cookie},body:'x'});
    assert.equal(rejectedRights.status,400);
    const rejectedDraft=await call('/upload'+query+'&draft=1',{method:'POST',headers:{cookie},body:file});
    assert.equal(rejectedDraft.status,503);
    const uploaded=await call('/upload'+query,{method:'POST',headers:{cookie},body:file});
    assert.equal(uploaded.status,201);
    const {id:uploadedId}=await uploaded.json();
    let upload;
    for (let i=0;i<50;i++) {
      upload=await (await auth('/projects/'+uploadedId)).json();
      if(upload.status!=='processing')break;
      await delay(300);
    }
    assert.equal(upload.status,'ready',JSON.stringify(upload.job));
    assert.equal((await call('/upload'+query,{method:'POST',headers:{cookie},body:file})).status,429);
    assert.deepEqual(upload.segments,[]);
    assert.equal(upload.diagnostics.levels.length,96);
    assert.ok(upload.diagnostics.levels.some(value=>value>0));
    assert.deepEqual(upload.diagnostics.candidates,[]);
    assert.equal((await auth('/projects/'+uploadedId+'/segments','POST',{startTime:1,endTime:5,descriptionText:'ห้องเรียน'})).status,200);
    const range=await call('/projects/'+uploadedId+'/video',{headers:{cookie,range:'bytes=0-127'}});
    assert.equal(range.status,206);
    assert.equal((await range.arrayBuffer()).byteLength,128);
    assert.equal((await call('/projects/'+uploadedId+'/video')).status,404);
    const {id}=await (await auth('/demo','POST')).json();
    const path='/projects/'+id;
    const markerUrl=path+'/markers';
    assert.equal((await auth(markerUrl,'POST',{time:61})).status,400);
    assert.deepEqual((await (await auth(markerUrl,'POST',{time:19.21})).json()).markers,[19.2]);
    assert.deepEqual((await (await auth(markerUrl,'POST',{time:3})).json()).markers,[3,19.2]);
    assert.deepEqual((await (await auth(markerUrl,'POST',{time:19.2})).json()).markers,[3,19.2]);
    assert.equal((await call(markerUrl,{method:'DELETE'})).status,404);
    assert.deepEqual((await (await auth(path)).json()).markers,[3,19.2]);
    assert.deepEqual((await (await auth(markerUrl,'DELETE',{time:19.2})).json()).markers,[3]);
    const coverUrl=path+'/cover';
    const originalCover=Buffer.from(await (await auth(coverUrl)).arrayBuffer());
    const image=await readFile('backend/demo/classroom.jpg');
    const putCover=(body,owner=cookie)=>call(coverUrl,{method:'POST',headers:{cookie:owner,'Content-Type':'image/jpeg'},body});
    assert.equal((await putCover(image,'')).status,404);
    const coverResponse=await putCover(image);
    assert.equal(coverResponse.status,200,await coverResponse.clone().text());
    assert.equal((await coverResponse.json()).hasCover,true);
    const photo=await auth(coverUrl);
    assert.equal(photo.headers.get('content-type'),'image/jpeg');
    assert.equal(photo.headers.get('cache-control'),'private, no-store');
    const savedImage=Buffer.from(await photo.arrayBuffer());
    assert.notDeepEqual(savedImage,originalCover);
    assert.equal((await call(coverUrl)).status,404);
    assert.equal((await putCover('not an image')).status,400);
    assert.deepEqual(Buffer.from(await (await auth(coverUrl)).arrayBuffer()),savedImage);
    const library=await (await auth('/projects')).json();
    assert.equal(library.projects.find(project=>project.id===id).hasCover,true);
    assert.equal((await (await auth(coverUrl,'DELETE')).json()).hasCover,false);
    assert.deepEqual(Buffer.from(await (await auth(coverUrl)).arrayBuffer()),originalCover);
    let p=await (await auth(path)).json();
    assert.equal(p.segments.length,3);
    assert.deepEqual(await (await auth(path+'/export/json')).json(),[]);
    const segment=p.segments[0], segmentPath=path+'/segments/'+segment.id;
    assert.equal((await auth(segmentPath+'/tts','POST',{revision:segment.revision,voice:'coral'})).status,400);
    p=await (await auth(segmentPath+'/approve','POST',{revision:segment.revision})).json();
    p=await (await auth(segmentPath+'/tts','POST',{revision:p.segments[0].revision,voice:'coral'})).json();
    assert.ok(p.segments?.[0]?.audioPath,JSON.stringify(p));
    const audioKey=p.segments[0].audioPath;
    const share=(await (await auth(path+'/share','POST')).json()).share;
    const publicPath='/share/'+share;
    const audience=await (await call(publicPath)).json();
    assert.equal(audience.segments.length,1);
    assert.equal(audience.ownerId,undefined);
    assert.equal((await call(publicPath+'/audio/'+segment.id+'?v='+audioKey)).status,200);
    for(const kind of ['txt','json','wav','mp4']) {
      const response=await auth(path+'/export/'+kind);
      assert.equal(response.status,200,kind+"\n"+diagnostics);
      assert.ok((await response.arrayBuffer()).byteLength>30,kind);
    }
    const revision=p.segments[0].revision;
    p=await (await auth(segmentPath,'PATCH',{...segment,revision,descriptionText:'นักเรียนอยู่ในห้องเรียน'})).json();
    assert.equal(p.segments[0].status,'review');
    assert.equal(p.segments[0].audioPath,null);
    assert.deepEqual((await (await call(publicPath)).json()).segments,[]);
    assert.equal((await call(publicPath+'/audio/'+segment.id+'?v='+audioKey)).status,404);
    assert.deepEqual(await (await auth(path+'/export/json')).json(),[]);
    assert.equal((await auth(segmentPath+'/approve','POST',{revision})).status,409);

    p=await (await auth(segmentPath,'PATCH',{...segment,revision:p.segments[0].revision,endTime:13,deliveryMode:'pause'})).json();
    p=await (await auth(segmentPath+'/approve','POST',{revision:p.segments[0].revision})).json();
    p=await (await auth(segmentPath+'/tts','POST',{revision:p.segments[0].revision,voice:'coral'})).json();
    assert.ok(p.segments[0].audioDuration>1,'pause narration can outlast its video window');
    assert.equal((await (await call(publicPath)).json()).segments[0].deliveryMode,'pause');
    const mixed=await auth(path+'/export/mp4');
    assert.equal(mixed.status,200,mixed.ok?undefined:await mixed.text());
    assert.equal(mixed.headers.get('content-type'),'video/mp4');
    const mixedFile=join(directory,'paused-export.mp4');
    await writeFile(mixedFile,Buffer.from(await mixed.arrayBuffer()));
    const exported=await probe(mixedFile);
    assert.ok(Math.abs(Number(exported.format.duration)-p.duration-p.segments[0].audioDuration)<.15);
    assert.deepEqual(exported.streams.map(stream=>stream.codec_type),['video','audio']);
    assert.equal((await auth(path+'/export/wav')).status,400);
    assert.equal((await auth(path+'/export/txt')).status,200);
    assert.equal((await auth(path+'/share','DELETE')).status,200);
    assert.equal((await call(publicPath)).status,404);
    assert.equal((await auth('/projects/'+uploadedId,'DELETE')).status,200);
    assert.equal((await auth('/projects/'+uploadedId)).status,404);
  } finally {
    if(server.exitCode===null && server.signalCode===null) {
      const exited=once(server,'exit');server.kill();await exited;
    }
    await rm(directory,{force:true,recursive:true});
  }
});
