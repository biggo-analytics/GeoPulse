import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  ArrowLeft,
  Layers,
  Leaf,
  Download,
  ScanSearch,
  ChartColumn,
  Search,
  LocateFixed,
  Plus,
  Minus,
  MapPinned,
  Hospital,
  X,
  BrainCircuit,
  ChevronRight,
} from "lucide-react";
import { type Row, num, population } from "./model.ts";
import { cluster } from "./clusters.ts";
import {
  drawGrid,
  json,
  layers,
  descriptions,
  classes,
  sample,
  buffer,
  type Raster,
  isBuilt,
  epochs,
  type Epoch,
} from "./grids.ts";
import "./local.css";

type Level = "districts" | "areas";
type Totals = [string, number, number, number];
type LocalData = {
  districts: Record<string, Totals>;
  tambons: Record<string, Totals>;
  rows: [string, string, string, number, number, number][];
};
type Site = {
  name: string;
  id: string;
  kind: string;
  address: string;
  lat: number;
  lon: number;
};
type Zone = { code: string; codes: string[]; name: string; district: string };
type Shapes = GeoJSON.FeatureCollection<
  GeoJSON.Polygon | GeoJSON.MultiPolygon,
  Zone
>;
type Cover = Record<
  string,
  { tree: number; built: number; crop: number; water: number }
>;
type Stats = Record<string, Record<number, number>>;
type Auto = {
  sites: Site[];
  shapes: Shapes;
  local: LocalData;
  cover: Cover;
  grid: Stats;
};
const tones = [
  "#213778",
  "#2359b6",
  "#027ed0",
  "#00a9cf",
  "#00c8bc",
  "#54efbe",
];
const types: Exclude<Raster, Epoch>[] = [
  "cover",
  "pop",
  "truecolor",
  "terrain",
  "2016",
  "2012",
];
const swatches: Record<Exclude<Raster, Epoch>, string> = {
  cover: "#44d999",
  pop: "#ff856b",
  truecolor: "#80bcff",
  terrain: "#bfad92",
  "2016": "#ffd778",
  "2012": "#eead64",
};
type Target = { point: L.LatLng; site?: Site };
function textNode(s: string) {
  const el = document.createElement("div");
  el.textContent = s;
  return el;
}
function tableDownload(name: string, lines: (string | number)[][]) {
  const csv = lines
    .map((line) =>
      line.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
let shared: Promise<[LocalData, Cover, Stats]> | undefined;
function sources() {
  shared ??= Promise.all([
    json<LocalData>("local-population"),
    json<Cover>("grids/cover"),
    json<Stats>("grids/analysis"),
  ]).catch((e) => {
    shared = undefined;
    throw e;
  });
  return shared;
}
function localStats(s: Zone, table: Record<string, Totals>) {
  let male = 0,
    female = 0,
    houses = 0;
  for (const key of s.codes) {
    const t = table[key];
    male += t[1];
    female += t[2];
    houses += t[3];
  }
  return { ...s, male, female, houses, total: male + female };
}
type Region = ReturnType<typeof localStats>;
function Metrics({ row }: { row: Region }) {
  return (
    <div className="localStats">
      <div>
        ชาย<b>{num(row.male)}</b>
      </div>
      <div>
        หญิง<b>{num(row.female)}</b>
      </div>
      <div>
        บ้าน<b>{num(row.houses)}</b>
      </div>
    </div>
  );
}
function Footprint({
  point,
  radius,
  selection,
}: {
  point: L.LatLng;
  radius: number;
  selection: Epoch[];
}) {
  const [results, update] = useState<
    { key: Epoch; cell: string; total?: number }[]
  >([]);
  useEffect(() => {
    let current = true;
    update([]);
    Promise.all(
      selection.map(async (key) => {
        try {
          const [cell, area] = await Promise.all([
            sample(key, point),
            buffer(key, point, radius),
          ]);
          return { key, cell, total: area.count ? area.sum : undefined };
        } catch {
          return { key, cell: "โหลดไม่ได้" };
        }
      }),
    ).then((v) => {
      if (current) update(v);
    });
    return () => {
      current = false;
    };
  }, [point, radius, selection]);
  const first = results[0]?.total,
    last = results.at(-1)?.total;
  const change =
    results.length > 1 && first !== undefined && last !== undefined
      ? last - first
      : undefined;
  return (
    <section className="footprint" aria-label="พื้นที่สิ่งปลูกสร้าง" aria-live="polite">
      <strong>พื้นที่สิ่งปลูกสร้าง · GHSL</strong>
      <small>ค่าประมาณต่อช่อง ~90 ม. และผลรวมในรัศมี</small>
      {results.length ? (
        <>
          <table>
            <thead>
              <tr>
                <th>พ.ศ.</th>
                <th> ณ จุด</th>
                <th>ในรัศมี</th>
              </tr>
            </thead>
            <tbody>
              {results.map(({ key, cell, total }) => (
                <tr key={key}>
                  <th scope="row">{layers[key].slice(-4)}</th>
                  <td>{cell}</td>
                  <td>{total === undefined ? "—" : num(total) + " ตร.ม."}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {change !== undefined && (
            <div className="field">
              ผลต่าง {layers[results[0].key].slice(-4)}–
              {layers[results.at(-1)!.key].slice(-4)}
              <b>
                {change > 0 ? "+" : ""}
                {num(change)} ตร.ม.
              </b>
            </div>
          )}
        </>
      ) : (
        <p>กำลังวิเคราะห์…</p>
      )}
    </section>
  );
}
function Inspector({
  selection,
  target,
  sites,
  clear,
  radius,
  rad,
}: {
  selection: Epoch[];
  target: Target;
  sites: Site[];
  clear: () => void;
  radius: number;
  rad: (n: number) => void;
}) {
  const [detail, set] = useState<string[]>([]);
  const { point, site } = target;

  const near = useMemo(
    () =>
      sites
        .map((s) => ({ ...s, d: point.distanceTo([s.lat, s.lon]) }))
        .sort((a, b) => a.d - b.d),
    [sites, point],
  );
  useEffect(() => {
    let active = true;
    set([]);
    async function run() {
      const [pop, cover, cls, z, night] = await Promise.allSettled([
        buffer("pop", point, radius),
        buffer("cover", point, radius),
        sample("cover", point),
        sample("terrain", point),
        sample("2016", point),
      ]);
      if (!active) return;
      const a = pop.status === "fulfilled" ? pop.value : undefined;
      const b = cover.status === "fulfilled" ? cover.value : undefined;
      set([
        cls.status === "fulfilled" ? cls.value : "ภาพ 10 ม. ไม่พร้อม",
        z.status === "fulfilled" ? z.value : "—",
        night.status === "fulfilled" ? night.value : "—",
        a?.count ? num(a.sum, 1) + " คน" : "ไม่มีข้อมูล",
        b?.count ? num((b.trees / b.count) * 100, 1) + "%" : "—",
        b?.count ? num((b.built / b.count) * 100, 1) + "%" : "—",
        b?.count ? num((b.water / b.count) * 100, 1) + "%" : "—",
        b?.count ? num(b.count) : "—",
      ]);
    }
    void run();
    return () => {
      active = false;
    };
  }, [point, radius]);
  return (
    <div className="inspect">
      <div className="between">
        <h3>
          <ScanSearch />
          วิเคราะห์รอบจุด
        </h3>
        <button title="ปิดผลวิเคราะห์" onClick={clear}>
          <X />
        </button>
      </div>
      {site && (
        <p>
          <b>{site.name}</b>
          <br />
          {site.address}
        </p>
      )}
      <small>
        {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
      </small>
      <div className="pills">
        {[250, 500, 1000].map((n) => (
          <button
            key={n}
            className={n === radius ? "on" : ""}
            onClick={() => {
              rad(n);
            }}
          >
            {n} ม.
          </button>
        ))}
      </div>
      {detail.length ? (
        <div aria-live="polite">
          {[
            "ประเภทพื้นที่ ณ จุด • 2564",
            "ความสูงภูมิประเทศ",
            "แสงไฟ ณ จุด • 2559",
            "ประชากรในรัศมี • 2568",
            "ไม้ยืนต้น",
            "สิ่งปลูกสร้าง",
            "น้ำ",
            "พิกเซล 10 ม. ที่วิเคราะห์",
          ].map((s, i) => (
            <div key={s} className="field">
              {s}
              <b>{detail[i]}</b>
            </div>
          ))}
          <div className="field">
            สถานบริการในรัศมี • ในจังหวัด
            <b>{near.filter((s) => s.d <= radius).length} แห่ง</b>
          </div>
          {near.length > 0 && (
            <p>
              ใกล้สุดในจังหวัดตามประเภทที่เลือก • {near[0].name} (
              {num(near[0].d / 1000, 2)} กม.)
            </p>
          )}
          {selection.length > 0 && (
            <Footprint point={point} radius={radius} selection={selection} />
          )}
          <a
            className="link siteExport"
            href={"/data/overlays/" + radius + ".csv"}
            download={"geopulse-services-" + radius + "m.csv"}
          >
            <Download aria-hidden /> CSV รอบจุดบริการทั้งประเทศ · {radius} ม.
          </a>
          <small>
            นับเฉพาะช่องกริดที่มีค่าในวงกลม ไม่ตัดตามเขตปกครอง ระยะทางเป็นเส้นตรง
          </small>
        </div>
      ) : (
        <p>กำลังวิเคราะห์ภาพและกริด…</p>
      )}
    </div>
  );
}
export default function Local({
  rows,
  code,
  go,
  exit,
  downloads,
}: {
  rows: Row[];
  code: string;
  go: (code: string) => void;
  exit: () => void;
  downloads: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [map, ready] = useState<L.Map>();
  const [level, choose] = useState<Level>("districts");
  const [loaded, fill] = useState<Auto & { code: string; level: Level }>();
  const data =
    loaded?.level === level && loaded.code === code ? loaded : undefined;
  const [active, check] = useState<Raster[]>(["cover"]);
  const selection = useMemo(
    () => epochs.filter((m) => active.includes(m)),
    [active],
  );
  const rasters = useRef(new Map<Raster, ReturnType<typeof drawGrid>>());
  function toggle(m: Raster) {
    check((a) => (a.includes(m) ? a.filter((v) => v !== m) : [...a, m]));
  }
  const [opacity, fade] = useState(0.78);
  const [opacityByLayer, adjust] = useState<Partial<Record<Raster, number>>>(
    {},
  );
  const [pins, show] = useState(true);
  const [kind, filter] = useState("");
  const [query, search] = useState("");
  const [zone, select] = useState("");
  const [target, inspect] = useState<Target>();
  const [radius, rad] = useState(500);
  const [zoom, scale] = useState(0);
  const [error, warn] = useState("");
  const [retry, reload] = useState(0);
  const [fold, collapse] = useState(window.innerWidth < 980);
  const [lower, expand] = useState(false);
  const [housing, houses] = useState(false);
  const row = rows.find((r) => r.code === code)!;
  const side = useRef<HTMLDivElement>(null);
  const markers = useRef<L.FeatureGroup | undefined>(undefined);
  const shapes = useRef<L.GeoJSON | undefined>(undefined);
  const picked = useRef<Record<string, L.Polygon>>({});
  const [panel, section] = useState<"area" | "ai" | "sites">("area");
  const [paint, overlay] = useState(false);
  function resetSelection() {
    select("");
    inspect(undefined);
    search("");
    expand(false);
    section("area");
  }
  useEffect(() => {
    const m = L.map(ref.current!, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 7,
      maxZoom: 18,
      zoomSnap: 0.25,
      preferCanvas: true,
      maxBounds: [
        [1, 90],
        [26, 114],
      ],
    }).setView([13.75, 100.51], 10);
    L.imageOverlay(
      "/data/relief.webp",
      [
        [-5.615985, 78.75],
        [27.059126, 123.75],
      ],
      { opacity: 0.65, pane: "tilePane" },
    ).addTo(m);
    m.on("zoomend", () => scale(m.getZoom()));
    scale(m.getZoom());
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(m);
    ready(m);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(ref.current!);
    return () => {
      ro.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    let current = true;
    fill(undefined);
    warn("");
    resetSelection();
    filter("");
    Promise.all([
      sources(),
      json<Shapes>(level + "/" + code),
      json<Site[]>("facilities/" + code),
    ])
      .then(([[local, cover, grid], shapes, sites]) => {
        if (current) fill({ local, cover, grid, shapes, sites, code, level });
      })
      .catch(() => {
        if (current) warn("โหลดข้อมูลพื้นที่ไม่ได้");
      });
    return () => {
      current = false;
    };
  }, [level, code, retry]);
  const groups = useMemo(
    () => (data ? cluster(rows, data.cover) : []),
    [rows, data],
  );
  const group = groups.find((g) => g.members.includes(code));
  const sorted = useMemo(() => {
    if (!data) return [];
    const dict =
      level === "districts" ? data.local.districts : data.local.tambons;
    return data.shapes.features
      .map((f) => localStats(f.properties, dict))
      .sort((a, b) => (housing ? b.houses - a.houses : b.total - a.total));
  }, [data, level, housing]);
  const current = sorted.find((s) => s.code === zone);
  const sites = useMemo(
    () => data?.sites.filter((s) => !kind || s.kind === kind) ?? [],
    [data, kind],
  );
  const shown = sorted.filter((s) =>
    (s.name + s.district + s.codes.join()).includes(query.trim()),
  );
  const total = population(row, 2025);
  function focus(p: L.LatLng, site?: Site) {
    if (map && map.getZoom() < 12) map.setView(p, 13, { animate: false });
    inspect({ point: p, site });
    search("");
    rad(500);
    section("area");
    expand(true);
    side.current?.scrollTo(0, 0);
  }
  function fit() {
    if (shapes.current)
      map?.fitBounds(shapes.current.getBounds(), {
        paddingTopLeft: [26, 25],
        paddingBottomRight: [window.innerWidth > 1150 ? 215 : 26, 65],
      });
  }
  useEffect(() => {
    if (!map || !data) return;
    const ranks = new Map(sorted.map((s) => [s.code, s]));
    const byCode: Record<string, L.Polygon> = {};
    const layer = L.geoJSON<Zone>(data.shapes, {
      style: { bubblingMouseEvents: false },
      onEachFeature: (f, l) => {
        const s = ranks.get(f.properties.code)!;
        const item = l as L.Polygon;
        byCode[s.code] = item;
        item.bindTooltip(
          textNode(
            s.name +
              " · " +
              num(housing ? s.houses : s.total) +
              (housing ? " หลัง" : " คน"),
          ),
          { sticky: true },
        );
        item.on("click", (e: L.LeafletMouseEvent) => {
          select(s.code);
          focus(e.latlng);
        });
      },
    }).addTo(map);
    picked.current = byCode;
    shapes.current = layer;
    fit();
    return () => {
      layer.remove();
      shapes.current = undefined;
    };
  }, [map, data, sorted]);
  useEffect(() => {
    sorted.forEach((r, i) =>
      picked.current[r.code]?.setStyle({
        color: r.code === zone ? "#fff" : "#b0dcef",
        weight: r.code === zone ? 2.5 : 1,
        opacity: r.code === zone ? 1 : 0.68,
        fillColor: tones[5 - Math.floor((i / sorted.length) * 6)],
        fillOpacity: !active.length
          ? 0.84
          : paint
            ? 0.45
            : r.code === zone
              ? 0.16
              : 0.025,
      }),
    );
    if (zone) picked.current[zone]?.bringToFront();
    // Leaflet canvas hit tests follow the draw order.
    markers.current?.bringToFront();
  }, [map, sorted, active, zone, paint]);
  useEffect(() => {
    if (!map || !data || !pins) return;
    const g = L.featureGroup().addTo(map);
    markers.current = g;
    for (const site of sites) {
      const p = L.latLng(site.lat, site.lon);
      L.circleMarker(p, {
        radius: 4,
        weight: 1.5,
        color: "#ffeff9",
        fillColor: "#e73b83",
        fillOpacity: 1,
        bubblingMouseEvents: false,
      })
        .bindTooltip(textNode(site.name))
        .on("click", () => {
          select("");
          focus(p, site);
        })
        .addTo(g);
    }
    return () => {
      markers.current = undefined;
      g.remove();
    };
  }, [map, data, pins, sites]);
  useEffect(() => {
    if (!map || !target) return;
    const ring = L.circle(target.point, {
      radius,
      weight: 2,
      dashArray: "6 4",
      color: "#fff",
      fillColor: "#2cf7ff",
      fillOpacity: 0.12,
      interactive: false,
    }).addTo(map);
    const marker = L.circleMarker(target.point, {
      radius: 5,
      color: "#fff",
      fillColor: "#03cfff",
      fillOpacity: 1,
      interactive: false,
    }).addTo(map);
    return () => {
      ring.remove();
      marker.remove();
    };
  }, [map, target, radius]);
  useEffect(() => {
    if (!map) return;
    const pick = (e: L.LeafletMouseEvent) => {
      select("");
      focus(e.latlng);
    };
    map.on("click", pick);
    return () => {
      map.off("click", pick);
    };
  }, [map]);
  useEffect(() => {
    if (!map || !data) return;
    let current = true;
    warn("");
    const views = rasters.current;
    active.forEach((m, i) =>
      views.set(
        m,
        drawGrid(map, m, i, 1, () => {
          if (current) warn("โหลดกริดบางส่วนไม่ได้ • ลองซูมออกหรือโหลดซ้ำ");
        }),
      ),
    );
    return () => {
      current = false;
      views.forEach((v) => v.remove());
      views.clear();
    };
  }, [map, data, active]);
  useEffect(() => {
    rasters.current.forEach((view, m) =>
      view.setOpacity(opacityByLayer[m] ?? opacity),
    );
  }, [map, data, active, opacity, opacityByLayer]);
  const place = current ?? {
    male: row.pop[2025][0],
    female: row.pop[2025][1],
    houses: row.houses[2025],
    name: row.name,
    total,
    code,
    codes: [code],
    district: "",
  };
  const imageStats = data?.cover[code];
  const selectedSites = sites.filter((s) =>
    (s.name + s.address).includes(query.trim()),
  );
  const legend = Object.keys(classes).map(Number);
  return (
    <div className="local">
      <div className="localBar">
        <button title="กลับสู่ Atlas" onClick={exit}>
          <ArrowLeft /> Atlas
        </button>
        <select
          aria-label="จังหวัดพื้นที่"
          value={code}
          onChange={(e) => go(e.target.value)}
        >
          {[...rows]
            .sort((a, b) => a.name.localeCompare(b.name, "th"))
            .map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
        </select>
        <div className="pills">
          {(["districts", "areas"] as Level[]).map((v) => (
            <button
              key={v}
              className={v === level ? "on" : ""}
              onClick={() => choose(v)}
            >
              {v === "areas" ? "ตำบล" : "อำเภอ"}
            </button>
          ))}
        </div>
        <button
          className="toggleLocal"
          title="ชั้นข้อมูลพื้นที่"
          onClick={() => collapse(!fold)}
        >
          <Layers />
        </button>
      </div>
      <div className="localMap" ref={ref} aria-label="แผนที่รายละเอียดพื้นที่" />
      <div className={"localSide " + (lower ? "lowerOpen" : "")} ref={side}>
        <button className="expandSide" onClick={() => expand(!lower)}>
          {lower ? "กลับไปแผนที่" : "ข้อมูลและผลวิเคราะห์"} <ChevronRight />
        </button>
        <div className="sections">
          {(
            [
              ["area", "พื้นที่"],
              ["sites", "สถานบริการ"],
              ["ai", "AI วิเคราะห์"],
            ] as const
          ).map(([k, s]) => (
            <button
              key={k}
              className={k === panel ? "on" : ""}
              onClick={() => {
                section(k);
                search("");
                inspect(undefined);
              }}
            >
              {s}
            </button>
          ))}
        </div>
        {!data && !error && <p>กำลังโหลดข้อมูล…</p>}
        {data && panel === "area" && (
          <>
            {target && (
              <Inspector
                selection={selection}
                target={target}
                sites={sites}
                clear={() => inspect(undefined)}
                radius={radius}
                rad={rad}
              />
            )}
            <div className="zoneHead between">
              <h2>{place.name}</h2>
              {current && (
                <button
                  title="ยกเลิกพื้นที่"
                  onClick={() => {
                    resetSelection();
                    fit();
                  }}
                >
                  <X />
                </button>
              )}
            </div>
            <small>
              {current && level === "areas" ? place.district + " • " : ""}
              ทะเบียนราษฎร พ.ศ. 2568
            </small>
            <div className="big">
              {num(place.total)} <span>คน</span>
            </div>
            <Metrics row={place} />
            {place.codes.length > 1 && (
              <p>รวม {place.codes.length} แขวงตามรูปแปลงเดิม</p>
            )}
            {current && level === "districts" && (
              <button className="link" onClick={() => choose("areas")}>
                สำรวจระดับตำบล <ChevronRight />
              </button>
            )}
            <div className="between listTitle">
              <h3>
                <ChartColumn />
                {sorted.length} {level === "areas" ? "พื้นที่ตำบล" : "อำเภอ / เขต"}
              </h3>
              <button
                title="ดาวน์โหลดข้อมูลพื้นที่"
                onClick={() =>
                  tableDownload("geopulse-" + code + "-" + level, [
                    [
                      "codes",
                      "name",
                      "district",
                      "male",
                      "female",
                      "total",
                      "houses",
                    ],
                    ...sorted.map((v) => [
                      v.codes.join("|"),
                      v.name,
                      v.district,
                      v.male,
                      v.female,
                      v.total,
                      v.houses,
                    ]),
                  ])
                }
              >
                <Download />
              </button>
            </div>
            <div className="pills">
              <button
                className={!housing ? "on" : ""}
                onClick={() => houses(false)}
              >
                ประชากร
              </button>
              <button
                className={housing ? "on" : ""}
                onClick={() => houses(true)}
              >
                บ้าน
              </button>
            </div>
          </>
        )}
        {panel === "sites" && (
          <>
            <div className="listTitle">
              <h3>
                <Hospital />
                {sites.length} จุดในจังหวัด
              </h3>
              <p>สพร. ปี 2563 • เฉพาะพิกัดที่ตรวจสอบได้</p>
            </div>
            <select
              aria-label="ประเภทสถานบริการ"
              value={kind}
              onChange={(e) => {
                filter(e.target.value);
                show(true);
              }}
            >
              <option value="">ทุกประเภท</option>
              {[...new Set(data?.sites.map((s) => s.kind))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </>
        )}
        {panel !== "ai" && data && (
          <>
            <label className="areaSearch">
              <Search size={16} />
              <input
                aria-label="ค้นหาในพื้นที่"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder={
                  panel === "sites" ? "ค้นหาสถานบริการ…" : "ค้นหาชื่อหรือรหัสพื้นที่…"
                }
              />
            </label>
            {panel === "area"
              ? shown.map((s) => (
                  <button
                    key={s.code}
                    className={"localRow " + (s.code === zone ? "chosen" : "")}
                    onClick={() => {
                      select(s.code);
                      inspect(undefined);
                      expand(false);
                      side.current?.scrollTo(0, 0);
                      map?.fitBounds(picked.current[s.code].getBounds(), {
                        padding: [42, 42],
                        maxZoom: 15,
                      });
                    }}
                  >
                    <span>{s.name}</span>
                    <b>{num(housing ? s.houses : s.total)}</b>
                  </button>
                ))
              : selectedSites.map((s) => (
                  <button
                    key={s.id}
                    className="localRow"
                    onClick={() => {
                      const p = L.latLng(s.lat, s.lon);
                      show(true);
                      select("");
                      map?.setView(p, 15);
                      focus(p, s);
                    }}
                  >
                    <span>{s.name}</span>
                    <ChevronRight />
                  </button>
                ))}
            {!(panel === "area" ? shown : selectedSites).length && (
              <p>ไม่พบข้อมูล</p>
            )}
          </>
        )}
        {panel === "ai" && imageStats && data && group && (
          <>
            <div className="listTitle">
              <h3>
                <Leaf />
                พื้นที่จากภาพดาวเทียม
              </h3>
              <p>{row.name} • ESA WorldCover 2564</p>
            </div>
            {(
              [
                ["tree", "ไม้ยืนต้น", 10],
                ["crop", "เกษตร", 40],
                ["built", "สิ่งปลูกสร้าง", 50],
                ["water", "น้ำ", 80],
              ] as const
            ).map(([k, t, i]) => (
              <div className="percentRow" key={k}>
                <div className="between">
                  {t}
                  <b>{num(imageStats[k], 2)}%</b>
                </div>
                <i
                  style={{
                    background: classes[i][1],
                    width: imageStats[k] + "%",
                  }}
                />
              </div>
            ))}
            <div className="field">
              WorldPop 2568 <b>{num(data.grid[code][2025])} คน</b>
            </div>
            <div className="field">
              ทะเบียน 2568 <b>{num(total)} คน</b>
            </div>
            <div className="field">
              สัดส่วนคนจน 2568
              <b>
                {row.poverty?.[2025] == null
                  ? "ไม่มีการเผยแพร่"
                  : num(row.poverty[2025], 2) + "%"}
              </b>
            </div>
            <p>
              WorldPop เป็นแบบจำลอง ผลต่างจากทะเบียนไม่ใช่จำนวนประชากรแฝง
              อัตราความยากจนมาจาก สศช. ระดับจังหวัดเท่านั้น
            </p>
            <div className="listTitle">
              <h3>
                <BrainCircuit />
                จังหวัดลักษณะใกล้กัน
              </h3>
              <p>จัดกลุ่มด้วย K-means 5 กลุ่ม จากข้อมูล 6 ตัวแปร</p>
              <b>{group.summary}</b>
            </div>
            <div className="field">
              เฉลี่ยไม้ยืนต้นในกลุ่ม <b>{num(group.means.tree, 1)}%</b>
            </div>
            <div className="field">
              เฉลี่ยสิ่งปลูกสร้างในกลุ่ม <b>{num(group.means.built, 1)}%</b>
            </div>
            {group.members
              .filter((c) => c !== code)
              .map((c) => (
                <button className="localRow" key={c} onClick={() => go(c)}>
                  {rows.find((r) => r.code === c)?.name}
                  <ChevronRight />
                </button>
              ))}
          </>
        )}
      </div>
      <div className={"panel overlays " + (fold ? "collapsed" : "")}>
        <button className="between" onClick={() => collapse(!fold)}>
          <h3>
            <Layers />
            ซ้อนชั้นข้อมูล
          </h3>
          {fold ? <Plus /> : <Minus />}
        </button>
        {!fold && (
          <>
            {types.map((m) => (
              <label className="gridToggle" key={m}>
                <i style={{ background: swatches[m] }} />
                {layers[m]}
                <input
                  type="checkbox"
                  checked={active.includes(m)}
                  onChange={() => toggle(m)}
                />
              </label>
            ))}
            <div className="builtLayers">
              <strong>สิ่งปลูกสร้าง · GHSL</strong>
              <small>เลือกปี พ.ศ. เพื่อซ้อนและเทียบพื้นที่</small>
              <div>
                {epochs.map((m) => (
                  <button
                    key={m}
                    aria-pressed={active.includes(m)}
                    aria-label={layers[m]}
                    onClick={() => toggle(m)}
                  >
                    {layers[m].slice(-4)}
                  </button>
                ))}
              </div>
            </div>
            <label className="gridToggle">
              <i style={{ background: "#ff67ac" }} />
              สถานบริการ
              <input
                type="checkbox"
                checked={pins}
                onChange={() => show(!pins)}
              />
            </label>
            <label className="gridToggle">
              <i style={{ background: "#17cede" }} />
              สีตามอันดับพื้นที่
              <input
                type="checkbox"
                checked={paint || !active.length}
                disabled={!active.length}
                onChange={() => overlay(!paint)}
              />
            </label>
            <label className="opacity">
              ความทึบ {Math.round(opacity * 100)}%
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => {
                  fade(+e.target.value);
                  adjust({});
                }}
              />
            </label>
            {active.length > 1 && (
              <details>
                <summary>ความทึบแยกชั้น</summary>
                {active.map((m) => (
                  <label className="opacity" key={m}>
                    {layers[m]}
                    <input
                      aria-label={"ปรับ " + layers[m]}
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={opacityByLayer[m] ?? opacity}
                      onChange={(e) =>
                        adjust({ ...opacityByLayer, [m]: +e.target.value })
                      }
                    />
                  </label>
                ))}
              </details>
            )}
            <small>
              {active
                .map((k) => (isBuilt(k) ? layers[k] : descriptions[k]))
                .join(" • ") || "สีเรียงตามอันดับจากน้อยไปมาก"}
              {active.length > 1 ? " • ชั้นที่เปิดล่าสุดอยู่บนสุด" : ""}
            </small>
            <button className="link" onClick={downloads}>
              <Download />
              ดาวน์โหลดและที่มา
            </button>
          </>
        )}
      </div>
      <div className="localTools panel">
        <button title="ซูมเข้า" onClick={() => map?.zoomIn()}>
          <Plus />
        </button>
        <button title="ซูมออก" onClick={() => map?.zoomOut()}>
          <Minus />
        </button>
        <button title="พอดีจังหวัด" onClick={fit}>
          <LocateFixed />
        </button>
      </div>
      {error && (
        <button
          className="localError panel"
          onClick={() => reload((v) => v + 1)}
        >
          {error} • ลองอีกครั้ง
        </button>
      )}
      <div className="localKey panel">
        <small>
          <MapPinned size={15} /> คลิกเพื่อวิเคราะห์รอบจุด • ซูม {Math.floor(zoom)}
          {active.includes("cover") && (zoom >= 13 ? " • 10 ม." : " • 80 ม.")}
        </small>
        {active.includes("cover") && (
          <div className="labels">
            {legend
              .filter((k) => k !== 70 && k !== 100)
              .map((k) => (
                <span key={k}>
                  <i style={{ background: classes[k][1] }} />
                  {classes[k][0]}
                </span>
              ))}
          </div>
        )}
        {active.includes("pop") && (
          <small>
            WorldPop • <i className="ramp" /> 0 ถึง 54+ คน/ช่อง •
            โปร่งใสเมื่อไม่มีค่าหรือศูนย์
          </small>
        )}
        {selection.length > 0 && (
          <small>
            JRC GHSL ~90 ม. • <i className="ramp builtRamp" /> 1 ถึง 8,000+
            ตร.ม./ช่อง • ศูนย์หรือไม่มีค่าแสดงโปร่งใส
          </small>
        )}
      </div>
      <button className="credit" onClick={downloads}>
        © GeoThai · RTSD/OCHA · ESA WorldCover · WorldPop · JRC · NASA · Mapzen
      </button>
    </div>
  );
}
