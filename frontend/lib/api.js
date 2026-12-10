import {chickenDemoApi,chickenDemoPath} from './chicken-demo.js';

export function api(path,method='GET',data,signal) {
  if(path===chickenDemoPath||path.startsWith(chickenDemoPath+'/'))
    return chickenDemoApi(path,method,data,()=>request(chickenDemoPath,'GET',undefined,signal));
  return request(path,method,data,signal);
}

async function request(path,method,data,signal) {
  const res=await fetch('/api'+path,{
    method,cache:'no-store',signal,
    ...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  });
  const value=await res.json();
  if(!res.ok)throw new Error(value.error||'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง');
  return value;
}
