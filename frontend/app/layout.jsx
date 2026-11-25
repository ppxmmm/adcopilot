import './globals.css';

export const metadata={
  title:'AD Copilot | Thai Audio Description',
  description:'สร้างเสียงบรรยายภาพภาษาไทย ตรวจทาน และเผยแพร่พร้อมวิดีโอ',
  icons:{icon:'/ad-wordmark.svg'}
};
export const viewport={themeColor:'#f8fbfc'};

export default function Layout({children}) {
  return <html lang="th"><body><a className="skip" href="#main">ข้ามไปที่เนื้อหาหลัก</a>{children}</body></html>;
}
