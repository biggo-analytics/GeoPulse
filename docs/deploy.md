# เผยแพร่ GeoPulse บน Cloudflare Workers

GitHub Actions ใช้ Node.js 24 และเวอร์ชันของ Wrangler จาก `package-lock.json` ทั้งในขั้นทดสอบและขั้นเผยแพร่ ใช้บริการ Workers กับ Static Assets ในโปรเจกต์เดียว

## ตั้งค่าครั้งแรก

1. ใน Cloudflare เปิด **Workers & Pages** ตรวจสอบว่าเปิดใช้โดเมนย่อย `workers.dev` แล้ว คัดลอก Account ID ของบัญชีที่จะใช้ ตรวจสอบด้วยว่าชื่อ Worker `geopulse` ว่างหรือเป็นแอปที่ตั้งใจอัปเดต เพราะการเผยแพร่จะอัปเดต Worker ชื่อนี้
2. ใน **My Profile → API Tokens → Create Token** สร้างโทเคนที่มีสิทธิ์ **Account → Workers Scripts → Edit** จำกัดเฉพาะบัญชีเป้าหมาย การใช้เส้นทางบนโดเมนส่วนตัวอาจต้องเพิ่มสิทธิ์ให้โซนที่เกี่ยวข้อง
3. ใน GitHub เปิด **Settings → Environments** สร้าง environment ชื่อ `production` กำหนด **Deployment branches and tags** ให้รับเฉพาะสาขา `main` แล้วเพิ่ม **Environment secrets** สองรายการ

   | ชื่อ | ค่า |
   | --- | --- |
   | `CLOUDFLARE_ACCOUNT_ID` | Account ID จากขั้นแรก |
   | `CLOUDFLARE_API_TOKEN` | API Token ที่เพิ่งสร้าง |

   หากใช้ Environment secrets ไม่ได้ ให้ใช้ **Settings → Secrets and variables → Actions → Repository secrets** แทน เก็บโทเคนไว้ใน GitHub Secrets เท่านั้น แนะนำให้ป้องกันสาขา `main` และบังคับผ่านงาน **Check, build and test** ก่อนรวมโค้ด

4. เปิด **Actions → GeoPulse CI/CD → Run workflow** เลือก `main` แล้วเริ่มงาน เมื่อสำเร็จให้เปิด URL ที่ Wrangler รายงานในขั้น **Deploy to Cloudflare Workers** ตรวจสอบว่าเว็บโหลดได้และข้อมูลปรากฏตามที่คาดไว้

## ตรวจสอบผลและแก้ปัญหา

- ทุกครั้งที่ push ไปยังสาขาหรือเปิดและอัปเดต pull request ระบบจะติดตั้งด้วย `npm ci` ตรวจโค้ด รันชุดทดสอบ สร้างแอป ทดลองแพ็ก Worker ด้วย `wrangler deploy --dry-run` และรันทดสอบด้วย Playwright บน Chromium หากเบราว์เซอร์ทดสอบไม่ผ่าน ดาวน์โหลด `browser-diagnostics` ในหน้า run ได้เมื่อมีไฟล์ผลทดสอบ
- การ push เข้า `main` และการสั่งรันเองบน `main` จะเผยแพร่เมื่อการตรวจสอบผ่านและ commit ยังตรงกับหัวสาขา งานเผยแพร่ใช้ไฟล์ `dist/` จาก artifact `web` ของรอบเดียวกัน รันได้ครั้งละหนึ่งงาน หากเปิดให้มีผู้อนุมัติ ต้องอนุมัติใน GitHub ก่อนเผยแพร่
- เมื่อยังตั้งค่า secrets ไม่ครบ งานอัตโนมัติจะข้ามการเผยแพร่และแจ้งใน **Summary** ส่วนการสั่งรันเองบน `main` จะรายงานข้อผิดพลาด เพื่อยืนยันว่าเผยแพร่จริงให้ตรวจผลขั้น **Deploy to Cloudflare Workers** และดูเวอร์ชันที่ใช้งานอยู่ในหน้า Worker
- หากพบปัญหาหลังเผยแพร่ ให้เลือกเวอร์ชันที่เคยทำงานได้ใน **Workers & Pages → geopulse → Deployments** แล้วย้อนกลับ จากนั้น revert การเปลี่ยนแปลงที่มีปัญหาบน GitHub เพื่อให้โค้ดและเวอร์ชันที่ให้บริการตรงกัน
