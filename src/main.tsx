import { readArea, writeArea } from "./localRoute.ts";
import { lazy, Suspense } from "react";

import { Catalog } from "./Catalog.tsx";
import { ScanSearch } from "lucide-react";
const Local = lazy(() => import("./Local.tsx"));
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, useMemo, type ReactNode } from "react";
import {
  Map,
  Users,
  Activity,
  FlaskConical,
  Sparkles,
  Database,
  Download,
  Search,
  Layers,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  ArrowUpRight,
  Send,
  MapPin,
  Hospital,
  ChevronUp,
  BarChart3,
  ArrowUpDown,
  Menu,
  Info,
  ArrowLeft,
} from "lucide-react";
import { loadData, type Data } from "./data.ts";
import {
  editions,
  type Row,
  type Metric,
  type Hospital as Site,
  metrics,
  fmt,
  combine,
  simulate,
  defaults,
  csv,
  value,
  period,
} from "./model.ts";
import { Panels, Timeline, icons, type Mode } from "./Panels.tsx";
import { MapView } from "./Map.tsx";
import { answer } from "./assistant.ts";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-500.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import "@fontsource/noto-sans-thai/thai-700.css";
import "./style.css";

const tabs = {
  Atlas: Map,
  People: Users,
  Access: Hospital,
  Signals: Activity,
  "Policy Lab": FlaskConical,
};
const initialMetric: Record<Mode, Metric> = {
  Atlas: "pop",
  People: "pop",
  Access: "access",
  Signals: "gpp",
  "Policy Lab": "policy",
};
const layers: Metric[] = ["pop", "density", "houses", "gpp", "access", "light"];
const latest = (m: Metric) => period(m).at(-1)!;
const sources = [
  [
    "ความยากจน • 2554–" + (editions.poverty + 543),
    "สศช. ตาราง 1.5 และ 1.2 พื้นที่ที่ตัวอย่างไม่เพียงพอไม่มีค่า",
    "https://www.nesdc.go.th/?p=74805&ddl=124197",
  ],
  [
    "พื้นที่สิ่งปลูกสร้าง • 2543–2563",
    "JRC GHS-BUILT-S R2023A • CC BY 4.0",
    "https://doi.org/10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA",
  ],
  [
    "สิ่งปกคลุมดิน • 2564",
    "ESA WorldCover 2021 v200 • Sentinel-1 และ Sentinel-2 • CC BY 4.0",
    "https://doi.org/10.5281/zenodo.7254221",
  ],
  [
    "กริดประชากร • 2568 และ " + (editions.projection + 543),
    "WorldPop R2025A • กริดค่าประมาณ • CC BY 4.0",
    "https://www.worldpop.org/",
  ],
  [
    "ขอบเขตท้องถิ่น",
    "GeoThai และ RTSD/OCHA • CC BY 3.0 IGO และ GeoThai/data • CC BY 4.0",
    "https://github.com/GeoThai/boundaries",
  ],
  [
    "ประชากรและบ้าน • 2554–" + (editions.population + 543),
    "ทะเบียนราษฎร กรมการปกครอง ตรวจยอดปี 2568 กับการเคหะแห่งชาติ จำนวนผู้มีชื่อในทะเบียนอาจต่างจากจำนวนผู้อาศัยจริง",
    "https://data.go.th/dataset/popu2568",
  ],
  [
    "ผลิตภัณฑ์จังหวัด • 2554–" + (editions.gpp + 543),
    "สศช. มูลค่า ณ ราคาประจำปี หน่วยล้านบาท ปี " +
      (editions.gpp + 543) +
      " เป็นข้อมูลเบื้องต้น",
    "https://www.nesdc.go.th/wp-content/uploads/2026/03/GPP-2024-On-Web-1995-2024.xlsx",
  ],
  [
    "โรงพยาบาล • 2565",
    "สรพ. (CC Attribution) เฉพาะรายการที่เปิดใช้งาน ไม่รวมสังกัดเอกชนและศูนย์บริการสาธารณสุข",
    "https://data.go.th/dataset/hospital",
  ],
  [
    "พิกัดโรงพยาบาล • 2563",
    "สพร. CITIZENinfo (CC BY 4.0) จับคู่ได้ 875 แห่ง ใช้เฉพาะสำหรับแสดงตำแหน่ง",
    "https://data.go.th/dataset/health-citizeninfo",
  ],
  [
    "ภาพแสงไฟ • 2559",
    "NASA GIBS / VIIRS Black Marble นับสัดส่วนพิกเซลสีแดงตั้งแต่ 80 จาก 255 ในภาพที่แสดงผล ไม่ใช่ค่ารังสีที่สอบเทียบแล้ว",
    "https://www.earthdata.nasa.gov/data/tools/worldview/black-marble",
  ],
  [
    "ขอบเขตและเนื้อที่จังหวัด",
    "กรมการปกครอง ผ่าน chingchai/OpenGISData-Thailand (CC BY 4.0) ลดรายละเอียดเส้นขอบ พื้นที่เป็นค่าประมาณ",
    "https://github.com/chingchai/OpenGISData-Thailand",
  ],
  [
    "แผนที่ฐาน",
    "Natural Earth และข้อมูลความสูงจาก Mapzen Terrain Tiles ปรับสีและคำนวณเงาภูมิประเทศ",
    "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
  ],
];
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className="between modalHead">
          <h2>{title}</h2>
          <button title="ปิด" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Assistant({
  cover,
  nationalPoverty,
  rows,
  selected,
  year,
}: {
  rows: Row[];
  selected: string;
  cover: Data["cover"];
  nationalPoverty: Row["poverty"];
  year: number;
}) {
  const [log, update] = useState<string[]>([]);
  const [q, type] = useState("");
  const thread = useRef<HTMLDivElement>(null);
  function ask(s: string) {
    if (s.trim()) {
      update([
        ...log,
        s.trim(),
        answer(s, rows, year, selected, { cover, nationalPoverty }),
      ]);
      type("");
    }
  }
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [log]);
  return (
    <>
      <p>
        ค้นและคำนวณจากข้อมูลในเครื่องด้วยการจับคู่คำภาษาไทย รองรับคำถามเชิงตัวเลขในชุดข้อมูล
        ไม่ส่งคำถามออกจากเบราว์เซอร์
      </p>
      <div ref={thread} className="thread" aria-live="polite">
        {!log.length &&
          [
            "จังหวัดไหนมีประชากรมากที่สุด",
            "เปรียบเทียบประชากรเชียงใหม่กับภูเก็ต",
            "GPP ชลบุรี ปี 2567",
            "จังหวัดไหนมีโรงพยาบาลมากที่สุด",
            "จังหวัดไหนมีสัดส่วนคนจนมากที่สุด",
            "จังหวัดไหนมีไม้ยืนต้นมากที่สุด",
          ].map((a) => (
            <button className="prompt" key={a} onClick={() => ask(a)}>
              {a}
              <ArrowUpRight size={17} />
            </button>
          ))}
        {log.map((s, i) => (
          <div key={i} className={i % 2 ? "result" : "question"}>
            {s}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input
          autoFocus
          aria-label="คำถาม"
          maxLength={500}
          placeholder="ถามเกี่ยวกับข้อมูลจังหวัด..."
          value={q}
          onChange={(e) => type(e.target.value)}
        />
        <button type="submit" title="ส่งคำถาม" disabled={!q.trim()}>
          <Send size={18} />
        </button>
      </form>
    </>
  );
}
function SearchBox({
  rows,
  choose,
}: {
  rows: Row[];
  choose: (s: string) => void;
}) {
  const [q, set] = useState(""),
    [open, toggle] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const filtered = rows.filter((r) =>
    (r.name + r.en + r.code + (r.code === "10" ? "กทม" : ""))
      .toLowerCase()
      .includes(q.toLowerCase().trim()),
  );
  function pick(c: string) {
    choose(c);
    set("");
    toggle(false);
    ref.current?.blur();
  }
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  return (
    <div
      className="search panel"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          toggle(false);
          (document.activeElement as HTMLElement)?.blur();
        }
      }}
    >
      <Search size={18} />
      <input
        aria-label="ค้นหาจังหวัด"
        ref={ref}
        placeholder="ค้นหาจังหวัด..."
        autoComplete="off"
        onFocus={() => toggle(true)}
        value={q}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && filtered.length) pick(filtered[0].code);
          if (e.key === "ArrowDown") {
            e.preventDefault();
            e.currentTarget.parentElement
              ?.querySelector<HTMLButtonElement>(".searchList button")
              ?.focus();
          }
        }}
      />
      {q ? (
        <button
          title="ล้างคำค้น"
          onClick={() => {
            set("");
            ref.current?.focus();
          }}
        >
          <X size={16} />
        </button>
      ) : (
        <kbd>⌘ K</kbd>
      )}
      {open && (
        <div
          className="searchList panel"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const elem = e.target as HTMLElement;
              const next =
                e.key === "ArrowDown"
                  ? elem.nextElementSibling
                  : elem.previousElementSibling;
              if (next) (next as HTMLElement).focus();
              else ref.current?.focus();
            }
          }}
        >
          {!q && (
            <button onClick={() => pick("")}>
              <span className="flag" />
              ประเทศไทย
            </button>
          )}
          {filtered.map((r) => (
            <button key={r.code} onClick={() => pick(r.code)}>
              <MapPin size={14} />
              {r.name} <small>{r.en}</small>
            </button>
          ))}
          {!filtered.length && <p>ไม่พบจังหวัด</p>}
        </div>
      )}
    </div>
  );
}
function App({
  data: { features, rows, cover, nationalPoverty },
}: {
  data: Data;
}) {
  const [view] = useState(() => {
    const state = new URLSearchParams(location.hash.slice(1));
    const mode =
      (Object.keys(tabs) as Mode[]).find((m) => m === state.get("mode")) ??
      "Atlas";
    const available: Metric[] =
      mode === "Atlas"
        ? ["pop", "density", "houses"]
        : mode === "Signals"
          ? ["gpp", "light", "growth", "built", "poverty"]
          : [initialMetric[mode]];
    const metric =
      available.find((m) => m === state.get("layer")) ?? initialMetric[mode];
    const year = Number(state.get("year"));
    const code = rows.find((r) => r.code === state.get("province"))?.code ?? "";
    const params = { ...defaults };
    for (const [name, min, max, step] of [
      ["budget", 0, 5000, 25],
      ["cost", 5, 100, 5],
      ["target", 10000, 150000, 5000],
    ] as const) {
      const n = Number(state.get(name));
      if (state.has(name) && n >= min && n <= max && n % step === 0)
        params[name] = n;
    }
    return {
      mode,
      metric,
      code,
      area: readArea(state, code),
      year: period(metric).includes(year) ? year : latest(metric),
      params,
    };
  });
  const [area, setArea] = useState(view.area);
  const [local, explore] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get("view") === "local",
  );
  const [mode, tab] = useState<Mode>(view.mode),
    [metric, layer] = useState<Metric>(view.metric),
    [year, setYear] = useState(view.year);
  const [selected, set] = useState(view.code),
    [focus, aim] = useState(0),
    [reset, recenter] = useState(0);
  const [modal, show] = useState(""),
    [expanded, expand] = useState(false),
    [reverse, sort] = useState(false);
  const [params, setParams] = useState(view.params),
    [sites, setSites] = useState<Site[]>([]),
    [locations, toggle] = useState(true);
  const [mobile, small] = useState(window.innerWidth <= 800),
    [drawer, open] = useState(false),
    [menu, nav] = useState(false),
    [catalog, list] = useState(!mobile);
  const [err, error] = useState(false);
  const sidebar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        nav(false);
        open(false);
        expand(false);
        list(window.innerWidth > 800);
      }
    };
    window.addEventListener("keydown", escape);
    const media = matchMedia("(max-width:800px)");
    function adapt() {
      small(media.matches);
      list(!media.matches);
      open(false);
      nav(false);
    }
    media.addEventListener("change", adapt);
    return () => {
      media.removeEventListener("change", adapt);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    if (mode === "Access" && !sites.length) {
      error(false);
      fetch("/data/hospitals.json")
        .then((r) => r.json())
        .then(setSites)
        .catch(() => error(true));
    }
  }, [mode]);
  useEffect(() => {
    const paramsURL = new URLSearchParams({
      mode,
      layer: metric,
      year: String(year),
    });
    if (local) writeArea(paramsURL, area);
    if (selected) paramsURL.set("province", selected);
    if (metric === "policy")
      for (const [name, v] of Object.entries(params))
        paramsURL.set(name, String(v));
    const atHome =
      !local &&
      !selected &&
      mode === "Atlas" &&
      metric === "pop" &&
      year === latest("pop");
    const timer = setTimeout(
      () =>
        history.replaceState(
          null,
          "",
          location.pathname + (atHome ? "" : "#" + paramsURL),
        ),
      120,
    );
    return () => clearTimeout(timer);
  }, [mode, metric, year, selected, params, local, area]);
  const country = useMemo(
    () => combine(rows, nationalPoverty),
    [rows, nationalPoverty],
  );
  const region = rows.find((r) => r.code === selected) ?? country;
  const scenario = useMemo(() => simulate(rows, params), [rows, params]);
  const values = Object.fromEntries(
    rows.map((r) => [r.code, value(r, metric, year, scenario.allocation)]),
  );
  const ranking = rows
    .filter((r) => Number.isFinite(values[r.code]))
    .sort((a, b) => values[b.code] - values[a.code]);
  function select(code: string, fly = false) {
    set(code);
    show("");
    nav(false);
    if (mobile) {
      list(false);
      open(!!code);
    }
    if (code && fly) aim((n) => n + 1);
    if (!code) recenter((n) => n + 1);
    sidebar.current?.scrollTo(0, 0);
  }
  function change(m: Metric, next: Mode) {
    explore(false);
    setArea({ level: "districts" });
    tab(next);
    layer(m);
    setYear(
      period(m).includes(year) &&
        mode === next &&
        next !== "Signals" &&
        period(metric).length > 1
        ? year
        : latest(m),
    );
    expand(false);
    nav(false);
    if (mobile) {
      list(false);
      open(next !== "Atlas");
    }
    sidebar.current?.scrollTo(0, 0);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          csv(
            [
              ...ranking,
              ...rows.filter((r) => !Number.isFinite(values[r.code])),
            ],
            metric,
            year,
            params,
          ),
        ],
        {
          type: "text/csv;charset=utf-8",
        },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "geopulse-" + metric + "-" + year + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  const close = () => show("");
  const Active = icons[metric];
  return (
    <>
      <header>
        <button
          title="GeoPulse"
          className="brand"
          onClick={() => {
            change("pop", "Atlas");
            setYear(latest("pop"));
            select("");
          }}
        >
          <img src="/mark.svg" alt="" />
          Geo<span>Pulse</span>
        </button>
        <nav className={menu ? "open" : ""}>
          {(Object.keys(tabs) as Mode[]).map((t) => {
            const Icon = tabs[t];
            return (
              <button
                className={!local && mode === t ? "active" : ""}
                aria-pressed={!local && mode === t}
                key={t}
                onClick={() => {
                  change(initialMetric[t], t);
                  if (t === "Atlas") select("");
                }}
              >
                <Icon />
                {t}
              </button>
            );
          })}
          <button
            className={local ? "active" : ""}
            title="สำรวจพื้นที่"
            aria-pressed={local}
            onClick={() => {
              change("pop", "Atlas");
              setYear(latest("pop"));
              set(selected || "10");
              explore(true);
            }}
          >
            <ScanSearch />
            Local
          </button>
        </nav>
        <div className="actions">
          <button
            className="ai"
            title="AI Assistant"
            onClick={() => show("AI Assistant")}
          >
            <Sparkles />
            <span>AI Assistant</span>
          </button>
          <button title="แหล่งข้อมูล" onClick={() => show("แหล่งข้อมูล")}>
            <Database />
          </button>
          <button title="ส่งออก CSV ทั้ง 77 จังหวัด" onClick={download}>
            <Download />
          </button>
          <button className="menu" title="เมนู" onClick={() => nav(!menu)}>
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      {local ? (
        <Suspense fallback={<div className="loading">กำลังเตรียมแผนที่…</div>}>
          <Local
            rows={rows}
            code={selected || "10"}
            go={set}
            view={area}
            setView={setArea}
            exit={() => {
              explore(false);
              setArea({ level: "districts" });
              select("");
            }}
            downloads={() => show("แหล่งข้อมูล")}
          />
        </Suspense>
      ) : (
        <main>
          <MapView
            {...{
              features,
              rows,
              values,
              metric,
              select,
              selected,
              expanded,
              reset,
              focus,
            }}
            toggle={() => {
              expand(!expanded);
              list(expanded && !mobile);
              open(false);
            }}
            hospitals={mode === "Access" && locations ? sites : []}
            showLegend={!mobile && !expanded}
          />
          {!expanded && (
            <>
              <SearchBox rows={rows} choose={(c) => select(c, true)} />
              <aside key={mode} className={drawer ? "shown" : ""} ref={sidebar}>
                {mobile && (
                  <button className="closeDrawer" onClick={() => open(false)}>
                    <ArrowLeft size={16} /> กลับไปแผนที่
                  </button>
                )}
                {selected && (
                  <button
                    className="drill panel"
                    onClick={() => {
                      change("pop", "Atlas");
                      setYear(latest("pop"));
                      explore(true);
                    }}
                  >
                    <ScanSearch size={16} />
                    สำรวจตำบลและภาพดาวเทียม
                    <ChevronRight size={16} />
                  </button>
                )}
                <Panels
                  onSignal={(m) => change(m, "Signals")}
                  {...{
                    mode,
                    region,
                    rows,
                    year,
                    metric,
                    values,
                    ranking,
                    setYear,
                    params,
                    setParams,
                    scenario,
                    locations,
                  }}
                  toggleLocations={() => toggle(!locations)}
                  select={(c) => select(c, true)}
                  all={() => {
                    show("อันดับจังหวัด");
                    sort(false);
                  }}
                />
                {mode === "Access" && err && (
                  <p role="alert">โหลดพิกัดไม่สำเร็จ กรุณาลองใหม่</p>
                )}
              </aside>
              {mobile && !drawer && (
                <button
                  className="mobileSummary panel"
                  aria-label={
                    mode === "Policy Lab" ? "จำลองงบประมาณ" : region.name
                  }
                  onClick={() => {
                    open(true);
                    list(false);
                  }}
                >
                  <BarChart3 size={17} />
                  <span>
                    {mode === "Policy Lab" ? "จำลองงบประมาณ" : region.name}
                    {mode !== "Policy Lab" && (
                      <b>
                        {fmt(value(region, metric, year), metric)}{" "}
                        {metrics[metric][1]}
                      </b>
                    )}
                  </span>
                  <ChevronUp size={15} />
                </button>
              )}
              <div className={"panel layers " + (catalog ? "" : "closed")}>
                <button
                  className="between"
                  aria-expanded={catalog}
                  aria-label="ชั้นข้อมูล"
                  onClick={() => {
                    list(!catalog);
                    if (mobile) open(false);
                  }}
                >
                  <h3>
                    {catalog ? (
                      <>
                        <Layers />
                        ชั้นข้อมูล
                      </>
                    ) : (
                      <>
                        {mobile ? (
                          <Layers />
                        ) : (
                          <>
                            <Active />
                            {metrics[metric][0]}
                          </>
                        )}
                      </>
                    )}
                  </h3>
                  {!mobile || catalog ? (
                    catalog ? (
                      <ChevronUp />
                    ) : (
                      <ChevronDown />
                    )
                  ) : null}
                </button>
                {catalog && (
                  <div>
                    {(mode === "Signals"
                      ? [...layers, "growth" as const]
                      : layers
                    ).map((m) => {
                      const Icon = icons[m];
                      return (
                        <button
                          key={m}
                          aria-pressed={metric === m}
                          className={metric === m ? "enabled" : ""}
                          onClick={() =>
                            change(
                              m,
                              m === "access"
                                ? "Access"
                                : m === "growth" || m === "gpp" || m === "light"
                                  ? "Signals"
                                  : "Atlas",
                            )
                          }
                        >
                          <Icon size={17} color={metrics[m][3]} />
                          {metrics[m][0]}
                          {metric === m && <Check size={16} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <Timeline
                key={metric}
                year={year}
                metric={metric}
                change={setYear}
              />
            </>
          )}
          <button className="credit" onClick={() => show("แหล่งข้อมูล")}>
            <Info size={12} /> Natural Earth · Mapzen · NASA · OpenGISData-TH
          </button>
        </main>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === "AI Assistant" ? (
            <Assistant
              cover={cover}
              nationalPoverty={nationalPoverty}
              rows={rows}
              selected={selected}
              year={year < 2011 ? latest("pop") : year}
            />
          ) : modal === "แหล่งข้อมูล" ? (
            <>
              <p>
                คลังข้อมูลและแผนที่ • สีบนแผนที่แบ่งตามอันดับ 7 กลุ่ม ยกเว้น Policy Lab
                ที่แบ่งตามจำนวนหน่วยบริการ
              </p>
              <Catalog rows={rows} />
              {sources.map(([title, detail, url]) => (
                <div className="source" key={title}>
                  <a href={url} target="_blank" rel="noreferrer">
                    {title}
                    <ArrowUpRight size={15} />
                  </a>
                  <p>{detail}</p>
                </div>
              ))}
              <a
                href="https://github.com/biggo-analytics/GeoPulse/tree/main/docs"
                target="_blank"
                rel="noreferrer"
              >
                รายละเอียดและข้อจำกัดทั้งหมด ↗
              </a>
            </>
          ) : (
            <>
              <button className="link" onClick={() => sort(!reverse)}>
                <ArrowUpDown size={16} />
                {metrics[metric][0]} • {metrics[metric][1]} • พ.ศ. {year + 543}{" "}
                {reverse ? "น้อยไปมาก" : "มากไปน้อย"}
              </button>
              {(reverse ? ranking.toReversed() : ranking).map((r, i) => (
                <button
                  key={r.code}
                  className="rank"
                  onClick={() => select(r.code, true)}
                >
                  <span>{i + 1}</span>
                  <span>{r.name}</span>
                  <b>{fmt(values[r.code], metric)}</b>
                </button>
              ))}
            </>
          )}
        </Modal>
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(<div className="loading">กำลังโหลดข้อมูล GeoPulse…</div>);
loadData()
  .then((data) => root.render(<App data={data} />))
  .catch(() =>
    root.render(
      <div className="loading">
        โหลดข้อมูลไม่สำเร็จ{" "}
        <button onClick={() => location.reload()}>ลองอีกครั้ง</button>
      </div>,
    ),
  );
