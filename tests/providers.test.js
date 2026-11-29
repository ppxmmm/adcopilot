import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {describe,narrate,ttsMode,visionProvider,voices} from '../backend/providers.js';

function environment(t,values) {
  const previous = new Map();
  for (const [key,value] of Object.entries(values)) {
    previous.set(key,process.env[key]);
    process.env[key] = value;
  }
  t.after(()=>{
    for (const [key,value] of previous) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  });
}

test('Ollama receives ordered images and returns a Thai draft',async t=>{
  environment(t,{DEMO_MODE:'0',OLLAMA_URL:'http://127.0.0.1:11434',OLLAMA_MODEL:'gemma3:4b'});
  const frames = ['backend/demo/classroom.jpg','frontend/public/hero-daylight.jpg'];
  const encoded = await Promise.all(frames.map(frame=>readFile(frame,'base64')));
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(String(url),'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(options.body);
    assert.equal(body.model,'gemma3:4b');
    assert.equal(body.stream,false);
    assert.deepEqual(body.messages[1].images,encoded);
    assert.match(body.messages[1].content,/3\.5/);
    assert.deepEqual(body.format.required,['description']);
    return Response.json({message:{content:'{"description":"นักเรียนถือสมุด"}'}});
  });
  assert.equal(visionProvider(),'ollama');
  assert.equal(await describe(frames,3.5),'นักเรียนถือสมุด');
});

test('Azure Speech escapes narration in Thai SSML and writes the returned MP3',async t=>{
  environment(t,{AZURE_SPEECH_REGION:'southeastasia',AZURE_SPEECH_KEY:'unit-test-value'});
  const audio = await readFile('backend/demo/cue-0.mp3');
  const directory = await mkdtemp(join(tmpdir(),'ad-speech-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const output = join(directory,'narration.mp3');
  const voice = 'th-TH-PremwadeeNeural';
  const request = t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
    assert.equal(options.headers['Ocp-Apim-Subscription-Key'],'unit-test-value');
    assert.equal(options.headers['X-Microsoft-OutputFormat'],'audio-24khz-48kbitrate-mono-mp3');
    assert.ok(options.body.includes('<voice name="'+voice+'">ห้อง &lt;ก&gt; &amp; &quot;ข&quot;</voice>'));
    return new Response(audio);
  });
  assert.equal(ttsMode(),'azure');
  assert.ok(voices().includes(voice));
  await assert.rejects(narrate('สวัสดี','coral',output));
  assert.equal(request.mock.callCount(),0);
  await narrate('ห้อง <ก> & "ข"',voice,output);
  assert.deepEqual(await readFile(output),audio);
  request.mock.mockImplementationOnce(async()=>new Response(null,{status:429}));
  await assert.rejects(narrate('ทดสอบโควตา',voice,output),{status:429});
});
