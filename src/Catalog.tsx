import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  Files,
  Search,
  X,
} from "lucide-react";
import { editions, modisDate, type Row } from "./model.ts";
import { Freshness, type Report } from "./Freshness.tsx";
import "./catalog.css";

type Dataset = {
  title: string;
  source: string;
  href: string;
  format: string;
  tags?: string;
};
type Section = { title: string; links: Dataset[] };
type Raster = { url: string; year?: number; key?: string; bytes?: number };
const manifests = ["worldpop", "esa", "earth", "truecolor"] as const;
type Inventory = Partial<Record<(typeof manifests)[number], Raster[]>>;

function file(
  title: string,
  source: string,
  path: string,
  format = "JSON",
  tags = "",
): Dataset {
  return { title, source, href: "/data/" + path, format, tags };
}

const national: Section = {
  title: "สถิติรายจังหวัด",
  links: [
    file(
      "ประชากรจำแนกตามเพศ",
      "กรมการปกครอง · 2554–" + (editions.population + 543),
      "population.json",
    ),
    file(
      "จำนวนบ้านตามทะเบียน",
      "กรมการปกครอง · 2554–" + (editions.population + 543),
      "houses.json",
    ),
    file(
      "ผลิตภัณฑ์จังหวัด GPP",
      "สศช. · 2554–" + (editions.gpp + 543) + " · ราคาประจำปี",
      "gpp.json",
    ),
    file(
      "สัดส่วนคนจนด้านรายจ่าย",
      "สศช. · 2554–" + (editions.poverty + 543),
      "poverty.json",
    ),
    file("พื้นที่สิ่งปลูกสร้าง", "JRC · GHS-BUILT-S · 2543–2563", "built.json"),
    file("จำนวนโรงพยาบาลที่ไม่ใช่เอกชน", "สรพ. · 2565", "health.json"),
    file("พิกัดโรงพยาบาลที่จับคู่ได้", "สรพ. และ สพร. · 875 แห่ง", "hospitals.json"),
    file("ทะเบียนโรงพยาบาลฉบับเต็ม", "สรพ. · 2565", "facilities/registry.json"),
    file(
      "จำนวนจุดบริการสุขภาพ",
      "สพร. · CITIZENinfo · 2563",
      "facilities/index.json",
    ),
    file(
      "รายการที่ไม่ผ่านการตรวจพิกัด",
      "สพร. · งดใช้สำหรับนำทาง",
      "facilities/unverified.json",
    ),
    file(
      "ขอบเขต 77 จังหวัด",
      "กรมการปกครอง · OpenGISData-Thailand",
      "thailand.json",
      "GeoJSON",
    ),
  ],
};
const local: Section = {
  title: "ทะเบียนประชากรระดับท้องถิ่น",
  links: [
    file(
      "ประชากรและบ้านรายตำบล · 2568",
      "การเคหะแห่งชาติ · 8,846 รายการ · 1.34 MB",
      "local-population.json",
      "JSON",
      "2025 อำเภอ เขต แขวง",
    ),
    ...Array.from({ length: 10 }, (_, i) => 2020 - i).map((y) =>
      file(
        `ทะเบียนรายตำบล · ${y + 543}`,
        "กรมการปกครอง · รวมแถวสรุป · 1.1 MB",
        `local-population-${y}.json`,
      ),
    ),
  ],
};
const grids: Section = {
  title: "ภาพแผนที่ สถิติกริด และดัชนีไฟล์",
  links: [
    file(
      "ประชากรจากกริดรายจังหวัด",
      "WorldPop · 2558, 2563, 2568",
      "grids/analysis.json",
    ),
    file("สัดส่วนสิ่งปกคลุมดิน", "ESA WorldCover · 10 ม. · 2564", "grids/cover.json"),
    file("สัดส่วนพื้นที่สว่าง", "NASA VIIRS · 2559", "brightness.json"),
    file("ภาพแสงไฟกลางคืน", "NASA VIIRS · 2559", "lights.webp", "WebP"),
    file(
      "ภาพเงาภูมิประเทศ",
      "Natural Earth · Mapzen Terrain Tiles",
      "relief.webp",
      "WebP",
    ),
    file(
      "รายการกริดประชากรต้นฉบับ",
      "WorldPop · 2015–2030",
      "grids/worldpop.json",
    ),
    file(
      "ดัชนีกริดประชากรคาดการณ์",
      "WorldPop R2025A · " + (editions.projection + 543) + " · 100 ม.",
      "grids/projection/index.json",
    ),
    file("รายการแผ่นภาพสิ่งปกคลุมดิน", "ESA WorldCover · 2021", "grids/esa.json"),
    file(
      "รายการภาพแสงไฟและความสูง",
      "NASA VIIRS · Mapzen Terrain Tiles",
      "grids/earth.json",
    ),
    file(
      "รายการภาพสีธรรมชาติ",
      "NASA MODIS Terra · " + modisDate,
      "grids/truecolor.json",
    ),
    file(
      "ดัชนีไทล์ประชากรในแอป",
      "WorldPop · 2568 · กริด 100 ม.",
      "grids/pop/index.json",
    ),
    ...[2000, 2005, 2010, 2015, 2020].map((year) =>
      file(
        "ดัชนีกริดสิ่งปลูกสร้าง " + (year + 543),
        "JRC · GHSL · GHS-BUILT-S · " + year + " · ~90 ม.",
        "grids/built" + year + "/index.json",
      ),
    ),
  ],
};

function catalog(
  rows: Row[],
  inventory: Inventory,
  report?: Report,
): Section[] {
  const geodata: Dataset[] = [];
  for (const r of rows) {
    const tags = `${r.en} ${r.code}`;
    geodata.push(
      file(
        r.name + " · ขอบเขตอำเภอและเขต",
        "GeoThai · OCHA · กรมแผนที่ทหาร",
        `districts/${r.code}.json`,
        "GeoJSON",
        tags,
      ),
      file(
        r.name + " · ขอบเขตตำบลและแขวง",
        "GeoThai · OCHA · กรมแผนที่ทหาร",
        `areas/${r.code}.json`,
        "GeoJSON",
        tags,
      ),
      file(
        r.name + " · จุดบริการสุขภาพ",
        "สพร. · CITIZENinfo · 2563",
        `facilities/${r.code}.json`,
        "JSON",
        tags,
      ),
    );
  }
  const tiffs: Dataset[] = [];
  const indices: Dataset[] = [];
  for (const item of [
    ...(inventory.worldpop ?? []),
    ...(inventory.esa ?? []),
  ]) {
    const name = item.year
      ? `WorldPop · ปี ${item.year + 543} (${item.year})`
      : `ESA WorldCover · ${item.key}`;
    const source = item.year
      ? "ประชากรแบบจำลอง · 100 ม."
      : "สิ่งปกคลุมดิน · 10 ม. · 2564";
    tiffs.push({
      href: item.url,
      title: name,
      source: `${source} · ${((item.bytes ?? 0) / 1e6).toFixed(1)} MB`,
      format: "GeoTIFF",
    });
    if (item.key)
      indices.push(
        file(
          `ดัชนีบล็อก · ${item.key}`,
          "ESA WorldCover · 2564",
          `grids/${item.key}.json`,
        ),
      );
  }
  const satellite: Dataset[] = [];
  for (const { url } of [
    ...(inventory.truecolor ?? []),
    ...(inventory.earth ?? []),
  ]) {
    const parts = new URL(url).pathname.split("/");
    const terrain = url.includes("/terrarium/");
    const color = url.includes("MODIS_Terra");
    const layer = terrain
      ? "terrain"
      : color
        ? "truecolor"
        : url.includes("/2016-")
          ? "2016"
          : "2012";
    const a = parts.at(-2),
      b = parts.at(-1)?.split(".")[0];
    const tile = terrain ? `${a}-${b}` : `${b}-${a}`;
    const name = terrain ? "ความสูง" : color ? "สีธรรมชาติ" : `แสงไฟ · ${layer}`;
    const source = terrain
      ? "Mapzen Terrain Tiles"
      : color
        ? "NASA Terra · " + modisDate
        : "NASA VIIRS Black Marble";
    satellite.push(
      file(
        `${name} · ${tile}`,
        source,
        `grids/${layer}/${tile}.${color ? "jpg" : "png"}`,
        color ? "JPEG" : "PNG",
      ),
    );
  }
  return [
    national,
    {
      title: "ข้อมูลซ้อนรอบจุดบริการสุขภาพทั่วประเทศ",
      links: [250, 500, 1000].map((radius) =>
        file(
          "รัศมี " + radius + " ม. · 10,522 จุด",
          "ประชากร · ต้นไม้ · สิ่งปลูกสร้าง · แสงไฟ · เศรษฐกิจจังหวัด",
          "overlays/" + radius + ".csv",
          "CSV",
          "สถานบริการ ภาพดาวเทียม ความยากจน GHSL WorldPop VIIRS ESA DGA ข้อมูลซ้อน",
        ),
      ),
    },
    {
      title: "หมู่บ้านและชุมชน • DOPA GIS-01",
      links: [
        file(
          "หมู่บ้านและชุมชนทั่วประเทศ · Excel",
          "กรมการปกครอง · 76 จังหวัด · กรองพื้นที่และเปิดลิงก์แผนที่",
          "villages.xlsx",
          "XLSX",
          "รหัส อำเภอ ตำบล พิกัด ประชากร บ้าน village community",
        ),
        file(
          "ดัชนีข้อมูลหมู่บ้าน",
          "กรมการปกครอง · พื้นที่และจำนวนจุด",
          "villages/index.json",
        ),
        ...rows
          .filter((r) => r.code !== "10")
          .map((r) =>
            file(
              r.name + " · หมู่บ้านและชุมชน",
              "กรมการปกครอง · GIS-01",
              "villages/" + r.code + ".json",
              "JSON",
              r.en + " " + r.code,
            ),
          ),
      ],
    },
    {
      ...local,
      links: [
        ...(report?.local ?? [])
          .filter((name) => name.includes("-nha-") || +name.slice(-4) > 2020)
          .map((name) =>
            file(
              "ทะเบียนรายตำบล · " + (+name.slice(-4) + 543),
              name.includes("-nha-") ? "การเคหะแห่งชาติ" : "กรมการปกครอง",
              name + ".json",
            ),
          ),
        ...local.links,
      ],
    },
    ...(report?.releases.length
      ? [
          {
            title: "ชุดเผยแพร่เพิ่มเติม",
            links: report.releases.map((path) =>
              file(
                path.split("/").slice(1).join(" · "),
                "ฉบับเผยแพร่ต้นทาง",
                path,
              ),
            ),
          },
        ]
      : []),
    { title: "ขอบเขตและจุดบริการแยกจังหวัด", links: geodata },
    grids,
    { title: "GeoTIFF ต้นฉบับ · ไฟล์ขนาดใหญ่", links: tiffs },
    { title: "ไทล์ภาพและดัชนีบล็อก", links: [...indices, ...satellite] },
  ];
}

function Downloads({ group, expand }: { group: Section; expand: boolean }) {
  const [limit, more] = useState(12);
  return (
    <details open={expand}>
      <summary>
        <ChevronDown size={16} aria-hidden />
        {group.title}
        <span>{group.links.length}</span>
      </summary>
      {group.links.slice(0, limit).map((item) => {
        const remote = item.href.startsWith("https://");
        const Icon = remote ? ArrowUpRight : Download;
        return (
          <a
            key={item.href}
            href={item.href}
            target={remote ? "_blank" : undefined}
            rel={remote ? "noreferrer" : undefined}
            download={
              remote
                ? undefined
                : "geopulse-" + item.href.slice(6).replaceAll("/", "-")
            }
          >
            <span>
              {item.title}
              <small>{item.source}</small>
            </span>
            <span>
              {item.format}
              <Icon size={15} aria-hidden />
            </span>
          </a>
        );
      })}
      {limit < group.links.length && (
        <button type="button" onClick={() => more(limit + 24)}>
          แสดงเพิ่ม · อีก {group.links.length - limit} ไฟล์
        </button>
      )}
    </details>
  );
}

export function Catalog({ rows }: { rows: Row[] }) {
  const [report, setReport] = useState<Report>();
  const [search, setSearch] = useState("");
  const [inventory, setInventory] = useState<Inventory>({});
  const [failed, setFailed] = useState(false);
  const [retry, reload] = useState(0);
  useEffect(() => {
    // Only fetch small, same-origin inventories. Source rasters are opt-in.
    const ctrl = new AbortController();
    fetch("/data/refresh.json", { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error("report");
        const data: Report = await r.json();
        if (!ctrl.signal.aborted) setReport(data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    for (const name of manifests) {
      fetch(`/data/grids/${name}.json`, { signal: ctrl.signal })
        .then(async (response) => {
          if (!response.ok) throw Error(name);
          const list: Raster[] = await response.json();
          if (
            !Array.isArray(list) ||
            list.some((item) => !item.url?.startsWith("https://"))
          )
            throw Error(name);
          if (!ctrl.signal.aborted)
            setInventory((previous) => ({ ...previous, [name]: list }));
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setFailed(true);
        });
    }
    return () => ctrl.abort();
  }, [retry]);
  const sections = useMemo(
    () => catalog(rows, inventory, report),
    [rows, inventory, report],
  );
  const query = search.trim().toLowerCase();
  const tokens = query.split(/\s+/);
  const filtered = sections
    .map(({ title, links }) => ({
      title,
      links: links.filter((item) => {
        const text = [
          title,
          item.title,
          item.source,
          item.tags,
          item.href,
          item.format,
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((word) => text.includes(word));
      }),
    }))
    .filter((g) => g.links.length);
  const loading = Object.keys(inventory).length < manifests.length && !failed;
  const count = filtered.reduce((n, g) => n + g.links.length, 0);
  return (
    <section className="gpCatalog" aria-label="คลังดาวน์โหลด">
      <h3>
        <Files aria-hidden />
        คลังดาวน์โหลด
      </h3>
      {report && !query && <Freshness report={report} />}
      <div>
        <Search size={17} aria-hidden />
        <input
          aria-label="ค้นหาชุดข้อมูล"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาจังหวัด ชุดข้อมูล หรือปี"
        />
        {search && (
          <button
            aria-label="ล้างคำค้น"
            type="button"
            onClick={() => setSearch("")}
          >
            <X />
          </button>
        )}
      </div>
      <small role="status">
        {loading
          ? "กำลังอ่านรายการไฟล์…"
          : count
            ? `พบ ${count.toLocaleString("en-US")} ไฟล์ · เปิดหมวดเพื่อเลือกดาวน์โหลด`
            : "ไม่พบข้อมูล ลองชื่อจังหวัดหรือปีอื่น"}
      </small>
      {failed && (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            reload(retry + 1);
          }}
        >
          อ่านรายการภาพไม่ครบ · ลองอีกครั้ง
        </button>
      )}
      {filtered.map((g) => (
        <Downloads key={g.title + query} group={g} expand={!!query} />
      ))}
    </section>
  );
}
