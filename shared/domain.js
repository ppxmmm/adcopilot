export const CHICKEN_DEMO_ID = 'chicken-demo';
export const published = (segments) => segments.filter(s => s.status === 'approved');
export const audible = (segments) => published(segments).filter(s => s.audioPath && s.audioDuration > 0 && (s.deliveryMode==='pause'||s.audioDuration <= s.endTime - s.startTime));
export const activeAt = (segments, time) => segments.find(s => time >= s.startTime && time < Math.min(s.endTime, s.startTime + s.audioDuration));
export const descriptionAt = (segments, time) => segments.find(s => time >= s.startTime && time < s.endTime);
export const estimate = text => Math.round([...text.replace(/\s/g, '')].length / 13 * 10) / 10;
export function clock(seconds, precise = false) {
  const total = Math.round((seconds || 0) * (precise ? 10 : 1));
  const whole = precise ? Math.floor(total / 10) : total;
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0');
  const rest = String(whole % 60).padStart(2, '0');
  return minutes + ':' + rest + (precise ? '.' + total % 10 : '');
}
export function validateSegment(input, duration, others = []) {
  const {startTime, endTime} = input;
  const descriptionText = typeof input.descriptionText === 'string' ? input.descriptionText.trim() : '';
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime < 0 || endTime <= startTime || endTime > duration)
    throw new Error('ช่วงเวลาต้องอยู่ภายในวิดีโอ และเวลาสิ้นสุดต้องมากกว่าเวลาเริ่ม');
  if (others.some(s => startTime < s.endTime && endTime > s.startTime)) throw new Error('ช่วงเวลาซ้อนกับคำบรรยายอื่น');
  if (!descriptionText || descriptionText.length > 500) throw new Error('กรอกคำบรรยาย 1–500 ตัวอักษร');
  const deliveryMode=input.deliveryMode??'inline';
  if(!['inline','pause'].includes(deliveryMode))throw new Error('เลือกวิธีเล่นเสียงบรรยาย');
  return { startTime, endTime, descriptionText, deliveryMode };
}
export function editSegment(previous, valid) {
  const changed = ['descriptionText', 'startTime', 'endTime', 'deliveryMode'].some(key => previous[key] !== valid[key]);
  return changed ? {...previous, ...valid, source: 'human', status: 'review', approvedBy: null, approvedAt: null, audioPath: null, audioDuration: null} : previous;
}
