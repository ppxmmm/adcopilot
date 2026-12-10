import {audible,CHICKEN_DEMO_ID,clock,editSegment,published,validateSegment} from '../../shared/domain.js';

export const chickenDemoPath='/projects/'+CHICKEN_DEMO_ID;
const storageKey='ad-copilot:'+CHICKEN_DEMO_ID+':v2';

function storedDemo() {
  try {return JSON.parse(localStorage.getItem(storageKey));}
  catch {return null;}
}

function saveDemo(project) {
  localStorage.setItem(storageKey,JSON.stringify(project));
  return project;
}

function saveSegments(project,segments) {
  return saveDemo({...project,segments:segments.sort((a,b)=>a.startTime-b.startTime)
    .map(cue=>({...cue,canGenerateAudio:project.drafts.some(draft=>draft.descriptionText===cue.descriptionText)}))});
}

function updateCue(project,segment,operation,input) {
  if(!input||input.revision!==segment.revision)throw new Error('คำบรรยายเปลี่ยนแล้ว กรุณาโหลดใหม่');
  if(operation==='tts'){
    if(segment.status!=='approved')throw new Error('อนุมัติคำบรรยายก่อนสร้างเสียง');
    const preset=project.drafts.find(cue=>cue.descriptionText===segment.descriptionText);
    if(!preset)throw new Error('เสียงเดโมใช้ได้กับข้อความตัวอย่างเดิม');
    if(segment.deliveryMode!=='pause'&&preset.audioDuration>segment.endTime-segment.startTime)
      throw new Error('เสียงยาว '+preset.audioDuration.toFixed(1)+' วินาที กรุณาขยายช่วงเวลา');
    return {...segment,audioPath:preset.audioPath,audioDuration:preset.audioDuration};
  }
  if(operation==='approve')return segment.status==='approved'?segment:{...segment,status:'approved',revision:segment.revision+1};
  if(operation==='draft')return {...segment,status:'draft',audioPath:null,audioDuration:null,revision:segment.revision+1};
  const next=editSegment(segment,validateSegment(input,project.duration,project.segments.filter(cue=>cue.id!==segment.id)));
  return next===segment?segment:{...next,revision:segment.revision+1};
}

export async function chickenDemoApi(path,method,input,fetchProject) {
  const project=storedDemo()??saveDemo({...await fetchProject(),segments:[],markers:[],canDraft:true});
  const [action,id,operation]=path.slice(chickenDemoPath.length+1).split('/');
  if(!action&&method==='GET')return project;
  if(!action&&method==='DELETE'){
    localStorage.removeItem(storageKey);
    return {ok:true};
  }
  if(action==='markers'&&['POST','DELETE'].includes(method)){
    if(!Number.isFinite(input?.time)||input.time<0||input.time>project.duration)throw new Error('เลือกเวลาภายในวิดีโอ');
    const time=Math.min(project.duration,Math.round(input.time*10)/10);
    const markers=method==='POST'?[...new Set([...project.markers,time])]:project.markers.filter(marker=>marker!==time);
    saveDemo({...project,markers:markers.sort((a,b)=>a-b)});
    return {markers};
  }
  let segments=project.segments;
  if(action==='draft-ai'&&method==='POST'){
    if(!project.canDraft)return project;
    const drafts=project.drafts
      .filter(cue=>!segments.some(segment=>cue.startTime<segment.endTime&&cue.endTime>segment.startTime))
      .map(({index,startTime,endTime,descriptionText})=>({
        id:'cue-'+index,startTime,endTime,descriptionText,status:'draft',source:'demo-ai',deliveryMode:'inline',revision:0
      }));
    return saveSegments({...project,canDraft:false},[...segments,...drafts]);
  }
  if(action!=='segments')throw new Error('ไม่พบรายการเดโม');
  const current=segments.find(cue=>cue.id===id);
  if(method==='POST'&&!id){
    const cue=validateSegment(input,project.duration,segments);
    segments=[...segments,{...cue,id:crypto.randomUUID(),status:'review',source:'human',revision:0}];
  }else if(method==='DELETE'&&current){
    segments=segments.filter(cue=>cue.id!==id);
  }else if(current&&((method==='PATCH'&&!operation)||(method==='POST'&&['draft','approve','tts'].includes(operation)))){
    const next=updateCue(project,current,operation,input);
    segments=segments.map(cue=>cue.id===id?next:cue);
  }else throw new Error('ไม่พบคำบรรยาย');
  return saveSegments(project,segments);
}

export function downloadChickenDemo(project,format) {
  if(format==='mp4'||format==='wav'){
    const cues=audible(project.segments).map(({audioPath,startTime,endTime})=>({
      index:project.drafts.find(cue=>cue.audioPath===audioPath)?.index,startTime,endTime
    }));
    return fetch('/api'+chickenDemoPath+'/render/'+format,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cues})
    });
  }
  const cues=published(project.segments).map(({startTime,endTime,descriptionText})=>({startTime,endTime,descriptionText}));
  const text=format==='json'?JSON.stringify(cues,null,2):cues.map(cue=>clock(cue.startTime,true)+'–'+clock(cue.endTime,true)+'  '+cue.descriptionText).join('\n');
  return new Response(text);
}
