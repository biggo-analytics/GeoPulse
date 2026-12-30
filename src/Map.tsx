import { useEffect, useState, useRef, useMemo } from "react";
import { Plus, Minus, LocateFixed, Maximize, Minimize, X } from "lucide-react";
import {
  type Point,
  type Metric,
  type Province,
  type Row,
  type Hospital,
  fmt,
  metrics,
} from "./model.ts";

const colors = [
  "#263482",
  "#254bb2",
  "#1569d6",
  "#128bec",
  "#00acd9",
  "#03d0c7",
  "#56ffe0",
];
const location = (lon: number, lat: number): Point => [
  (((lon + 180) / 360) * 64 - 46) * 256,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32 - 27) * 256,
];
function geometry(f: Province) {
  const { coordinates: coords, type } = f.geometry;
  const rings = type === "Polygon" ? coords : coords.flat();
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  const path = rings
    .map(
      (ring) =>
        "M" +
        ring
          .map(([lon, lat]) => {
            const [x, y] = location(lon, lat);
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            return x.toFixed(2) + " " + y.toFixed(2);
          })
          .join("L") +
        "Z",
    )
    .join("");
  return { ...f.properties, path, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}
const labels: [string, number, number, string?][] = [
  ["เมียนมา", 96.8, 18.3],
  ["ลาว", 103.75, 19.2],
  ["กัมพูชา", 104.95, 12.4],
  ["เวียดนาม", 108.2, 15.2],
  ["มาเลเซีย", 101.9, 4.3],
  ["อ่าวไทย", 101.37, 10.2, "sea"],
  ["ทะเลอันดามัน", 95.85, 10.6, "sea"],
  ["ทะเลจีนใต้", 111.2, 11.2, "sea"],
  ["เชียงใหม่", 98.99, 18.79, "50"],
  ["ขอนแก่น", 102.84, 16.44, "40"],
  ["พิษณุโลก", 100.26, 16.82, "65"],
  ["กรุงเทพมหานคร", 100.5, 13.75, "10"],
  ["นครราชสีมา", 102.1, 14.97, "30"],
  ["อุบลราชธานี", 104.85, 15.24, "34"],
  ["สุราษฎร์ธานี", 99.33, 9.14, "84"],
  ["ภูเก็ต", 98.39, 7.88, "83"],
  ["สงขลา", 100.59, 7.2, "90"],
];
const center = location(101.45, 13.16);
type Camera = { cx: number; cy: number; zoom: number };
const initial: Camera = { cx: center[0], cy: center[1], zoom: 1 };
export function MapView({
  features,
  rows,
  values,
  metric,
  select,
  selected,
  expanded,
  toggle,
  hospitals,
  reset,
  focus,
  showLegend,
}: {
  features: Province[];
  rows: Row[];
  values: Record<string, number>;
  metric: Metric;
  select: (c: string) => void;
  selected: string;
  expanded: boolean;
  toggle: () => void;
  hospitals: Hospital[];
  reset: number;
  focus: number;
  showLegend: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shapes = useMemo(() => features.map(geometry), [features]);
  const [size, resize] = useState([window.innerWidth, window.innerHeight - 70]);
  const [camera, move] = useState(initial);
  const [hover, setHover] = useState("");
  const [hospital, setHospital] = useState<Hospital>();
  const [w, h] = size,
    mobile = w <= 800,
    compact = w <= 1150;
  const side = expanded || mobile ? 0 : compact ? 310 : 365;
  const px = (w + side - (mobile || expanded ? 0 : compact ? 135 : 178)) / 2,
    py = (h - (mobile ? 30 : expanded ? 0 : 70)) / 2;
  const scale = Math.max(
    0.2,
    Math.min(
      (h - (mobile ? 170 : expanded ? 45 : 127)) / 702,
      (w - side - (mobile ? 35 : compact ? 55 : 210)) / 390,
    ),
  );
  const k = scale * camera.zoom,
    dx = px - k * camera.cx,
    dy = py - k * camera.cy;
  const position = (x: number, y: number) => ({
    left: x * k + dx,
    top: y * k + dy,
  });
  const item = shapes.find((s) => s.code === selected);
  useEffect(() => {
    const obs = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(ref.current!);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    move(initial);
    setHospital(undefined);
    setHover("");
  }, [reset]);
  useEffect(() => {
    if (focus && item) move({ cx: item.x, cy: item.y, zoom: 2.7 });
  }, [focus]);
  useEffect(() => {
    setHospital(undefined);
    setHover("");
  }, [metric, selected]);
  function zoom(factor: number, x = px, y = py) {
    move((c) => {
      const z = Math.min(18, Math.max(1, c.zoom * factor));
      const d = (1 / c.zoom - 1 / z) / scale;
      return z === 1
        ? initial
        : { cx: c.cx + (x - px) * d, cy: c.cy + (y - py) * d, zoom: z };
    });
  }
  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(
        Math.exp(-e.deltaY * 0.0018),
        e.clientX,
        e.clientY - el.getBoundingClientRect().top,
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const drag = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const missingColor = "#707d90";
  const sorted = Object.values(values)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const color = (n: number) => {
    if (!Number.isFinite(n)) return missingColor;
    if (metric === "policy")
      return n === 0
        ? "#1e3660"
        : colors[2 + Math.round((n / sorted.at(-1)!) * 4)];
    return colors[
      Math.floor((sorted.indexOf(n) * colors.length) / sorted.length)
    ];
  };
  const current = rows.find((r) => r.code === hover);
  const hovered = shapes.find((r) => r.code === hover);
  const dataPoint = hospital ? location(hospital.lon, hospital.lat) : null;
  const tooltip = dataPoint
    ? position(...dataPoint)
    : hovered
      ? position(hovered.x, hovered.y)
      : null;
  return (
    <>
      <div
        ref={ref}
        className="map"
        aria-label="แผนที่ประเทศไทย"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (!drag.current.size) moved.current = false;
          drag.current.set(e.pointerId, [e.clientX, e.clientY]);
        }}
        onPointerMove={(e) => {
          const pointers = drag.current,
            prev = pointers.get(e.pointerId);
          if (!prev) return;
          const x = e.clientX,
            y = e.clientY;
          if (!moved.current && Math.hypot(x - prev[0], y - prev[1]) < 4)
            return;
          moved.current = true;
          ref.current?.setPointerCapture(e.pointerId);
          setHover("");
          setHospital(undefined);
          if (pointers.size === 2) {
            const [a, b] = [...pointers.entries()].find(
              ([id]) => id !== e.pointerId,
            )![1];
            zoom(
              Math.hypot(x - a, y - b) /
                Math.max(1, Math.hypot(prev[0] - a, prev[1] - b)),
              (x + a) / 2,
              (y + b) / 2 - e.currentTarget.getBoundingClientRect().top,
            );
          } else {
            move((c) => ({
              ...c,
              cx: Math.max(700, Math.min(1300, c.cx - (x - prev[0]) / k)),
              cy: Math.max(220, Math.min(1230, c.cy - (y - prev[1]) / k)),
            }));
          }
          pointers.set(e.pointerId, [x, y]);
        }}
        onPointerUp={(e) => drag.current.delete(e.pointerId)}
        onPointerCancel={(e) => drag.current.delete(e.pointerId)}
        onPointerLeave={(e) => {
          drag.current.delete(e.pointerId);
          setHover("");
        }}
        onClick={(e) => {
          if (moved.current) return;
          const el = e.target as HTMLElement;
          if (el.dataset.hid) {
            setHospital(hospitals.find((h) => h.id === el.dataset.hid));
            return;
          }
          setHospital(undefined);
          setHover("");
          select(el.dataset.code || "");
        }}
      >
        <div
          className="terrain"
          style={{
            transform: "translate(" + dx + "px," + dy + "px) scale(" + k + ")",
            backgroundImage:
              "url(/data/" +
              (metric === "light" ? "lights" : "relief") +
              ".webp)",
          }}
        />
        <svg className="boundaries" width={w} height={h} aria-hidden="true">
          <g transform={"translate(" + dx + " " + dy + ") scale(" + k + ")"}>
            {shapes.map((s) => (
              <path
                key={s.code}
                d={s.path}
                fill={color(values[s.code])}
                fillOpacity={
                  metric === "light"
                    ? 0.22
                    : selected && selected !== s.code
                      ? 0.56
                      : 0.84
                }
                data-code={s.code}
                vectorEffect="non-scaling-stroke"
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse" && !drag.current.size)
                    setHover(s.code);
                }}
                onPointerLeave={() => setHover("")}
              />
            ))}
            {[item, hovered].map(
              (s, i) =>
                s && (
                  <path
                    key={i}
                    className="highlight"
                    d={s.path}
                    vectorEffect="non-scaling-stroke"
                  />
                ),
            )}
            {hospitals.map((r) => {
              const [x, y] = location(r.lon, r.lat);
              return (
                <circle
                  key={r.id}
                  data-hid={r.id}
                  cx={x}
                  cy={y}
                  r={(camera.zoom > 2 ? 4 : 1.9) / k}
                >
                  <title>{r.name}</title>
                </circle>
              );
            })}
          </g>
        </svg>
        {labels.map(([name, lon, lat, code]) => {
          const city = code && code !== "sea";
          if (
            !city &&
            Math.abs(position(...location(lon, lat)).left - w / 2) > w / 2 - 30
          )
            return null;
          if (
            city &&
            (metric === "policy" ||
              camera.zoom > 2 ||
              hospitals.length ||
              (code === "34" && k < 1.25) ||
              (code === "30" && k < 0.82))
          )
            return null;
          return (
            <span
              key={name}
              style={position(...location(lon, lat))}
              className={
                city
                  ? "city " + (["50", "65", "83"].includes(code) ? "west" : "")
                  : code || "nation"
              }
            >
              {name}
            </span>
          );
        })}
        {camera.zoom > 2 &&
          shapes
            .filter((s) => camera.zoom > 4 || s.area > 3200)
            .map((s) => (
              <span
                key={s.code}
                className="province-name"
                style={position(s.x, s.y)}
              >
                {s.name}
              </span>
            ))}
        {metric === "policy" &&
          camera.zoom <= 2 &&
          shapes
            .filter((s) => values[s.code] > 0)
            .sort((a, b) => values[b.code] - values[a.code])
            .filter((s, i, all) =>
              all
                .slice(0, i)
                .every(
                  (prev) => Math.hypot(prev.x - s.x, prev.y - s.y) * k > 36,
                ),
            )
            .slice(0, 12)
            .map((s) => (
              <span key={s.code} className="unit" style={position(s.x, s.y)}>
                +{values[s.code]}
              </span>
            ))}
        {tooltip && (current || hospital) && (
          <div
            className="mapTip panel"
            style={{
              left: Math.max(98, Math.min(w - 98, tooltip.left)),
              top: Math.max(102, tooltip.top - 15),
            }}
          >
            {hospital ? (
              <>
                <button
                  aria-label="ปิดชื่อโรงพยาบาล"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHospital(undefined);
                  }}
                >
                  <X size={15} />
                </button>
                {hospital.name}
              </>
            ) : (
              <>
                {current!.name}
                <strong>
                  {fmt(values[current!.code], metric)}{" "}
                  {Number.isFinite(values[current!.code]) && (
                    <small>{metrics[metric][1]}</small>
                  )}
                </strong>
              </>
            )}
          </div>
        )}
      </div>
      <div className="mapTools">
        <div className="panel">
          <button title="ขยาย" onClick={() => zoom(1.4)}>
            <Plus />
          </button>
          <button
            title="ย่อ"
            disabled={camera.zoom === 1}
            onClick={() => zoom(1 / 1.4)}
          >
            <Minus />
          </button>
        </div>
        <button
          className="panel"
          title="กลับสู่ตำแหน่งเริ่มต้น"
          onClick={() => move(initial)}
        >
          <LocateFixed />
        </button>
        <button
          className="panel"
          title={expanded ? "แสดงแผงข้อมูล" : "เต็มแผนที่"}
          onClick={toggle}
        >
          {expanded ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {showLegend && (
        <div className="legend panel">
          <span>
            {metrics[metric][0]} <small>({metrics[metric][1]})</small>
          </span>
          <div
            className="spectrum"
            style={{
              background:
                "linear-gradient(90deg," +
                (metric === "policy"
                  ? ["#1e3660", ...colors.slice(2)]
                  : colors
                ).join(",") +
                ")",
            }}
          />
          <div className="between">
            <small>{fmt(sorted[0], metric)}</small>
            <small>{metric === "policy" ? "จำนวน" : "อันดับ"}</small>
            <small>{fmt(sorted.at(-1)!, metric)}</small>
          </div>
          {sorted.length < rows.length && (
            <small>
              <span style={{ color: missingColor }}>■</span> ไม่มีข้อมูล{" "}
              {rows.length - sorted.length} จังหวัด
            </small>
          )}
        </div>
      )}
    </>
  );
}
