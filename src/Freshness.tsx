import { ChevronDown, Download } from "lucide-react";

export type Report = {
  checkedAt: string;
  sources: {
    id: string;
    source: string;
    asOf: string;
    status: "verified" | "updated" | "unavailable" | "review";
    lastVerified: string | null;
    archive?: string;
  }[];
  local: string[];
  releases: string[];
  villages: number;
  villagePoints: number;
};

const names: Record<string, string> = {
  areas: "ขอบเขตอำเภอและตำบล",
  esa: "ESA WorldCover",
  facilities: "สถานบริการ • สพร.",
  ghsl: "สิ่งปลูกสร้าง • JRC",
  gpp: "ผลิตภัณฑ์จังหวัด",
  health: "ทะเบียนโรงพยาบาล",
  "local-dopa": "ทะเบียนท้องถิ่น • ปค.",
  "local-nha": "ทะเบียนท้องถิ่น • กคช.",
  modis: "ภาพสีธรรมชาติ • MODIS",
  "natural-earth": "ภูมิประเทศ • Natural Earth",
  nso: "ประชากร • สสช.",
  population: "ประชากรและบ้าน",
  "population-dopa": "ทะเบียนจังหวัด • ปค.",
  poverty: "ความยากจน • สศช.",
  provinces: "ขอบเขตจังหวัด",
  "viirs-terrain": "แสงไฟและความสูง",
  villages: "หมู่บ้านและชุมชน",
  worldpop: "กริดคาดการณ์ • WorldPop",
};
const labels = {
  verified: "ตรวจแล้ว",
  updated: "อัปเดต",
  unavailable: "ใช้ชุดเดิม",
  review: "รอตรวจสอบ",
};
const stamp = (s: string) =>
  new Date(s).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });
export function Freshness({ report }: { report: Report }) {
  const valid = report.sources.filter(
    (s) => s.status === "updated" || s.status === "verified",
  ).length;
  return (
    <details className="freshness">
      <summary>
        <ChevronDown size={16} aria-hidden />
        <b>
          สถานะข้อมูล<small>{stamp(report.checkedAt)} น.</small>
        </b>
        <span data-pending={valid !== report.sources.length}>
          {valid}/{report.sources.length} แหล่ง
        </span>
      </summary>
      <p>
        ตรวจทุกวันเวลา 03:17 น. เวลาไทย • วันที่หรือรุ่นข้างชื่อคือชุดข้อมูลที่ใช้งาน
        หากดึงข้อมูลไม่ได้จะคงชุดเดิมไว้
      </p>
      {report.sources.map((s) => (
        <a key={s.id} href={s.source} target="_blank" rel="noreferrer">
          <span>
            {names[s.id] ?? s.id}
            <small>
              {s.asOf}
              {s.archive && " · ไฟล์เดิมตรงกับต้นฉบับ"}
              {s.lastVerified !== report.checkedAt && s.lastVerified
                ? " · ตรวจผ่าน " + stamp(s.lastVerified)
                : ""}
            </small>
          </span>
          <em
            data-pending={s.status === "review" || s.status === "unavailable"}
          >
            {labels[s.status]}
          </em>
        </a>
      ))}
      <a href="/data/refresh.json" download="geopulse-refresh.json">
        ดาวน์โหลดรายงาน <Download size={15} />
      </a>
    </details>
  );
}
