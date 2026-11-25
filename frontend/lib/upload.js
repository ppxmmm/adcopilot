export const acceptedVideo='.mp4,.mov,.webm';
export function fileError(file) {
  if (!file.size || !/\.(mp4|mov|webm)$/i.test(file.name)) return 'เลือกไฟล์วิดีโอ MP4, MOV หรือ WebM';
  if (file.size>200*1024*1024) return 'ไฟล์ต้องมีขนาดไม่เกิน 200 MB';
  return '';
}
let pending=null;
export function rememberUpload(file) { pending=file; }
export function takeUpload() { const file=pending;pending=null;return file; }
