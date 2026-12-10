export const runtime='nodejs';
export const dynamic='force-dynamic';

const requestHeaders=['cookie','sec-fetch-site','content-type','content-length','range'];
const responseHeaders=['content-type','content-length','content-range','accept-ranges','content-disposition','cache-control','set-cookie','x-content-type-options','retry-after'];

function allowsOrigin(request) {
  if(request.method==='GET'||request.method==='HEAD')return true;
  if(request.headers.get('sec-fetch-site')==='cross-site')return false;
  const origin=request.headers.get('origin');
  if(!origin)return true;
  try {return new URL(origin).host===(request.headers.get('host')||new URL(request.url).host);}
  catch {return false;}
}

async function forward(request,{params}) {
  // Verify the public origin before converting the browser request into a private service request.
  if(!allowsOrigin(request))return Response.json({error:'ไม่อนุญาตให้ส่งคำขอจากเว็บไซต์นี้'},{status:403});
  const {path}=await params;
  const upstream=new URL('/api/'+path.map(encodeURIComponent).join('/'),process.env.AD_BACKEND_URL||'http://127.0.0.1:3101');
  upstream.search=new URL(request.url).search;
  const headers=new Headers();
  for(const name of requestHeaders) {
    const value=request.headers.get(name);
    if(value!==null)headers.set(name,value);
  }
  try {
    const response=await fetch(upstream,{method:request.method,headers,cache:'no-store',redirect:'manual',signal:request.signal,
      ...(request.body?{body:request.body,duplex:'half'}:{})});
    const outgoing=new Headers();
    for(const name of responseHeaders) {
      const value=response.headers.get(name);
      if(value!==null)outgoing.set(name,value);
    }
    return new Response(response.body,{status:response.status,headers:outgoing});
  } catch {
    return Response.json({error:'ติดต่อบริการประมวลผลไม่ได้ กรุณาลองอีกครั้ง'},{status:502});
  }
}

export {forward as GET,forward as HEAD,forward as POST,forward as PATCH,forward as DELETE};
