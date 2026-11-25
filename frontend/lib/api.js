export async function api(path,method='GET',data,signal) {
  const res=await fetch('/api'+path,{
    method,cache:'no-store',signal,
    ...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  });
  const value=await res.json();
  if(!res.ok)throw new Error(value.error||'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง');
  return value;
}
