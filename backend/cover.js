import {randomUUID} from 'node:crypto';
import {mkdir, rename, rm, writeFile} from 'node:fs/promises';
import {statSync} from 'node:fs';
import {join} from 'node:path';
import {exec, ff} from './media.js';

const limit=10*1024*1024;
const formats={'image/jpeg':'mjpeg','image/png':'png','image/webp':'webp'};
const bad=(message,status=400)=>Object.assign(new Error(message),{status});

export function coverInfo(directory) {
  const file=statSync(join(directory,'cover.jpg'),{throwIfNoEntry:false});
  return file?.isFile()?{hasCover:true,coverVersion:Math.round(file.mtimeMs)}:{hasCover:false,coverVersion:null};
}

export async function saveCover(req,directory) {
  const mime=req.headers['content-type']?.split(';')[0];
  if(!Object.hasOwn(formats,mime))throw bad('เลือกรูป JPG, PNG หรือ WebP',415);
  const codec=formats[mime];
  if(Number(req.headers['content-length'])>limit)throw bad('ภาพปกต้องมีขนาดไม่เกิน 10 MB',413);
  const chunks=[];
  let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>limit){req.resume();throw bad('ภาพปกต้องมีขนาดไม่เกิน 10 MB',413);}
    chunks.push(chunk);
  }
  if(!size)throw bad('ไฟล์ภาพว่างเปล่า');
  await mkdir(directory,{recursive:true});
  const token=randomUUID();
  const source=join(directory,token+'.upload');
  const output=join(directory,token+'.jpg');
  try{
    await writeFile(source,Buffer.concat(chunks,size),{flag:'wx'});
    try{
      const {stdout}=await exec('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height:format=format_name','-of','json',source],{timeout:8000});
      const info=JSON.parse(stdout);
      const picture=info.streams?.[0];
      const allowedFormats=['jpeg_pipe','png_pipe','webp_pipe','apng'];
      if(!picture||picture.codec_name!==codec||!allowedFormats.includes(info.format?.format_name)||picture.width<1||picture.height<1||picture.width*picture.height>32_000_000){
        throw new Error('Invalid image');
      }
      await ff(['-i',source,'-frames:v','1','-vf','scale=min(1600\\,iw):min(1600\\,ih):force_original_aspect_ratio=decrease','-map_metadata','-1','-q:v','3',output]);
    }catch{throw bad('เปิดรูปนี้ไม่ได้ ลองเลือกภาพ JPG, PNG หรือ WebP ขนาดไม่เกิน 32 ล้านพิกเซล');}
    await rename(output,join(directory,'cover.jpg'));
    return coverInfo(directory);
  }finally{
    await Promise.all([source,output].map(file=>rm(file,{force:true})));
  }
}
