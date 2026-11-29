import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {describe} from './providers.js';
import {estimate} from '../shared/domain.js';

const draftSpacing = duration => Math.max(20, Math.ceil(duration / 12));

export const exec = promisify(execFile);
export const ff = (args) => exec('ffmpeg', ['-nostdin','-hide_banner','-y',...args], {timeout: 240000, maxBuffer: 20_000_000});
export async function probe(file) {
  const {stdout} = await exec('ffprobe',['-v','error','-show_entries','format=duration,format_name:stream=codec_type,avg_frame_rate','-of','json',file], {timeout:30000});
  return JSON.parse(stdout);
}
export async function renderExport(input, cues, duration, output, kind) {
  const isVideo = kind === 'mp4';
  const streams = isVideo ? (await probe(input)).streams : [];
  const hasProgramAudio = streams.some(stream => stream.codec_type === 'audio');
  const pauses = cues.filter(cue => cue.deliveryMode === 'pause');
  let addedTime = 0;
  const timeline = cues.map(cue => {
    const start = cue.startTime + addedTime;
    if (cue.deliveryMode === 'pause') addedTime += cue.audioDuration;
    return {...cue,start};
  });
  const length = duration + addedTime;
  const offset = isVideo ? 1 : 0;
  const inputs = timeline.flatMap(cue => ['-i',cue.audioPath]);
  const filters = timeline.map((cue,index) =>
    '['+(index+offset)+':a]aformat=sample_rates=48000:channel_layouts=stereo,adelay='+Math.round(cue.start*1000)+':all=1[a'+index+']');
  const sources = timeline.map((_,index) => '[a'+index+']');
  let video = [];

  // Shift source timestamps at each pause. The frame-rate filter fills the gaps
  // with the last image and the audio resampler fills them with silence.
  const shift = pauses.map(cue => 'if(gte(T,'+cue.startTime+'),'+cue.audioDuration+',0)').join('+');
  if (isVideo) {
    video = ['-map','0:v:0','-c:v','copy'];
    if (shift) {
      const rate = streams.find(stream => stream.codec_type === 'video')?.avg_frame_rate ?? '';
      const [numerator,denominator] = rate.split('/').map(Number);
      const fps = numerator / denominator;
      const frameRate = fps > 0 && fps <= 120 ? numerator+'/'+denominator : 30;
      filters.push("[0:v]settb=AVTB,setpts='PTS+("+shift+")/TB',fps="+frameRate+':start_time=0,tpad=stop_mode=clone:stop=-1,trim=duration='+length+'[picture]');
      video = ['-map','[picture]','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p'];
    }
    video.push('-c:a','aac','-movflags','+faststart');
  }
  if (hasProgramAudio) {
    const ducked = timeline.filter(cue => cue.deliveryMode !== 'pause')
      .map(cue => 'between(t,'+cue.start+','+(cue.start+Math.min(cue.audioDuration,cue.endTime-cue.startTime))+')').join('+');
    const align = shift
      ? "aresample=48000:first_pts=0,asetnsamples=n=480:p=0,asetpts='PTS+("+shift+")/TB',aresample=async=1:min_hard_comp=0.001:first_pts=0"
      : 'anull';
    filters.push('[0:a]'+align+(ducked?",volume='if("+ducked+",0.25,1)':eval=frame":'')+'[bed]');
    sources.push('[bed]');
  }
  filters.push(sources.join('')+'amix=inputs='+sources.length+':normalize=0:duration=longest,alimiter=limit=0.95,apad,atrim=duration='+length+'[out]');
  await ff([...(isVideo?['-i',input]:[]),...inputs,'-filter_complex',filters.join(';'),...video,'-map','[out]',output]);
}
export function quietWindows(log, duration) {
  const windows = [];
  let start = null;
  for (const match of log.matchAll(/silence_(start|end):\s*([\d.]+)/g)) {
    if (match[1] === 'start') start = Math.max(0, Number(match[2]));
    else if (start !== null) {
      windows.push([start, Math.min(duration, Number(match[2]))]);
      start = null;
    }
  }
  if (start !== null) windows.push([start, duration]);
  return windows;
}
function proposals(windows, cuts, duration) {
  const candidates = [];
  const spacing = draftSpacing(duration);
  for (const [start,end] of windows) {
    const marks = [start, ...cuts.filter(t => t > start && t < end), end];
    for (let i = 1; i < marks.length; i++) {
      const first = Math.ceil((marks[i-1] + .35) * 10);
      const last = Math.floor((marks[i] - .35) * 10);
      for (let start = first; start + 24 <= last; start += spacing * 10) {
        candidates.push([start / 10, Math.min(last, start + 70) / 10]);
        if (candidates.length === 24) return candidates;
      }
    }
  }
  return candidates;
}
export function narrationOpenings(windows, cuts, duration) {
  const quiet = proposals(windows, cuts, duration);
  if (quiet.length || !cuts.length) return quiet;
  const gap = Math.max(16, duration / 12);
  const points = [0.4, ...cuts.filter(time => time > 1 && time < duration - 7.4)];
  const chosen = [];
  let last = -gap;
  for (const time of points) {
    if (time - last < gap) continue;
    const from = Math.ceil(time * 10) / 10;
    const to = Math.floor(Math.min(duration, from + 7) * 10) / 10;
    if (to - from < 2.4) continue;
    chosen.push([from, to]);
    last = from;
    if (chosen.length === 12) break;
  }
  return chosen;
}
export function draftOpenings(windows, cuts, duration, occupied) {
  const candidates = proposals(windows, cuts, duration);
  const openings = candidates.map(([startTime,endTime]) => ({startTime,endTime,deliveryMode:'inline'}));
  for (let target = .4; target + 2.4 <= duration && openings.length < 24; target += draftSpacing(duration)) {
    const cut = cuts.find(time => time > 1 && Math.abs(time - target) <= 3 && time + 2.4 <= duration);
    const start = Math.ceil((cut ?? target) * 10);
    const end = Math.min(Math.floor(duration * 10), start + 70);
    const startTime = start / 10;
    const endTime = end / 10;
    if (end - start < 24) continue;
    if ([...openings,...occupied].some(cue => startTime < cue.endTime + 4 && endTime > cue.startTime - 4)) continue;
    openings.push({startTime,endTime,deliveryMode:'pause'});
  }
  return {candidates,openings:openings.sort((a,b) => a.startTime - b.startTime)};
}
export async function findCandidates(input, duration, cuts) {
  const source = await probe(input);
  let windows = [[0,duration]];
  if (source.streams.some(stream => stream.codec_type === 'audio')) {
    const {stderr} = await ff(['-i', input, '-vn', '-af', 'silencedetect=n=-34dB:d=2.5', '-f', 'null', '-']);
    windows = quietWindows(stderr, duration);
  }
  return narrationOpenings(windows, cuts, duration);
}
export async function inspectSignals(input, duration) {
  const [scene, pcm] = await Promise.all([
    ff(['-i',input,'-an','-vf',"scale=320:-2,select=gt(scene\\,0.34),showinfo",'-f','null','-']),
    exec('ffmpeg',['-nostdin','-v','error','-i',input,'-map','0:a:0','-ac','1','-ar','4000','-f','s16le','pipe:1'],
      {encoding:'buffer',maxBuffer:6_000_000,timeout:90000}).catch(error=>{
      if (/matches no streams/.test(String(error.stderr))) return {stdout:Buffer.alloc(0)};
      throw error;
    })
  ]);
  const bins = 96;
  const levels = new Array(bins).fill(0);
  const samples = pcm.stdout.length / 2;
  const timelineSamples = Math.max(samples,Math.round(duration * 4000));
  for (let index=0;index<samples;index++) {
    const bin=Math.min(bins-1,Math.floor(index / timelineSamples * bins));
    levels[bin]=Math.max(levels[bin],Math.abs(pcm.stdout.readInt16LE(index*2))/32768);
  }
  return {
    levels:samples?levels.map(level=>level?Math.max(0,Math.round((54 + 20*Math.log10(level)) / 54 * 100)):0):[],
    cuts:[...scene.stderr.matchAll(/pts_time:([\d.]+)/g)].map(match=>Number(match[1])).filter(time=>time>0 && time<duration)
  };
}
export async function analyze(project, folder, cuts, stage, occupied = []) {
  const input = join(folder, project.videoPath);
  stage('audio',44);
  const source = await probe(input);
  const audio = source.streams.some(s => s.codec_type === 'audio');
  let windows = [[0,project.duration]];
  if (audio) {
    const wav = join(folder,'analysis.wav');
    await ff(['-i',input,'-vn','-ac','1','-ar','16000',wav]);
    const {stdout} = await exec(process.env.PYTHON_BIN || 'python3', [fileURLToPath(new URL('./vad.py',import.meta.url)), wav], {timeout:90000});
    const {stderr} = await ff(['-i',wav,'-af','silencedetect=n=-34dB:d=2.5','-f','null','-']);
    const quiet = quietWindows(stderr,project.duration);
    windows = JSON.parse(stdout).flatMap(([start,end]) => quiet.map(([a,b]) => [Math.max(start,a),Math.min(end,b)]).filter(([a,b]) => b > a));
  }
  stage('scenes',55);
  const {candidates,openings} = draftOpenings(windows,cuts,project.duration,occupied);
  const drafts = [];
  for (const [index,opening] of openings.entries()) {
    const {startTime,endTime,deliveryMode} = opening;
    stage('drafts',65 + Math.floor(index / openings.length * 32));
    if (occupied.some(s=>startTime<s.endTime&&endTime>s.startTime)) continue;
    const frames = [];
    const fractions = deliveryMode === 'pause' ? [0] : [.15,.65];
    for (const [n, fraction] of fractions.entries()) {
      const path = join(folder,'frame-' + n + '.jpg');
      await ff(['-ss',String(startTime + (endTime-startTime)*fraction),'-i',input,'-frames:v','1','-vf','scale=640:-2',path]);
      frames.push(path);
    }
    const descriptionText = await describe(frames,endTime-startTime);
    if (descriptionText && descriptionText.length <= 500 && /[ก-๙]/u.test(descriptionText) && estimate(descriptionText) <= endTime-startTime)
      drafts.push({...opening,descriptionText});
  }
  return {drafts,candidates};
}
