import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {describe} from './providers.js';
import {estimate} from '../shared/domain.js';

export const exec = promisify(execFile);
export const ff = (args) => exec('ffmpeg', ['-nostdin','-hide_banner','-y',...args], {timeout: 240000, maxBuffer: 20_000_000});
export async function probe(file) {
  const {stdout} = await exec('ffprobe',['-v','error','-show_entries','format=duration,format_name:stream=codec_type','-of','json',file], {timeout:30000});
  return JSON.parse(stdout);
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
function proposals(windows, cuts) {
  const candidates = [];
  for (const [start,end] of windows) {
    const marks = [start, ...cuts.filter(t => t > start && t < end), end];
    for (let i = 1; i < marks.length; i++) {
      const from = Math.ceil((marks[i-1] + .35) * 10) / 10;
      const to = Math.floor(Math.min(marks[i] - .35, from + 7) * 10) / 10;
      if (to - from >= 2.4) candidates.push([from, to]);
    }
  }
  return candidates.slice(0, 24);
}
export function narrationOpenings(windows, cuts, duration) {
  const quiet = proposals(windows, cuts);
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
export async function findCandidates(input, duration, cuts) {
  const source = await probe(input);
  let windows = [];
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
  const candidates = narrationOpenings(windows,cuts,project.duration);
  const drafts = [];
  for (const [index,[startTime,endTime]] of candidates.entries()) {
    stage('drafts',65 + Math.floor(index / candidates.length * 32));
    if (occupied.some(s=>startTime<s.endTime&&endTime>s.startTime)) continue;
    const frames = [];
    for (const [n, fraction] of [.15,.65].entries()) {
      const path = join(folder,'frame-' + n + '.jpg');
      await ff(['-ss',String(startTime + (endTime-startTime)*fraction),'-i',input,'-frames:v','1','-vf','scale=640:-2',path]);
      frames.push(path);
    }
    const descriptionText = await describe(frames,endTime-startTime);
    if (descriptionText && descriptionText.length <= 500 && /[ก-๙]/u.test(descriptionText) && estimate(descriptionText) <= endTime-startTime)
      drafts.push({startTime,endTime,descriptionText});
  }
  return {drafts,candidates};
}
