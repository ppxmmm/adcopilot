import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const frontend=fileURLToPath(new URL('../frontend/',import.meta.url));
const backendPort=process.env.BACKEND_PORT||'3101';
const backendUrl='http://127.0.0.1:'+backendPort;
const backend=spawn(process.execPath,['backend/index.js'],{
  cwd:root,stdio:'inherit',
  env:{...process.env,HOST:'127.0.0.1',PORT:backendPort}
});
const webEnv={...process.env,AD_BACKEND_URL:backendUrl};
delete webEnv.OPENAI_API_KEY;
delete webEnv.AZURE_SPEECH_KEY;
const web=spawn(process.execPath,['node_modules/next/dist/bin/next',process.argv[2]||'dev','--hostname',process.env.HOST||'127.0.0.1','--port',process.env.PORT||'3000'],{
  cwd:frontend,stdio:'inherit',env:webEnv
});
let stopping=false;
function stop(code=0) {
  if(stopping)return;
  stopping=true;
  process.exitCode=code;
  for(const child of [backend,web]) if(child.exitCode===null)child.kill();
}
for(const child of [backend,web]) {
  child.on('error',error=>{console.error(error.message);stop(1);});
  child.on('exit',code=>stop(code??0));
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
