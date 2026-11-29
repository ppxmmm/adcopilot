'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {api} from '../lib/api.js';
import {Icon,Notice,PageTitle,Shell,Stages} from './Ui.jsx';
import Projects from './Projects.jsx';
import Upload from './Upload.jsx';
import Editor from './Editor.jsx';
import Delivery,{Playback} from './Delivery.jsx';

const labels={extract:'กำลังเตรียมไฟล์วิดีโอ',signals:'กำลังมองหาช่วงที่เหมาะ',audio:'กำลังหาจังหวะระหว่างเสียงพูด',scenes:'กำลังเลือกภาพสำคัญ',drafts:'กำลังร่างคำบรรยายภาษาไทย'};

export default function Workspace({view,id}) {
  const router=useRouter();
  const [value,setValue]=useState(null);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [restarting,setRestarting]=useState(false);
  const path=view==='watch'?'/share/'+id:id?'/projects/'+id:'/projects';
  useEffect(()=>{
    const controller=new AbortController();
    let timer;
    async function load() {
      try{
        const result=await api(path,'GET',undefined,controller.signal);
        if(controller.signal.aborted)return;
        setValue(result);setError('');
        if(result.status==='processing'||(view==='processing'&&result.status==='failed')){
          if(result.status==='processing') timer=setTimeout(load,1200);
        }else if(view==='processing'&&result.status==='ready')router.replace('/review/'+id);
      }catch(err){if(!controller.signal.aborted)setError(err.message);}
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[path,view,id,retry,router]);
  async function restart() {
    setRestarting(true);
    try{
      const result=await api(path+'/retry','POST');
      setValue(result);setRetry(n=>n+1);
    }catch(err){setError(err.message);}
    finally{setRestarting(false);}
  }
  if(view==='new'&&!error&&!value)return <Shell><div className="new-bench is-loading" aria-busy="true"><section className="new-bench-main"><div className="story-container new-bench-grid"><div className="new-aperture" aria-hidden="true"/><div className="new-desk"><h1>สร้างโครงการใหม่</h1></div></div></section></div></Shell>;
  if(view==='projects'&&!error&&!value)return <Shell><div className="projects-story is-loading"><section className="projects-open"><div className="story-container"><h1>โครงการของฉัน</h1></div></section></div></Shell>;
  if(error||!value)return <Shell><div className="container page narrow"><PageTitle title={error?'เปิดหน้าไม่ได้':'กำลังโหลด…'}/>
    <Notice message={error} error/>{error&&<><button type="button" className="button secondary" onClick={()=>{setError('');setRetry(n=>n+1);}}>ลองอีกครั้ง</button> <Link className="text-link" href="/projects">กลับไปที่โครงการ</Link></>}
  </div></Shell>;
  if(view==='projects')return <Projects projects={value.projects}/>;
  if(view==='new')return <Upload mode={value.mode} visionProvider={value.visionProvider}/>;
  if(view==='watch')return <Playback initial={value} token={id}/>;
  if(value.status!=='ready'||view==='processing'){
    const failed=value.status==='failed';
    return <Shell><div className="container page upload-page"><Stages active="upload"/><PageTitle title={value.title}/>
      <section className={'processing-state'+(failed?'':' is-processing')}>
        <span className="drop-icon"><Icon name="wave" size={26}/></span>
        <h2>{failed?'เตรียมวิดีโอไม่สำเร็จ':value.mode==='ai'?'กำลังวิเคราะห์วิดีโอ':'กำลังเตรียมวิดีโอ'}</h2>
        <progress aria-label="ความคืบหน้าการวิเคราะห์" max="100" value={value.job?.progress||0}/>
        <p role="status">{failed?value.job?.errorMessage:labels[value.job?.stage]||'กำลังเปิดโครงการ'}</p>
        {failed&&<button className="button primary" type="button" disabled={restarting} onClick={restart}>ลองอีกครั้ง</button>}
      </section>
    </div></Shell>;
  }
  if(view==='export')return <Delivery initial={value}/>;
  if(view==='play')return <Playback initial={value}/>;
  return <Editor initial={value}/>;
}
