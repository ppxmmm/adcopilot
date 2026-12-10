import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {stat, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {analyze, ff, findCandidates, inspectSignals, probe} from './media.js';
import {narrate, ttsMode, visionEnabled, voices} from './providers.js';
import {coverInfo,saveCover} from './cover.js';
import {audible, CHICKEN_DEMO_ID, clock, editSegment, published, validateSegment} from '../shared/domain.js';

const base = resolve(process.env.DATA_DIR || 'data');
const here = fileURLToPath(new URL('.',import.meta.url));
const sample = join(here,'demo');
const limit = 200 * 1024 * 1024;
mkdirSync(base,{recursive:true});
const db = new DatabaseSync(join(base,'projects.sqlite'));
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
for (const migration of ['001','002','003','004']) db.exec(readFileSync(join(here,'migrations',migration+'.sql'),'utf8'));
if(!db.prepare('PRAGMA table_info(segments)').all().some(column=>column.name==='deliveryMode'))
  db.exec("ALTER TABLE segments ADD COLUMN deliveryMode TEXT NOT NULL DEFAULT 'inline' CHECK(deliveryMode IN ('inline','pause'))");
if(!db.prepare('PRAGMA table_info(projects)').all().some(column=>column.name==='demoRevision'))
  db.exec('ALTER TABLE projects ADD COLUMN demoRevision INTEGER NOT NULL DEFAULT 1');
db.exec("UPDATE jobs SET status='failed',errorMessage='เซิร์ฟเวอร์เริ่มใหม่ โปรดลองอีกครั้ง' WHERE status='processing'; UPDATE projects SET status='failed' WHERE status='processing';");
const one = (sql,...args) => db.prepare(sql).get(...args);
const all = (sql,...args) => db.prepare(sql).all(...args);
const run = (sql,...args) => db.prepare(sql).run(...args);
const folder = id => join(base,id);
const segments = id => all('SELECT * FROM segments WHERE projectId=? ORDER BY startTime',id);
const markers = id => all('SELECT time FROM timeline_markers WHERE projectId=? ORDER BY time',id).map(row=>row.time);
const insert = (id,s,source,status='draft') => run('INSERT INTO segments(id,projectId,startTime,endTime,descriptionText,status,source,deliveryMode) VALUES(?,?,?,?,?,?,?,?)',randomUUID(),id,s.startTime,s.endTime,s.descriptionText,status,source,s.deliveryMode??'inline');
const fail = (message,status=400) => Object.assign(new Error(message),{status});
const stages = new Set();
const ttsJobs = new Set();
const coverJobs = new Set();
const demoSignals = JSON.parse(readFileSync(join(sample,'diagnostics.json'),'utf8'));
const demoCue = [
  [12,16,'นักเรียนเดินเข้าห้องเรียนที่ว่างเปล่า'],
  [31,34,'เธอหยิบสมุดเก่าจากลิ้นชัก'],
  [52,58,'ข้อความบนกระดานดำ: พรุ่งนี้สอบ']
];
const chicken = {
  video:'Chicken.MP4',
  poster:'chicken/poster.jpg',
  duration:97.566667,
  cues:JSON.parse(readFileSync(join(sample,'chicken/cues.json'),'utf8')),
  diagnostics:JSON.parse(readFileSync(join(sample,'chicken/diagnostics.json'),'utf8'))
};
const chickenStory = {
  revision:2,
  cues:JSON.parse(readFileSync(join(sample,'chicken/story/cues.json'),'utf8')),
  audioPrefix:'chicken/story/cue-',
  durations:JSON.parse(readFileSync(join(sample,'chicken/story/audio-durations.json'),'utf8'))
};
const demoProject = {
  id:CHICKEN_DEMO_ID, title:'Chicken · เรื่องเล่าของโซ่อาหาร',
  description:'ฟังว่าอาหารและพลังงานส่งต่อจากต้นไม้ไปถึงเหยี่ยวอย่างไร',
  videoPath:chicken.video, duration:chicken.duration, status:'ready', mode:'chicken',
  demoRevision:chickenStory.revision, demoLocal:true, diagnostics:chicken.diagnostics, voices, tts:'sample'
};
const demoDrafts = chickenStory.cues.map(([startTime,endTime,descriptionText],index)=>({
  index, startTime, endTime, descriptionText, audioDuration:chickenStory.durations[index], audioPath:'cue-'+index+'.mp3'
}));
let demoExports = 0;
const samples = {
  sample:{poster:'classroom.jpg', diagnostics:demoSignals, cues:demoCue, audioPrefix:'cue-'},
  chicken:{...chicken, audioPrefix:'chicken/cue-'}
};
function projectMedia(p, kind) {
  const preset = samples[p.mode];
  return join(preset?sample:folder(p.id),kind==='video'?p.videoPath:preset?.poster||'poster.jpg');
}
function projectPreset(p) {
  if(p.mode==='chicken'&&p.demoRevision===chickenStory.revision)return chickenStory;
  return samples[p.mode];
}
function presetAudio(p, segment) {
  const preset = projectPreset(p);
  const index = preset?.cues.findIndex(([, ,text])=>text===segment.descriptionText) ?? -1;
  return index<0?null:join(sample,preset.audioPrefix+index+'.mp3');
}
function projectAudio(p, segment) {
  return (p.mode==='chicken'&&presetAudio(p,segment)) || join(folder(p.id),segment.audioPath);
}
function createDemo(user) {
  const current = one("SELECT id FROM projects WHERE ownerId=? AND mode='sample'",user);
  if (current) return current.id;
  const id = randomUUID();
  run("INSERT INTO projects(id,ownerId,title,description,videoPath,duration,status,mode) VALUES(?,?,?,?,?,60,'ready','sample')",id,user,'ห้องเรียนหลังเลิกเรียน','ภาพยนตร์สั้นตัวอย่างสำหรับทดลองตรวจและอนุมัติเสียงบรรยาย','classroom.mp4');
  for (const [index,[startTime,endTime,descriptionText]] of demoCue.entries())
    insert(id,{startTime,endTime,descriptionText},'demo',index===2?'review':'draft');
  return id;
}
function createChickenDemo(user) {
  const current = one("SELECT id FROM projects WHERE ownerId=? AND mode='chicken' AND demoRevision=?",user,chickenStory.revision);
  if (current) return current.id;
  const id = randomUUID();
  run("INSERT INTO projects(id,ownerId,title,description,videoPath,duration,status,mode,demoRevision) VALUES(?,?,?,?,?,?,'ready','chicken',?)",
    id,user,demoProject.title,demoProject.description,chicken.video,chicken.duration,chickenStory.revision);
  return id;
}
function draftChicken(p) {
  if (one('SELECT projectId FROM jobs WHERE projectId=?',p.id)) return;
  const occupied = segments(p.id);
  db.exec('BEGIN');
  try {
    for (const [startTime,endTime,descriptionText] of projectPreset(p).cues) {
      if (occupied.some(s=>startTime<s.endTime&&endTime>s.startTime)) continue;
      insert(p.id,{startTime,endTime,descriptionText},'demo-ai');
    }
    run("INSERT INTO jobs VALUES(?,'ready','done',100,NULL)",p.id);
    db.exec('COMMIT');
  } catch (error) {db.exec('ROLLBACK');throw error;}
}
function processProject(project,{draftOnly=false}={}) {
  if (stages.has(project.id)) return;
  const {id,mode} = project;
  stages.add(id);
  if(!draftOnly)run("UPDATE projects SET status='processing',updatedAt=CURRENT_TIMESTAMP WHERE id=?",id);
  run("INSERT INTO jobs VALUES(?,'processing','extract',15,NULL) ON CONFLICT(projectId) DO UPDATE SET status='processing',stage='extract',progress=15,errorMessage=NULL",id);
  void (async () => {
    try {
      const original = join(folder(id),'upload');
      const output = join(folder(id),'video.mp4');
      const ready = one('SELECT videoPath FROM projects WHERE id=?',id).videoPath === 'video.mp4';
      if (!ready) {
        await ff(['-i',original,'-map','0:v:0','-map','0:a:0?','-vf','scale=min(1280\\,iw):-2','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',output]);
        const duration = Number((await probe(output)).format.duration);
        run("UPDATE projects SET videoPath='video.mp4',duration=? WHERE id=?",duration,id);
        await rm(original,{force:true});
      }
      const prepared = one('SELECT * FROM projects WHERE id=?',id);
      if(!draftOnly)await ff(['-ss','0','-i',output,'-frames:v','1','-vf','scale=480:-2',join(folder(id),'poster.jpg')]);
      const stage = (step,progress) => run('UPDATE jobs SET stage=?,progress=? WHERE projectId=?',step,progress,id);
      stage('signals',30);
      const signals = await inspectSignals(output,prepared.duration);
      const {drafts,candidates} = draftOnly || mode === 'ai'
        ? await analyze(prepared,folder(id),signals.cuts,stage,segments(id))
        : {drafts:[],candidates:await findCandidates(output,prepared.duration,signals.cuts)};
      db.exec('BEGIN');
      try {
        const occupied=segments(id);
        for(const draft of drafts) {
          if(occupied.some(s=>draft.startTime<s.endTime&&draft.endTime>s.startTime))continue;
          insert(id,draft,'ai');
          occupied.push(draft);
        }
        run('INSERT OR REPLACE INTO diagnostics(projectId,media) VALUES(?,?)',id,JSON.stringify({...signals,candidates}));
        run("UPDATE jobs SET status='ready',stage='done',progress=100 WHERE projectId=?",id);
        run("UPDATE projects SET status='ready',mode=?,updatedAt=CURRENT_TIMESTAMP WHERE id=?",draftOnly?'ai':mode,id);
        db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
    } catch (error) {
      console.error('Processing failed:',error.message.slice(-1200));
      run("UPDATE jobs SET status='failed',errorMessage=? WHERE projectId=?",error.code ? 'ประมวลผลไฟล์ไม่สำเร็จ ตรวจสอบ FFmpeg และการตั้งค่า VAD' : error.message,id);
      if(!draftOnly)run("UPDATE projects SET status='failed' WHERE id=?",id);
    } finally {
      await Promise.all(['analysis.wav','frame-0.jpg','frame-1.jpg'].map(file => rm(join(folder(id),file),{force:true}).catch(console.error)));
      stages.delete(id);
    }
  })();
}
async function jsonBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 32_768) throw fail('ข้อมูลยาวเกินกำหนด',413);
  }
  try {
    const value=JSON.parse(raw);
    if (!value || typeof value!=='object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw fail('ข้อมูลไม่ถูกต้อง'); }
}
function json(res,data,status=200) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
const types = {js:'text/javascript',css:'text/css',html:'text/html',mp4:'video/mp4',jpg:'image/jpeg',mp3:'audio/mpeg',wav:'audio/wav',woff2:'font/woff2'};
async function sendFile(req,res,path,{download,privateFile=false}={}) {
  const info = await stat(path).catch(()=>null);
  if (!info?.isFile()) throw fail('ไม่พบไฟล์',404);
  const type = types[path.split('.').at(-1).toLowerCase()] || 'application/octet-stream';
  const headers = {'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':privateFile?'private, no-store':'public, max-age=300'};
  if (download) headers['Content-Disposition'] = 'attachment; filename="' + download + '"';
  let start = 0, end = info.size - 1;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : Math.max(0,info.size-Number(m[2]));
      end = m[1] && m[2] ? Math.min(end,Number(m[2])) : end;
    } else start = info.size;
    if (start >= info.size || end < start) {
      res.writeHead(416,{'Content-Range':'bytes */' + info.size});res.end();return;
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
  }
  headers['Content-Length'] = end-start+1;
  res.writeHead(range?206:200,headers);
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(path,{start,end}),res);
}
function identity(req,res) {
  const token = /(?:^|;\s*)ad_session=([\da-f-]{36})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (token && one('SELECT id FROM users WHERE id=?',token)) return token;
  const id = randomUUID();
  run("INSERT INTO users(id,name,role) VALUES(?,'ผู้ตรวจทาน','owner')",id);
  res.setHeader('Set-Cookie','ad_session='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000'+(process.env.SECURE_COOKIE==='1'?'; Secure':''));
  return id;
}
function details(p) {
  const recorded = one('SELECT media FROM diagnostics WHERE projectId=?',p.id);
  const preset = samples[p.mode];
  const diagnostics = preset?.diagnostics ?? (recorded ? JSON.parse(recorded.media) : {levels:[],cuts:[]});
  const job = one('SELECT * FROM jobs WHERE projectId=?',p.id);
  const tts = ttsMode();
  const items = segments(p.id);
  return {...p,diagnostics,canDraft:p.mode==='chicken'?!job:!preset&&visionEnabled(),
    segments:p.mode==='chicken'?items.map(s=>({...s,canGenerateAudio:tts!=='sample'||Boolean(presetAudio(p,s))})):items,
    markers:markers(p.id),job,share:one('SELECT token FROM shares WHERE projectId=?',p.id)?.token,tts,voices};
}
async function upload(req,user,url) {
  const title = (url.searchParams.get('title') || '').trim();
  const description = (url.searchParams.get('description') || '').trim();
  const extension = url.searchParams.get('name')?.split('.').at(-1)?.toLowerCase();
  if (!title || title.length > 120 || description.length > 1000 || url.searchParams.get('rights') !== '1') throw fail('ตรวจสอบชื่อโครงการและยืนยันสิทธิ์การใช้งาน');
  if (!['mp4','mov','webm'].includes(extension)) throw fail('รองรับเฉพาะ MP4, MOV และ WebM');
  if (Number(req.headers['content-length']) > limit) throw fail('ไฟล์มีขนาดเกิน 200 MB',413);
  const id = randomUUID();
  mkdirSync(folder(id));
  const file = join(folder(id),'upload');
  let size = 0;
  let data;
  try {
    await pipeline(req,new Transform({transform(chunk,_,next) {
      size += chunk.length;
      next(size > limit ? fail('ไฟล์มีขนาดเกิน 200 MB',413) : null,chunk);
    }}),createWriteStream(file));
    data = await probe(file).catch(()=>null);
    const duration = Number(data?.format?.duration);
    if (!data?.streams?.some(s=>s.codec_type==='video') || !/(^|,)(mov|mp4|webm)(,|$)/.test(data?.format?.format_name || '') || !Number.isFinite(duration) || duration <= 0 || duration > 600)
      throw fail('เลือกไฟล์วิดีโอที่เปิดได้และยาวไม่เกิน 10 นาที');
    const mode = visionEnabled()?'ai':'demo';
    run("INSERT INTO projects(id,ownerId,title,description,videoPath,duration,status,mode) VALUES(?,?,?,?,?,?,'processing',?)",id,user,title,description,'upload',duration,mode);
  } catch (error) {await rm(folder(id),{recursive:true,force:true});throw error;}
  processProject(one('SELECT * FROM projects WHERE id=?',id));
  return {id};
}
async function makeAudio(p,s,voice,user) {
  if (s.status !== 'approved') throw fail('อนุมัติคำบรรยายก่อนสร้างเสียง');
  if (!voices.includes(voice)) throw fail('เสียงที่เลือกไม่ถูกต้อง');
  if (ttsJobs.has(s.id)) throw fail('กำลังสร้างเสียงสำหรับช่วงนี้',409);
  mkdirSync(folder(p.id),{recursive:true});
  const filename = randomUUID()+'.mp3';
  const output = join(folder(p.id),filename);
  const preset = presetAudio(p,s);
  if (p.mode==='chicken'&&!preset&&ttsMode()==='sample') throw fail('เสียงเดโมใช้ได้กับข้อความตัวอย่างเดิม');
  ttsJobs.add(s.id);
  let saved = false;
  try {
    if (preset && (ttsMode() !== 'cloud' || p.mode==='chicken')) {
      await ff(['-i',preset,'-c','copy',output]);
    } else {
      await narrate(s.descriptionText,voice,output);
    }
    const duration = Number((await probe(output)).format.duration);
    if (!Number.isFinite(duration) || duration <= 0) throw fail('อ่านระยะเวลาของเสียงไม่ได้');
    if (s.deliveryMode!=='pause' && duration > s.endTime-s.startTime) throw fail('เสียงยาว '+duration.toFixed(1)+' วินาที กรุณาย่อคำบรรยาย ขยายช่วงเวลา หรือเลือกหยุดภาพเพื่อบรรยาย');
    const changed = run("UPDATE segments SET audioPath=?,audioDuration=?,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND revision=? AND status='approved' AND approvedBy=?",filename,duration,s.id,s.revision,user);
    if (!changed.changes) throw fail('คำบรรยายเปลี่ยนระหว่างสร้างเสียง กรุณาลองใหม่',409);
    saved = true;
    if (s.audioPath) await rm(join(folder(p.id),s.audioPath),{force:true});
  } finally {
    ttsJobs.delete(s.id);
    await rm(output+'.aiff',{force:true});
    if (!saved) await rm(output,{force:true});
  }
}
async function exportMedia(req,res,p,kind,list=audible(segments(p.id))) {
  if(list.some(s=>s.deliveryMode==='pause'))throw fail('ใช้ลิงก์ผู้ชมเพื่อเล่นช่วงหยุดภาพพร้อมเสียงบรรยาย');
  if (!list.length) throw fail('ต้องมีเสียงที่สร้างจากคำบรรยายที่อนุมัติแล้ว');
  const dir = p.demoLocal?tmpdir():folder(p.id);
  const out = join(dir,randomUUID()+'.'+(kind==='wav'?'wav':'mp4'));
  const input = projectMedia(p,'video');
  const audio = kind==='mp4' && (await probe(input)).streams.some(s=>s.codec_type==='audio');
  const inputs = list.flatMap(s=>['-i',projectAudio(p,s)]);
  const offset = kind==='mp4'?1:0;
  // Read the program audio separately so copied video packets cannot block the delayed audio mixer.
  const programInputs = [...(offset?['-i',input]:[]),...(audio?['-i',input]:[])];
  const filters = list.map((s,i)=>'['+(i+offset+Number(audio))+':a]aformat=sample_rates=48000:channel_layouts=stereo,adelay='+Math.round(s.startTime*1000)+':all=1[a'+i+']');
  if (audio) {
    const ducked = list.map(s=>'between(t\\,'+s.startTime+'\\,'+Math.min(s.endTime,s.startTime+s.audioDuration)+')').join('+');
    const [duckedGain, bedGain] = p.mode==='chicken'?[p.demoRevision===chickenStory.revision?0.055:0.1,0.75]:[0.25,1];
    filters.push("[1:a]volume='if("+ducked+"\\,"+duckedGain+"\\,"+bedGain+")':eval=frame[bed]");
  }
  const sources = list.map((_,i)=>'[a'+i+']').join('')+(audio?'[bed]':'');
  const limiter = p.mode==='chicken'?'aresample=192000,alimiter=limit=0.72:level=0:latency=1,aresample=48000':'alimiter=limit=0.95';
  filters.push(sources+'amix=inputs='+(list.length+Number(audio))+':normalize=0:duration=longest,'+limiter+',apad,atrim=duration='+p.duration+'[out]');
  try {
    const mp4Options = ['-map','0:v:0','-c:v','copy','-c:a','aac',...(p.mode==='chicken'?['-b:a',p.demoLocal?'72k':'192k']:[]),'-movflags','+faststart'];
    const wavOptions = p.demoLocal?['-ac','1','-ar','16000']:[];
    await ff([...programInputs,...inputs,'-filter_complex',filters.join(';'),...(offset?mp4Options:wavOptions),'-map','[out]',out]);
    if (!p.demoLocal) {
      const now = audible(segments(p.id));
      if (now.length !== list.length || list.some(s=>!now.some(n=>n.id===s.id&&n.audioPath===s.audioPath))) throw fail('คำบรรยายเปลี่ยนระหว่างส่งออก กรุณาลองใหม่',409);
    }
    await sendFile(req,res,out,{download:'ad-'+(offset?'mixed':'track')+'.'+kind,privateFile:true});
  } finally {await rm(out,{force:true});}
}
async function localDemo(req,res,url,action,segmentId) {
  const method = req.method;
  if (method==='GET'&&!action) return json(res,{...demoProject,drafts:demoDrafts});
  if (method==='GET'||method==='HEAD') {
    if (action==='video'||action==='poster') return sendFile(req,res,projectMedia(demoProject,action),{privateFile:true});
    if (action==='audio') {
      const cue = demoDrafts.find(s=>s.audioPath===url.searchParams.get('v'));
      if (cue) return sendFile(req,res,presetAudio(demoProject,cue),{privateFile:true});
    }
  }
  if (action==='render'&&method==='POST'&&['mp4','wav'].includes(segmentId)) {
    const {cues} = await jsonBody(req);
    if (!Array.isArray(cues)||!cues.length||cues.length>demoDrafts.length) throw fail('เลือกช่วงเสียงเดโมที่จะส่งออก');
    const list = [];
    for (const item of cues) {
      const cue = Number.isInteger(item?.index)?demoDrafts[item.index]:null;
      if (!cue) throw fail('ช่วงเสียงเดโมไม่ถูกต้อง');
      try {
        const segment = validateSegment({...cue,startTime:item.startTime,endTime:item.endTime},demoProject.duration,list);
        if (cue.audioDuration>segment.endTime-segment.startTime) throw new Error('เสียงบรรยายยาวเกินช่วงที่เลือก');
        list.push({...segment,audioDuration:cue.audioDuration});
      } catch(error) {throw fail(error.message);}
    }
    if (demoExports>=3) {
      res.setHeader('Retry-After','2');
      throw fail('กำลังส่งออกหลายไฟล์พร้อมกัน กรุณาลองอีกครั้ง',429);
    }
    demoExports++;
    try {return await exportMedia(req,res,demoProject,segmentId,list);}
    finally {demoExports--;}
  }
  throw fail('ไม่พบรายการเดโม',404);
}
async function route(req,res) {
  const url = new URL(req.url,'http://localhost');
  const path = url.pathname;
  const method = req.method;
  const thatOrigin = req.headers.origin;
  if (method !== 'GET' && method !== 'HEAD' && (req.headers['sec-fetch-site']==='cross-site' || (thatOrigin && new URL(thatOrigin).host !== req.headers.host)))
    throw fail('ไม่อนุญาตให้ส่งคำขอจากเว็บไซต์นี้',403);
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!path.startsWith('/api/')) throw fail('ไม่พบหน้า',404);
  const [, , , id, action, segmentId, subaction] = path.split('/');
  if (path.startsWith('/api/projects/')&&id===CHICKEN_DEMO_ID) return localDemo(req,res,url,action,segmentId);
  if (path.startsWith('/api/share/') && (method==='GET'||method==='HEAD')) {
    const [, , , token, action, segmentId] = path.split('/');
    const shared = one('SELECT p.* FROM shares s JOIN projects p ON p.id=s.projectId WHERE s.token=? AND p.status=\'ready\'',token);
    if (!shared) throw fail('ลิงก์นี้ไม่พร้อมใช้งาน',404);
    const allowed = audible(segments(shared.id));
    if (!action) return json(res,{title:shared.title,description:shared.description,duration:shared.duration,mode:shared.mode,demoRevision:shared.demoRevision,segments:allowed.map(({id,startTime,endTime,audioPath,audioDuration,status,deliveryMode})=>({id,startTime,endTime,audioPath,audioDuration,status,deliveryMode}))});
    if (action==='video'||action==='poster') {
      return sendFile(req,res,projectMedia(shared,action),{privateFile:true});
    }
    const cue=allowed.find(item=>item.id===segmentId);
    if (action==='audio' && cue && url.searchParams.get('v')===cue.audioPath) return sendFile(req,res,projectAudio(shared,cue),{privateFile:true});
    throw fail('ไม่พบไฟล์',404);
  }
  const user = identity(req,res);
  if (path==='/api/projects' && method==='GET') {
    const projects = all('SELECT p.*, (SELECT count(*) FROM segments WHERE projectId=p.id) total, (SELECT count(*) FROM segments WHERE projectId=p.id AND status=\'approved\') approved FROM projects p WHERE ownerId=? ORDER BY createdAt DESC',user);
    return json(res,{projects:projects.map(project=>({...project,...coverInfo(folder(project.id))})),mode:visionEnabled()?'ai':'demo'});
  }
  if (path==='/api/demo' && method==='POST') return json(res,{id:createDemo(user)});
  if (path==='/api/demo/chicken' && method==='POST') return json(res,{id:createChickenDemo(user)});
  if (path==='/api/upload' && method==='POST') return json(res,await upload(req,user,url),201);
  const p = path.startsWith('/api/projects/') && one('SELECT * FROM projects WHERE id=? AND ownerId=?',id,user);
  if (!p) throw fail('ไม่พบโครงการ',404);
  if (!action && method==='GET') return json(res,details(p));
  if (action==='markers' && !segmentId && p.status==='ready' && ['POST','DELETE'].includes(method)) {
    const {time}=await jsonBody(req)||{};
    if(!Number.isFinite(time)||time<0||time>p.duration)throw fail('เลือกเวลาภายในวิดีโอ');
    const timestamp=Math.min(p.duration,Math.round(time*10)/10);
    if(method==='POST')run('INSERT OR IGNORE INTO timeline_markers(projectId,time) SELECT id,? FROM projects WHERE id=?',timestamp,id);
    else run('DELETE FROM timeline_markers WHERE projectId=? AND time=?',id,timestamp);
    return json(res,{markers:markers(id)});
  }
  if (!action && method==='DELETE') {
    if (stages.has(id) || coverJobs.has(id) || segments(id).some(s=>ttsJobs.has(s.id))) throw fail('รอให้การประมวลผลเสร็จก่อนลบ',409);
    run('DELETE FROM projects WHERE id=?',id);
    await rm(folder(id),{recursive:true,force:true});
    return json(res,{ok:true});
  }
  if(action==='cover'&&!segmentId){
    const directory=folder(id);
    if(method==='GET'||method==='HEAD'){
      if(coverInfo(directory).hasCover)return sendFile(req,res,join(directory,'cover.jpg'),{privateFile:true});
      return sendFile(req,res,projectMedia(p,'poster'),{privateFile:true});
    }
    if(method==='POST'||method==='DELETE'){
      if(coverJobs.has(id))throw fail('กำลังบันทึกภาพปก กรุณาลองอีกครั้ง',409);
      coverJobs.add(id);
      try {
        if(method==='POST')return json(res,await saveCover(req,directory));
        await rm(join(directory,'cover.jpg'),{force:true});
        return json(res,coverInfo(directory));
      }finally{coverJobs.delete(id);}
    }
  }
  if (action==='share' && p.status==='ready' && ['POST','DELETE'].includes(method)) {
    if (method==='POST') run('INSERT OR IGNORE INTO shares(projectId,token) VALUES(?,?)',id,randomUUID());
    else run('DELETE FROM shares WHERE projectId=?',id);
    return json(res,details(p));
  }
  if(action==='draft-ai'&&method==='POST'){
    if(p.mode==='chicken'&&p.status==='ready'){
      draftChicken(p);
      return json(res,details(p));
    }
    const {consent}=await jsonBody(req);
    if(consent!==true)throw fail('ยืนยันการส่งเฟรมตัวอย่างเพื่อร่างคำบรรยายก่อนเริ่ม');
    if(!visionEnabled())throw fail('ยังไม่ได้เชื่อมบริการร่างคำบรรยาย AI',503);
    const current=one('SELECT * FROM projects WHERE id=? AND ownerId=?',id,user);
    if(!current||current.status!=='ready'||samples[current.mode]||stages.has(id))
      throw fail('โครงการนี้ยังไม่พร้อมสำหรับการร่างด้วย AI',409);
    processProject(current,{draftOnly:true});
    return json(res,details(current),202);
  }
  if (action==='retry' && method==='POST' && p.status==='failed') {
    if(p.mode==='ai'&&!visionEnabled())throw fail('เชื่อมบริการ AI แล้วลองอีกครั้ง',503);
    processProject(p);
    return json(res,details(p));
  }
  if ((action==='video' || action==='poster') && (method==='GET'||method==='HEAD') && p.videoPath !== 'upload') {
    return sendFile(req,res,projectMedia(p,action),{privateFile:true});
  }
  const s = segmentId && one('SELECT * FROM segments WHERE id=? AND projectId=?',segmentId,id);
  if (action==='audio' && (method==='GET'||method==='HEAD') && s && audible([s]).length && url.searchParams.get('v')===s.audioPath)
    return sendFile(req,res,projectAudio(p,s),{privateFile:true});
  if (action==='export' && method==='GET' && ['txt','json','wav','mp4'].includes(segmentId)) {
    if (['wav','mp4'].includes(segmentId)) return exportMedia(req,res,p,segmentId);
    const list = published(segments(id)).map(({startTime,endTime,descriptionText})=>({startTime,endTime,descriptionText}));
    res.writeHead(200,{'Content-Type':segmentId==='json'?'application/json; charset=utf-8':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="ad-script.'+segmentId+'"','Cache-Control':'no-store'});
    res.end(segmentId==='json'?JSON.stringify(list,null,2):list.map(s=>clock(s.startTime,true)+'–'+clock(s.endTime,true)+'  '+s.descriptionText).join('\n'));
    return;
  }
  if (action !== 'segments' || p.status!=='ready') throw fail('ไม่พบรายการ',404);
  if (!segmentId && method==='POST') {
    try {insert(id,validateSegment(await jsonBody(req),p.duration,segments(id)),'human','review');}
    catch(error) {throw fail(error.message);}
  } else if (s && method==='DELETE') {
    run('DELETE FROM segments WHERE id=?',s.id);
    if (s.audioPath) await rm(join(folder(id),s.audioPath),{force:true});
  } else if (s && method==='PATCH' && !subaction) {
    try {
      const input = await jsonBody(req);
      const current = one('SELECT * FROM segments WHERE id=? AND projectId=?',s.id,id);
      if (!current || input.revision !== current.revision) throw fail('คำบรรยายเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
      const updated = editSegment(current,validateSegment(input,p.duration,segments(id).filter(item=>item.id!==s.id)));
      if (updated !== current) {
        run("UPDATE segments SET startTime=?,endTime=?,descriptionText=?,deliveryMode=?,status='review',source='human',approvedBy=NULL,approvedAt=NULL,audioPath=NULL,audioDuration=NULL,revision=revision+1,updatedAt=CURRENT_TIMESTAMP WHERE id=?",updated.startTime,updated.endTime,updated.descriptionText,updated.deliveryMode,s.id);
        if (current.audioPath) await rm(join(folder(id),current.audioPath),{force:true});
      }
    } catch(error) {throw fail(error.message,error.status);}
  } else if (s && method==='POST' && ['approve','draft','tts'].includes(subaction)) {
    const input = await jsonBody(req);
    const current = one('SELECT * FROM segments WHERE id=? AND projectId=?',s.id,id);
    if (!current || current.revision!==input.revision) throw fail('คำบรรยายเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
    if (subaction==='tts') await makeAudio(p,current,input.voice,user);
    if (subaction==='approve' && current.status!=='approved') run("UPDATE segments SET status='approved',approvedBy=?,approvedAt=CURRENT_TIMESTAMP,updatedAt=CURRENT_TIMESTAMP,revision=revision+1 WHERE id=?",user,s.id);
    if (subaction==='draft') {
      run("UPDATE segments SET status='draft',approvedBy=NULL,approvedAt=NULL,audioPath=NULL,audioDuration=NULL,updatedAt=CURRENT_TIMESTAMP,revision=revision+1 WHERE id=?",s.id);
      if (current.audioPath) await rm(join(folder(id),current.audioPath),{force:true});
    }
  } else throw fail('ไม่พบคำบรรยาย',404);
  run('UPDATE projects SET updatedAt=CURRENT_TIMESTAMP WHERE id=?',id);
  return json(res,details(p));
}
const server = createServer((req,res)=>route(req,res).catch(error=>{
  if (res.headersSent || res.destroyed) {res.destroy();return;}
  if (!error.status) console.error(error.message);
  json(res,{error:error.status?error.message:'ดำเนินการไม่สำเร็จ กรุณาตรวจสอบการตั้งค่าหรือลองใหม่'},error.status||500);
}));
server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('AD Copilot listening on port '+server.address().port));
