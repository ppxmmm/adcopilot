'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {CHICKEN_DEMO_ID} from '../../shared/domain.js';
import {api} from '../lib/api.js';
import {acceptedVideo,fileError,rememberUpload} from '../lib/upload.js';
import {Icon,Notice,Shell} from './Ui.jsx';
import Welcome from './Welcome.jsx';

const layers=[
  ['Video','เฟรมวิดีโอ','เริ่มจากวิดีโอของคุณ ระบบมองหาภาพสำคัญและช่วงว่างระหว่างเสียงพูด','film'],
  ['Visual understanding','เข้าใจภาพ','แยกสิ่งที่ควรเล่า เช่น การกระทำ ฉาก หรือข้อความที่ผู้ชมได้ยินจากเสียงต้นฉบับไม่ได้','sparkle'],
  ['Thai description','ร่างภาษาไทย','นักเรียนเดินเข้าห้องเรียนที่ว่างเปล่า','edit'],
  ['Audio','เสียงบรรยาย','หลังตรวจทานและอนุมัติแล้ว จึงสร้างเสียงและวางลงในช่วงเวลาที่ตรงกับวิดีโอ','headphones']
];

function SignalBridge({tone=''}) {
  return <div className={'signal-bridge '+tone} aria-hidden="true" data-reveal>
    <span/><span/><span/><i className="signal-reel"/>
  </div>;
}
function MovingLetters({text,start=0}) {
  return [...text].map((char,index)=><span key={start+index} className="hero-letter" style={{'--i':start+index}}>{char===' '?'\u00A0':char}</span>);
}

export default function Landing() {
  const router=useRouter();
  const input=useRef(null);
  const hero=useRef(null);
  const [active,setActive]=useState(0);
  const [motionReady,setMotionReady]=useState(false);
  const [drag,setDrag]=useState(false);
  const [error,setError]=useState('');
  const [opening,setOpening]=useState(false);
  useEffect(()=>{
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
    const stage=hero.current;
    const bridges=[...document.querySelectorAll('.marketing .signal-bridge')];
    let observer;
    let frame=0;
    function updateDrift() {
      frame=0;
      const bounds=stage.getBoundingClientRect();
      const progress=Math.max(0,Math.min(1,-bounds.top/Math.max(bounds.height,1)));
      stage.style.setProperty('--film-drift',progress*64+'px');
      const viewport=window.innerHeight;
      for(const bridge of bridges){
        const travel=Math.max(0,Math.min(1,1-bridge.getBoundingClientRect().top/viewport));
        bridge.style.setProperty('--reel-turn',travel*1.5+'turn');
      }
    }
    function requestDrift() {
      if(!frame)frame=window.requestAnimationFrame(updateDrift);
    }
    function disableMotion() {
      observer?.disconnect();
      window.removeEventListener('scroll',requestDrift);
      window.removeEventListener('resize',requestDrift);
      if(frame)window.cancelAnimationFrame(frame);
      frame=0;
      stage.style.removeProperty('--film-drift');
      for(const bridge of bridges)bridge.style.removeProperty('--reel-turn');
    }
    function configureMotion() {
      disableMotion();
      if(preference.matches)return;
      window.addEventListener('scroll',requestDrift,{passive:true});
      window.addEventListener('resize',requestDrift);
      updateDrift();
      if(!window.IntersectionObserver)return;
      observer=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.isIntersecting){
          entry.target.dataset.revealed='true';
          observer.unobserve(entry.target);
        }
      },{threshold:.17});
      document.querySelectorAll('[data-reveal]:not([data-revealed])').forEach(item=>observer.observe(item));
    }
    configureMotion();
    preference.addEventListener('change',configureMotion);
    return ()=>{
      preference.removeEventListener('change',configureMotion);
      disableMotion();
    };
  },[]);
  function selectFile(file) {
    if(!file)return;
    const invalid=fileError(file);
    if(invalid){setError(invalid);return;}
    rememberUpload(file);
    router.push('/new');
  }
  async function demo() {
    setOpening(true);setError('');
    try {const {id}=await api('/demo','POST');router.push('/review/'+id);}
    catch(err){setError(err.message);setOpening(false);}
  }
  const [,currentTitle,currentText,currentIcon]=layers[active];
  return <Shell marketing>
    <Welcome onFinished={setMotionReady}/>
    <section ref={hero} className="cinema-hero" data-motion-ready={motionReady} aria-labelledby="hero-title">
      <div className="hero-art" aria-hidden="true"/>
      <div className="hero-light" aria-hidden="true"/>
      <div className="story-container hero-inner">
        <div className="hero-copyline">
          <div className="hero-leader" aria-hidden="true">
            <span className="hero-sprocket">{Array.from({length:7},(_,index)=><i key={index} style={{'--i':index}}/>)}</span>
            <span className="hero-meter">{Array.from({length:11},(_,index)=><i key={index} style={{'--i':index}}/>)}</span>
          </div>
          <h1 id="hero-title" lang="en" aria-label="Every frame deserves a voice."><span className="hero-line" aria-hidden="true"><MovingLetters text="Every frame"/></span><span className="hero-line" aria-hidden="true"><MovingLetters text="deserves" start={11}/></span><span className="hero-line hero-voice-line" aria-hidden="true"><em className="hero-voice"><MovingLetters text="a voice." start={20}/><svg className="hero-voice-draw" viewBox="0 0 240 18" aria-hidden="true"><path d="M2 11 C38 4 72 16 118 9 S188 3 238 10" pathLength="1"/></svg></em></span></h1>
          <p>เปลี่ยนวิดีโอให้ทุกคนเข้าถึงได้ ด้วย AI ที่ช่วยสร้างเสียงบรรยายภาพภาษาไทย</p>
          <div className={'hero-uploader'+(drag?' dragging':'')}
            onDragOver={e=>{e.preventDefault();setDrag(true);}}
            onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false);}}
            onDrop={e=>{e.preventDefault();setDrag(false);selectFile(e.dataTransfer.files[0]);}}>
            <button type="button" className="button primary" onClick={()=>input.current.click()}><Icon name="upload"/> เลือกวิดีโอ</button>
            <Link className="button secondary" href={'/review/'+CHICKEN_DEMO_ID}><Icon name="film"/> ลองเดโม</Link>
            <span>หรือลากไฟล์มาวาง<br/><small>MP4, MOV, WebM · สูงสุด 200 MB · 10 นาที</small></span>
            <input hidden ref={input} type="file" accept={acceptedVideo} aria-label="เลือกไฟล์วิดีโอ"
              onChange={e=>{selectFile(e.target.files[0]);e.target.value='';}}/>
          </div>
          <Notice message={error} error/>
        </div>
        <div className="hero-floaters" aria-hidden="true">
          <article className="hero-chip" style={{'--i':0}}><span className="mono">00:12.4</span><p>นักเรียนถือสมุดยืนอยู่ในห้องเรียนยามเย็น</p></article>
          <article className="hero-chip" style={{'--i':1}}><span className="mono">00:31.0</span><p>เธอเปิดลิ้นชักแล้วหยิบสมุดเก่าออกมา</p></article>
          <article className="hero-chip" style={{'--i':2}}><span className="mono">00:52.0</span><p>ข้อความบนกระดาน: พรุ่งนี้สอบ</p><span className="hero-meter">{Array.from({length:14},(_,index)=><i key={index} style={{'--i':index}}/>)}</span></article>
          <div className="hero-frame-note"><i className="hero-rec"/><span>00:12 – 00:16</span><Icon name="wave" size={19}/></div>
        </div>
      </div>
    </section>
    <section className="story-problem" aria-labelledby="problem-heading">
      <div className="story-container problem-grid" data-reveal>
        <div className="problem-copy"><h2 id="problem-heading">เรื่องสำคัญในภาพ<br/>อาจหายไปจากเสียง</h2>
        <p>ในฉากนี้ เราเห็นนักเรียนถือสมุดอยู่ในห้องเรียนยามเย็น แต่เสียงต้นฉบับไม่ได้เล่าว่าเธออยู่ที่ไหนหรือกำลังทำอะไร คำบรรยายภาพช่วยให้ผู้ชมตาบอดและสายตาเลือนรางเข้าถึงรายละเอียดเหล่านั้นได้</p><a className="text-link story-next" href="#method">ดูว่าภาพนี้กลายเป็นเสียงได้อย่างไร <Icon name="arrow" size={16}/></a></div>
        <figure className="story-still"><img src="/demo/classroom.jpg" alt="นักเรียนถือสมุดอยู่ในห้องเรียนยามเย็น" loading="lazy" width="1280" height="720"/><figcaption><Icon name="film" size={16}/> ฉากตัวอย่าง · ห้องเรียนหลังเลิกเรียน</figcaption></figure>
      </div>
    </section>
    <section id="method" className="transform-band" aria-labelledby="transform-heading">
      <SignalBridge tone="signal-discover"/>
      <div className="story-transform story-container">
      <div className="story-heading" data-reveal><h2 id="transform-heading">จากเฟรมหนึ่ง<br/>สู่เสียงที่เข้าใจได้</h2><p>ลองดูฉากห้องเรียนเดิมทีละชั้น จากสิ่งที่เกิดขึ้นในภาพ สู่คำบรรยายภาษาไทยและเสียงที่วางตรงจังหวะ</p></div>
      <div className="transform-stage" data-reveal>
        <div className="layer-selector" role="group" aria-label="ชั้นของฉากตัวอย่าง">
          {layers.map(([en,thai],index)=><button key={en} type="button" aria-pressed={active===index} onClick={()=>setActive(index)}><span lang="en">{en}</span><span>{thai}</span></button>)}
        </div>
        <div className="layer-scene" data-layer={active}>
          <img src="/demo/classroom.jpg" alt="" loading="lazy" width="1280" height="720"/>
          <div className="layer-caption" aria-live="polite"><div className="layer-copy" key={active}><span className="mono">00:12–00:16</span><h3><Icon name={currentIcon}/> {currentTitle}</h3><p>{currentText}</p></div></div>
        </div>
        <div className="story-wave" key={active} data-wave-layer={active} aria-hidden="true">
          {Array.from({length:48},(_,index)=>{
            const peak=16+Math.abs(Math.sin(index*.83+active*.53)*Math.cos(index*.24))*79;
            // Round away floating-point differences between server and browser renders.
            return <i key={index} style={{'--peak':`${peak.toFixed(3)}%`,'--beat':String(Math.abs(index-23.5))}}/>;
          })}
        </div>
      </div>
      </div>
    </section>
    <section id="usage" className="workflow-band" aria-labelledby="workflow-heading">
      <SignalBridge tone="signal-workflow"/>
      <div className="steps-story story-container" data-reveal>
      <div><h2 id="workflow-heading">ทำแบบเดียวกัน<br/>กับวิดีโอของคุณ</h2><p>เริ่มจากไฟล์วิดีโอของคุณ แล้วพาเรื่องราวไปถึงผู้ชมในสี่ขั้นตอน</p>
        <ul className="workflow-points"><li>แก้ข้อความได้ทุกช่วง</li><li>สร้างเสียงหลังอนุมัติเท่านั้น</li><li>ไฟล์ต้นฉบับยังอยู่ครบ</li></ul></div>
      <ol>{[['อัปโหลดวิดีโอ','เลือกไฟล์ ตรวจตัวอย่าง และยืนยันสิทธิ์การใช้งาน'],['ให้ AI ช่วยร่าง','ระบบหาช่วงที่เหมาะและร่างคำบรรยายภาษาไทยเมื่อเชื่อมต่อบริการ AI'],['ตรวจทานทีละช่วง','แก้ข้อความและเวลา แล้วอนุมัติด้วยตัวคุณเอง'],['สร้างเสียงและส่งออก','ฟังพร้อมวิดีโอ ดาวน์โหลด หรือแชร์ให้ผู้ชม']].map(([title,description],index)=><li key={title} style={{'--step':index}}><span className="mono">{String(index+1).padStart(2,'0')}</span><div><h3>{title}</h3><p>{description}</p></div></li>)}</ol>
      </div>
    </section>
    <section className="studio-story" aria-labelledby="studio-heading">
      <SignalBridge tone="signal-studio"/>
      <div className="story-container" data-reveal>
        <div className="story-heading"><div><h2 id="studio-heading">ทุกคำบรรยาย<br/>ผ่านมือคนตรวจทาน</h2><p>กลับมาที่ฉากห้องเรียนอีกครั้ง ลองแก้คำบรรยายและจังหวะในโปรเจกต์จริง แล้วฟังผลในหน้าตัวอย่าง</p></div>
          <button className="button secondary" onClick={()=>demo()} disabled={opening}>ทดลองโครงการตัวอย่าง <Icon name="arrow"/></button></div>
        <figure><img src="/studio-preview.jpg" alt="หน้าตรวจทาน AD Copilot วิดีโอและไทม์ไลน์อยู่ซ้าย และช่องแก้คำบรรยายอยู่ขวา" loading="lazy" width="1440" height="900"/><figcaption>หน้าตรวจทานจริง · โครงการตัวอย่าง</figcaption></figure>
        {error&&<Notice message={error} error/>}
      </div>
    </section>
    <section className="final-band" aria-labelledby="final-heading">
      <SignalBridge tone="signal-finale"/>
      <div className="story-final story-container finale-grid" data-reveal>
        <div className="finale-copy">
          <div className="finale-meter" aria-hidden="true">{Array.from({length:36},(_,index)=><i key={index} style={{'--i':index}}/>)}</div>
          <h2 id="final-heading">ให้วิดีโอเรื่องต่อไป<br/>เล่าถึงทุกคน</h2>
          <p>เริ่มจากวิดีโอหนึ่งไฟล์ แล้วเติมเสียงให้รายละเอียดที่ผู้ชมอาจพลาดไป</p>
          <button className="button primary" onClick={()=>input.current.click()}><Icon name="upload"/> เลือกวิดีโอ</button>
        </div>
        <ul className="finale-cards">
          <li><span className="mono">01</span><h3>ฟังพร้อมภาพ</h3><p>เล่นวิดีโอแล้วได้ยินเสียงบรรยายในช่วงเวลาที่วางไว้</p></li>
          <li><span className="mono">02</span><h3>ดาวน์โหลดวิดีโอ</h3><p>ได้ไฟล์ที่เสียงต้นฉบับเบาลงตอนมีคำบรรยาย</p></li>
          <li><span className="mono">03</span><h3>แชร์ลิงก์ให้ผู้ชม</h3><p>ส่งหน้าตัวอย่างให้คนที่ต้องฟังภาพไปกับเรื่อง</p></li>
        </ul>
      </div>
    </section>
    <footer className="story-footer"><div className="story-container"><span>AD Copilot</span><span className="hero-sprocket" aria-hidden="true">{Array.from({length:7},(_,index)=><i key={index}/>)}</span><span>เสียงบรรยายภาพภาษาไทย · ตรวจทานก่อนสร้างเสียง</span></div></footer>
  </Shell>;
}
