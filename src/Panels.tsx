import { useState, useEffect } from "react";
import {
  Play,
  Pause,
  CalendarDays,
  ArrowDownRight,
  ArrowUpRight,
  ChartNoAxesColumn,
  ChevronRight,
  MapPin,
  X,
  Users,
  Sparkles,
  SlidersHorizontal,
  RotateCcw,
  Hospital,
  House,
  ChartSpline,
  Scan,
  Moon,
  Grid2x2,
  HandCoins,
  Building2,
  Activity,
} from "lucide-react";
import {
  type Row,
  type Params,
  type Metric,
  type Scenario,
  num,
  fmt,
  population,
  value,
  forecast,
  metrics,
  defaults,
  period,
} from "./model.ts";

export const icons = {
  pop: Users,
  density: Grid2x2,
  houses: House,
  gpp: ChartSpline,
  access: Hospital,
  light: Moon,
  growth: Activity,
  poverty: HandCoins,
  built: Building2,
  policy: SlidersHorizontal,
};
export type Mode = "Atlas" | "People" | "Access" | "Signals" | "Policy Lab";
type Props = {
  rows: Row[];
  region: Row;
  year: number;
  metric: Metric;
  mode: Mode;
  select: (c: string) => void;
  values: Record<string, number>;
  ranking: Row[];
  setYear: (y: number) => void;
  all: () => void;
  scenario: Scenario;
  params: Params;
  setParams: (p: Params) => void;
  locations: boolean;
  toggleLocations: () => void;
  onSignal?: (metric: "built" | "poverty") => void;
};

function Chart({
  row,
  year,
  metric,
  setYear,
}: {
  row: Row;
  year: number;
  metric: Metric;
  setYear: (n: number) => void;
}) {
  const ys = period(metric);
  const [over, hover] = useState(0);
  const data = ys.map((y) => value(row, metric, y));
  const observations = data.filter(Number.isFinite);
  const max = Math.max(...observations),
    min = Math.min(...observations);
  const x = (i: number) => (i / (data.length - 1)) * 280;
  const y = (i: number) => 65 - ((data[i] - min) / (max - min || 1)) * 53;
  // Separate time series runs so a suppressed observation stays a visible gap.
  const runs: number[][] = [];
  data.forEach((point, index) => {
    if (!Number.isFinite(point)) return;
    if (!Number.isFinite(data[index - 1])) runs.push([]);
    runs.at(-1)!.push(index);
  });
  const ticks = ys.length <= 5 ? ys : [ys[0], ys[4], ys[9], ys.at(-1)!];
  const step = x(1);
  const i = ys.indexOf(ys.includes(over) ? over : year);
  return (
    <div className="chart">
      {over > 0 && ys.includes(over) && (
        <span className="readout">
          {over + 543} • {fmt(data[i], metric)}{" "}
          {Number.isFinite(data[i]) && metrics[metric][1]}
        </span>
      )}
      <svg
        viewBox="0 0 280 76"
        preserveAspectRatio="none"
        onMouseLeave={() => hover(0)}
      >
        <defs>
          <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#19e3f3" stopOpacity=".34" />
            <stop offset="1" stopColor="#1892ea" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[12, 39, 66].map((v) => (
          <line
            key={v}
            x2="280"
            y1={v}
            y2={v}
            stroke="#8397bb"
            strokeOpacity=".22"
            strokeDasharray="3 4"
          />
        ))}
        {runs.map((run) => {
          const start = run[0];
          const end = run.at(-1)!;
          if (start === end)
            return (
              <circle
                key={start}
                cx={x(start)}
                cy={y(start)}
                r={3}
                fill="#27e2ed"
              />
            );
          const path = "M" + run.map((j) => x(j) + "," + y(j)).join(" L");
          return (
            <g key={start}>
              <path fill="url(#fade)" d={path + " V76 H" + x(start) + "Z"} />
              <path
                fill="none"
                stroke="#27e2ed"
                strokeWidth="2.3"
                strokeLinejoin="round"
                d={path}
              />
            </g>
          );
        })}
        <line
          x1={x(i)}
          x2={x(i)}
          y1={Number.isFinite(data[i]) ? y(i) : 0}
          y2={76}
          stroke="#3cf4fa"
          strokeDasharray="3 3"
        />
        {Number.isFinite(data[i]) && (
          <>
            <circle cx={x(i)} cy={y(i)} r={7} fill="#36f5ff" opacity=".24" />
            <circle
              cx={x(i)}
              cy={y(i)}
              r={3.5}
              fill="#3be7ec"
              stroke="white"
              strokeWidth={1.4}
            />
          </>
        )}
        {ys.map((v, j) => (
          <rect
            key={v}
            x={x(j) - step / 2}
            width={step}
            height={76}
            fill="transparent"
            cursor="pointer"
            onMouseEnter={() => hover(v)}
            onClick={() => setYear(v)}
          />
        ))}
      </svg>
      <div className="between">
        {ticks.map((a) => (
          <small key={a}>{a + 543}</small>
        ))}
      </div>
    </div>
  );
}

function Summary(p: Props) {
  const { region: r, metric: m, year: y, setYear } = p;
  const v = value(r, m, y),
    yr = period(m);
  const previousYear = yr[yr.indexOf(y) - 1];
  const prior = previousYear ? value(r, m, previousYear) : NaN;
  const change =
    Number.isFinite(v) && Number.isFinite(prior) && prior > 0
      ? m === "poverty"
        ? v - prior
        : (v / prior - 1) * 100
      : null;
  const male = m === "pop" ? (r.pop[y][0] / population(r, y)) * 100 : 0;
  const Icon = icons[m];
  return (
    <>
      <div className="metricTitle">
        <Icon size={17} color={metrics[m][3]} />
        {m === "pop"
          ? "ประชากรทั้งหมด"
          : m === "access"
            ? "ประชากรต่อโรงพยาบาล"
            : metrics[m][0]}
      </div>
      <div className="big">
        {fmt(v, m)} {Number.isFinite(v) && <span>{metrics[m][1]}</span>}
      </div>
      {change !== null && m !== "growth" && (
        <div className="change">
          <b
            className={
              (m === "poverty" ? change > 0 : change < 0)
                ? "negative"
                : "positive"
            }
          >
            {change < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
            {num(Math.abs(change), 2)}
            {m === "poverty" ? " จุดร้อยละ" : "%"}
          </b>{" "}
          จากปี {previousYear + 543}
        </div>
      )}
      {yr.length > 1 && (
        <Chart key={m} row={r} year={y} metric={m} setYear={setYear} />
      )}
      {m === "pop" ? (
        <div className="split">
          <div className="between">
            <span>
              <i />
              ชาย <b>{num(male, 1)}%</b>
            </span>
            <span>
              <i />
              หญิง <b>{num(100 - male, 1)}%</b>
            </span>
          </div>
          <div>
            <div style={{ width: male + "%" }} />
          </div>
        </div>
      ) : (
        <p>
          {metrics[m][2]}
          {m === "light"
            ? " • สัดส่วนพิกเซลสว่างโดยประมาณ ไม่ใช่หน่วยความเข้มแสง"
            : m === "access"
              ? " • เป็นตัวชี้วัดภาระ ไม่ใช่ระยะทางหรือเวลาการเดินทาง"
              : null}
        </p>
      )}
    </>
  );
}
function People({ region: r, year: y, rows }: Props) {
  const [compare, set] = useState("10");
  const others = rows.filter((row) => row.code !== r.code);
  const b = others.find((row) => row.code === compare) ?? others[0];
  const prediction = forecast(r, y);
  return (
    <>
      <div className="panel block">
        <h3>
          <Users />
          เปรียบเทียบประชากร
        </h3>
        <select
          aria-label="จังหวัดเปรียบเทียบ"
          value={b.code}
          onChange={(e) => set(e.target.value)}
        >
          {others.map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
        <table>
          <thead>
            <tr>
              <th>ข้อมูล</th>
              <th>{r.name}</th>
              <th>{b.name}</th>
            </tr>
          </thead>
          <tbody>
            {["รวม", "ชาย", "หญิง", "บ้าน"].map((label, i) => (
              <tr key={label}>
                <td>{label}</td>
                {[r, b].map((t) => (
                  <td key={t.code}>
                    {num([population(t, y), ...t.pop[y], t.houses[y]][i])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel block">
        <h3>
          <Sparkles />
          คาดการณ์ปี {y + 544}
        </h3>
        {prediction ? (
          <>
            <strong className="outcome">{num(prediction.estimate)} คน</strong>
            <p>ถดถอยเชิงเส้นจากข้อมูล 5 ปีถึง {y + 543} ใช้ประเมินแนวโน้มเท่านั้น</p>
            {prediction.tests > 0 && (
              <p>
                ทดสอบย้อนหลัง {prediction.tests} ปี • MAPE{" "}
                {num(prediction.mape!, 2)}%
              </p>
            )}
          </>
        ) : (
          <p>เลือกปี 2558 ขึ้นไปเพื่อให้มีข้อมูลครบ 5 ปี</p>
        )}
      </div>
    </>
  );
}
function Policy({ params, scenario: s, setParams, region: r }: Props) {
  return (
    <>
      <div className="between">
        <h3>
          <SlidersHorizontal />
          จำลองงบสุขภาพ
        </h3>
        <button title="คืนค่าเริ่มต้น" onClick={() => setParams(defaults)}>
          <RotateCcw size={16} />
        </button>
      </div>
      <p>ฐานปี 2565 • จัดสรรทั่วประเทศให้จังหวัดที่มีคนต่อหน่วยบริการสูงสุดก่อน</p>
      {(
        [
          ["budget", "งบรวม (ล้านบาท)", 0, 5000, 25],
          ["cost", "ต้นทุนต่อหน่วย (ล้านบาท)", 5, 100, 5],
          ["target", "เป้าหมาย (คน/หน่วย)", 10000, 150000, 5000],
        ] as const
      ).map(([k, label, min, max, step]) => (
        <label className="slider" key={k}>
          <span className="between">
            {label} <b>{num(params[k])}</b>
          </span>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={params[k]}
            onChange={(e) => setParams({ ...params, [k]: +e.target.value })}
          />
        </label>
      ))}
      <div className="outcome">+{num(s.added)} หน่วยทั่วประเทศ</div>
      <p>
        ใช้งบ {num(s.spent)} ล้านบาท • เหลือ {num(params.budget - s.spent)} ล้านบาท
      </p>
      <div className="substat">จำนวนคนที่เกินกำลังรองรับตามสมมติฐาน</div>
      <strong>
        {num(s.before)} → {num(s.after)} คน
      </strong>
      {r.code !== "TH" && (
        <p>
          {r.name} ได้เพิ่ม {s.allocation[r.code]} หน่วย
        </p>
      )}
      <details>
        <summary>ข้อจำกัดของการจำลอง</summary>
        <p>
          สมมติให้ทุกโรงพยาบาลและทุกหน่วยใหม่รองรับคนได้เท่ากัน ไม่รวมการเดินทางข้ามจังหวัด
          ขนาดจริงของโรงพยาบาลและค่าใช้จ่ายต่อเนื่อง ตัวเลขนี้ไม่ใช่จำนวนผู้ป่วยที่ได้รับบริการจริง
        </p>
      </details>
    </>
  );
}
export function Panels(p: Props) {
  const { region, year: y, mode, select, values, ranking, metric } = p;
  const top = ranking.slice(0, 5);
  const maximum = Math.max(...top.map((r) => Math.abs(values[r.code])), 1);
  return (
    <>
      <section className="panel block summary">
        {mode !== "Policy Lab" && (
          <div className="region between">
            <h2>
              {region.code === "TH" ? (
                <span className="flag" />
              ) : (
                <MapPin size={19} />
              )}
              {region.code === "TH" ? "ภาพรวมประเทศไทย" : region.name}
            </h2>
            {region.code === "TH" ? (
              <small>พ.ศ. {y + 543}</small>
            ) : (
              <button title="กลับสู่ภาพรวม" onClick={() => select("")}>
                <X size={17} />
              </button>
            )}
          </div>
        )}
        {mode === "Signals" && p.onSignal && (
          <div
            role="group"
            aria-label="ตัวชี้วัดเพิ่มเติม"
            style={{ display: "flex", gap: 6, marginBottom: 14 }}
          >
            {(["built", "poverty"] as const).map((key) => {
              const Icon = icons[key];
              const active = metric === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => p.onSignal?.(key)}
                  style={{
                    flex: "1 0 auto",
                    fontSize: 12,
                    justifyContent: "center",
                    height: 36,
                    gap: 5,
                    borderRadius: 8,
                    border:
                      "1px solid " + (active ? metrics[key][3] : "var(--line)"),
                    background: active ? metrics[key][3] + "18" : "#99b9ed0e",
                    color: active ? metrics[key][3] : undefined,
                  }}
                >
                  <Icon size={15} color={metrics[key][3]} />
                  {metrics[key][0]}
                </button>
              );
            })}
          </div>
        )}
        {mode === "Policy Lab" ? <Policy {...p} /> : <Summary {...p} />}
        {mode === "Access" && (
          <>
            <b>
              {num(region.health)} โรงพยาบาล • {num(population(region, y))} คน
            </b>
            <label className="check">
              <input
                type="checkbox"
                checked={p.locations}
                onChange={p.toggleLocations}
              />{" "}
              พิกัดที่จับคู่ได้ ปี 2563
            </label>
            <p>มีพิกัด 875 จาก 1,093 แห่งทั่วประเทศ คลิกจุดเพื่อดูชื่อ</p>
          </>
        )}
        {mode === "Signals" && (
          <p>
            <Scan size={14} />{" "}
            {metric === "growth"
              ? "ค่าติดลบหมายถึงประชากรตามทะเบียนลดลง"
              : metric === "gpp"
                ? "GPP ไม่ได้ปรับเงินเฟ้อ • เลือกปีเพื่อเทียบแนวโน้ม"
                : metric === "built"
                  ? "พื้นที่ฐานอาคารโดยประมาณจากภาพถ่ายดาวเทียม ทุก 5 ปี"
                  : metric === "poverty"
                    ? "มีค่าประมาณ " +
                      ranking.length +
                      " จาก 77 จังหวัด • สีเทาและช่วงขาดในกราฟคือปีที่ไม่มีข้อมูลหรือกลุ่มตัวอย่างไม่เพียงพอ"
                    : "แสงไฟอาจเกิดจากโรงงาน ถนน หรือแหล่งกำเนิดอื่น ไม่ใช่ตัวแทนรายได้โดยตรง"}
          </p>
        )}
      </section>
      {mode === "People" ? (
        <People {...p} />
      ) : (
        <section className="panel block ranks">
          <div className="between">
            <h3>
              <ChartNoAxesColumn />5 จังหวัด
              {metric === "pop" ? "ประชากรสูงสุด" : "อันดับแรก"}
            </h3>
            <button className="link" onClick={p.all}>
              ดูทั้งหมด <ChevronRight size={15} />
            </button>
          </div>
          {top.map((r, i) => (
            <button
              key={r.code}
              className={"rank " + (r === region ? "picked" : "")}
              onClick={() => select(r.code)}
            >
              <span>{i + 1}</span>
              <span>{r.name}</span>
              <b>{fmt(values[r.code], metric)}</b>
              <span className="track">
                <i
                  style={{
                    width: (Math.abs(values[r.code]) / maximum) * 100 + "%",
                  }}
                />
              </span>
            </button>
          ))}
        </section>
      )}
    </>
  );
}
export function Timeline({
  metric,
  year,
  change,
}: {
  metric: Metric;
  year: number;
  change: (y: number) => void;
}) {
  const options = period(metric);
  const [playing, play] = useState(false);
  const isStatic = options.length === 1;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (year === options.at(-1)) play(false);
      else change(options[options.indexOf(year) + 1]);
    }, 900);
    return () => clearTimeout(t);
  }, [playing, year]);
  return (
    <div className={"panel timeline " + (isStatic ? "static" : "")}>
      {!isStatic && (
        <button
          className="play"
          title={playing ? "หยุด" : "เล่นตามปี"}
          onClick={() => {
            if (year === options.at(-1)) change(options[0]);
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play fill="currentColor" />}
        </button>
      )}
      <div className="date">
        <CalendarDays />
        พ.ศ. {year + 543}
      </div>
      {!isStatic && (
        <div className="years">
          <span className="rail">
            <i
              style={{
                width:
                  (options.indexOf(year) / (options.length - 1)) * 100 + "%",
              }}
            />
          </span>
          {options.map((n, i) => (
            <button
              key={n}
              className={
                (year === n ? "active " : year > n ? "past " : "") +
                (i % 2 ? "odd " : "") +
                (i === options.length - 1 ? "last" : "")
              }
              title={String(n + 543)}
              onClick={() => {
                change(n);
                play(false);
              }}
            >
              <i />
              <span>{n + 543}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
