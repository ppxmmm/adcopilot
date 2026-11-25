import assert from 'node:assert/strict';
import test from 'node:test';
import {GET,POST} from '../frontend/app/api/[...path]/route.js';

const params=path=>({params:Promise.resolve({path})});

test('frontend accepts same-origin mutations and strips the public origin upstream',async t=>{
  const binary=new Uint8Array([3,1,4]);
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url.pathname,'/api/upload');
    assert.equal(url.searchParams.get('name'),'video.mp4');
    assert.equal(options.headers.get('cookie'),'session=example');
    assert.equal(options.headers.get('origin'),null);
    assert.equal(options.duplex,'half');
    assert.deepEqual(new Uint8Array(await new Response(options.body).arrayBuffer()),binary);
    return new Response('{"id":"project"}',{status:201,headers:{'content-type':'application/json','set-cookie':'session=example; HttpOnly'}});
  });
  const request=new Request('https://app.example/api/upload?name=video.mp4',{
    method:'POST',headers:{host:'app.example',origin:'https://app.example',cookie:'session=example'},body:binary
  });
  const response=await POST(request,params(['upload']));
  assert.equal(response.status,201);
  assert.equal(response.headers.get('set-cookie'),'session=example; HttpOnly');
  assert.deepEqual(await response.json(),{id:'project'});
});

test('frontend rejects cross-origin writes before forwarding',async t=>{
  const forward=t.mock.method(globalThis,'fetch',()=>{throw new Error('must not forward');});
  const response=await POST(new Request('https://app.example/api/demo',{method:'POST',headers:{origin:'https://other.example',host:'app.example'}}),params(['demo']));
  assert.equal(response.status,403);
  assert.equal(forward.mock.callCount(),0);
});

test('frontend preserves media range metadata and bytes',async t=>{
  const body=new Uint8Array([0,1]);
  t.mock.method(globalThis,'fetch',async (_,options)=>{
    assert.equal(options.headers.get('range'),'bytes=0-1');
    return new Response(body,{status:206,headers:{'content-range':'bytes 0-1/100','accept-ranges':'bytes','content-type':'video/mp4'}});
  });
  const response=await GET(new Request('https://app.example/api/projects/project/video',{headers:{range:'bytes=0-1'}}),params(['projects','project','video']));
  assert.equal(response.status,206);
  assert.equal(response.headers.get('content-range'),'bytes 0-1/100');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),body);
});
