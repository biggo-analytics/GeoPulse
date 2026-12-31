import editions from "../public/data/editions.json" with { type: "json" };
export { editions };
export const modisDate = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(editions.modis));
export type Row = {
  code: string;
  name: string;
  en: string;
  area: number;
  pop: Record<number, [number, number]>;
  houses: Record<number, number>;
  health: number;
  gpp: Record<number, number>;
  light: number;
  poverty?: Record<number, number | null>;
  built?: Record<number, number>;
};
export type Hospital = {
  id: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
};
export type Point = [number, number];
export type Province = {
  properties: Pick<Row, "code" | "name" | "en" | "area">;
  geometry:
    | { type: "Polygon"; coordinates: Point[][] }
    | { type: "MultiPolygon"; coordinates: Point[][][] };
};
function series(last: number) {
  return Array.from({ length: last - 2010 }, (_, i) => 2011 + i);
}
export const years = series(editions.population);
const gppYears = series(editions.gpp),
  povertyYears = series(editions.poverty);
export const metrics = {
  pop: ["จำนวนประชากร", "คน", "กรมการปกครอง", "#35dee9"],
  density: ["ความหนาแน่น", "คน/ตร.กม.", "ทะเบียนราษฎร ÷ พื้นที่โดยประมาณ", "#a38bff"],
  houses: ["จำนวนบ้าน", "หลัง", "กรมการปกครอง", "#ffb957"],
  gpp: [
    "ผลิตภัณฑ์จังหวัด",
    "ล้านบาท",
    "สศช. • ราคาประจำปี • " + (editions.gpp + 543) + " เบื้องต้น",
    "#49dba4",
  ],
  access: [
    "การเข้าถึง รพ.",
    "คน/รพ.",
    "ประชากร ÷ รพ. ที่ไม่ใช่เอกชน • สรพ.",
    "#f682aa",
  ],
  light: ["แสงไฟกลางคืน", "% พื้นที่สว่าง", "NASA VIIRS • ดัชนีภาพปี 2559", "#f5db76"],
  poverty: [
    "สัดส่วนคนจน",
    "%",
    "สศช. • ประชากรที่มีรายจ่ายเพื่อการบริโภคต่ำกว่าเส้นความยากจน",
    "#fba3ac",
  ],
  built: ["พื้นที่สิ่งปลูกสร้าง", "ตร.กม.", "JRC • GHS-BUILT-S R2023A", "#fac672"],
  growth: ["การเปลี่ยนแปลงประชากร", "%", "เทียบปีก่อน • กรมการปกครอง", "#35dee9"],
  policy: ["หน่วยบริการเพิ่ม", "หน่วย", "แบบจำลอง • ฐานปี 2565", "#35dee9"],
};
export type Metric = keyof typeof metrics;
export const num = (n: number, d = 0) =>
  n.toLocaleString("en-US", {
    maximumFractionDigits: d,
    minimumFractionDigits: d,
  });
export const fmt = (n: number, m: Metric) =>
  Number.isFinite(n)
    ? num(
        n,
        ["light", "growth", "built", "poverty"].includes(m)
          ? 2
          : m === "density"
            ? 1
            : 0,
      )
    : "ไม่มีข้อมูล";
export function period(m: Metric) {
  switch (m) {
    case "built":
      return [2000, 2005, 2010, 2015, 2020];
    case "gpp":
      return gppYears;
    case "poverty":
      return povertyYears;
    case "access":
    case "policy":
      return [2022];
    case "light":
      return [2016];
    case "growth":
      return years.slice(1);
    default:
      return years;
  }
}
export const population = (r: Row, y: number) =>
  r.pop[y] ? r.pop[y][0] + r.pop[y][1] : NaN;
export function value(
  r: Row,
  m: Metric,
  y: number,
  allocation: Record<string, number> = {},
) {
  switch (m) {
    case "built":
    case "poverty":
      return r[m]?.[y] ?? NaN;
    case "pop":
      return population(r, y);
    case "density":
      return population(r, y) / r.area;
    case "houses":
      return r.houses[y];
    case "gpp":
      return r.gpp[y];
    case "access":
      return population(r, 2022) / r.health;
    case "growth":
      return (population(r, y) / population(r, y - 1) - 1) * 100;
    case "light":
      return r.light;
    case "policy":
      return allocation[r.code] ?? 0;
  }
}
export function combine(rows: Row[], nationalPoverty?: Row["poverty"]): Row {
  const sum = (fn: (r: Row) => number) =>
    rows.reduce((acc, r) => acc + fn(r), 0);
  const area = sum((r) => r.area);
  return {
    name: "ประเทศไทย",
    en: "Thailand",
    code: "TH",
    area,
    health: sum((r) => r.health),
    pop: Object.fromEntries(
      years.map((y) => [
        y,
        [sum((r) => r.pop[y]?.[0]), sum((r) => r.pop[y]?.[1])] as [
          number,
          number,
        ],
      ]),
    ),
    houses: Object.fromEntries(years.map((y) => [y, sum((r) => r.houses[y])])),
    gpp: Object.fromEntries(
      period("gpp").map((y) => [y, sum((r) => r.gpp[y])]),
    ),
    light: sum((r) => r.light * r.area) / area,
    // Survey weights differ from the civil registration population.
    poverty: nationalPoverty,
    built: rows.every((r) => r.built)
      ? Object.fromEntries(
          period("built").map((y) => [y, sum((r) => r.built![y])]),
        )
      : undefined,
  };
}
// Five-year least-squares fit. Centring x at the middle year gives sum(x²) = 10.
export function forecast(r: Row, year: number) {
  function predict(end: number) {
    const ys = Array.from({ length: 5 }, (_, i) => population(r, end - 4 + i));
    const mean = ys.reduce((a, b) => a + b, 0) / 5;
    const slope = ys.reduce((acc, v, i) => acc + (i - 2) * v, 0) / 10;
    return Math.max(0, Math.round(mean + 3 * slope));
  }
  if (year < 2015) return null;
  const errors = years
    .filter((y) => y >= 2016 && y <= year)
    .map((y) => Math.abs(predict(y - 1) / population(r, y) - 1) * 100);
  return {
    estimate: predict(year),
    mape: errors.length ? errors.reduce((a, b) => a + b) / errors.length : null,
    tests: errors.length,
  };
}
export type Params = { budget: number; cost: number; target: number };
export const defaults = { budget: 500, cost: 25, target: 50000 };
export function simulate(rows: Row[], { budget, cost, target }: Params) {
  if (
    ![budget, cost, target].every(Number.isSafeInteger) ||
    budget < 0 ||
    budget > 10000 ||
    cost < 1 ||
    target < 1
  )
    throw RangeError("scenario");
  const allocation: Record<string, number> = Object.fromEntries(
    rows.map((r) => [r.code, 0]),
  );
  const ratio = (r: Row) =>
    population(r, 2022) / (r.health + allocation[r.code]);
  const gap = () =>
    rows.reduce(
      (a, r) =>
        a +
        Math.max(
          0,
          population(r, 2022) - (r.health + allocation[r.code]) * target,
        ),
      0,
    );
  const before = gap();
  let added = 0;
  for (let i = 0; i < Math.floor(budget / cost); i++) {
    const next = rows.reduce((a, b) => (ratio(b) > ratio(a) ? b : a));
    if (ratio(next) <= target) break;
    allocation[next.code]++;
    added++;
  }
  return { allocation, before, after: gap(), added, spent: cost * added };
}
export type Scenario = ReturnType<typeof simulate>;
export function csv(rows: Row[], m: Metric, y: number, params: Params) {
  // The built-up series extends beyond the registration calendar.
  if (m === "built") {
    const header =
      "province_code,province_th,year_ce,approx_area_km2,built_surface_km2";
    const lines = rows.map((r) =>
      [r.code, r.name, y, r.area, r.built?.[y] ?? ""].join(","),
    );
    return "\uFEFF" + [header, ...lines].join("\r\n");
  }
  const scenario = simulate(rows, params);
  const header = [
    "province_code",
    "province_th",
    "year_ce",
    "population",
    "male",
    "female",
    "houses",
    "approx_area_km2",
    "density",
    "nonprivate_hospitals_2022",
    "lit_share_pct_2016",
    "gpp_million_thb_" + editions.gpp + "_preliminary",
  ];
  if (m === "gpp" && y !== editions.gpp) header.push("gpp_million_thb_" + y);
  if (m === "policy")
    header.push(
      "simulated_new_units",
      "budget_million_thb",
      "cost_per_unit_million_thb",
      "target_people_per_unit",
    );
  if (m === "growth") header.push("population_change_pct");
  if (m === "access") header.push("people_per_nonprivate_hospital");
  if (m === "poverty") header.push("poverty_headcount_pct");
  const lines = rows.map((r) => {
    const row = [
      r.code,
      r.name,
      y,
      r.pop[y] ? population(r, y) : "",
      ...(r.pop[y] ?? ["", ""]),
      r.houses[y],
      r.area,
      r.pop[y] ? value(r, "density", y).toFixed(2) : "",
      r.health,
      r.light,
      r.gpp[editions.gpp],
    ];
    if (m === "gpp" && y !== editions.gpp) row.push(r.gpp[y]);
    if (m === "policy")
      row.push(
        scenario.allocation[r.code],
        params.budget,
        params.cost,
        params.target,
      );
    if (m === "growth" || m === "access") row.push(value(r, m, y).toFixed(3));
    if (m === "poverty") row.push(r.poverty?.[y] ?? "");
    return row.join(",");
  });
  return "\uFEFF" + [header.join(","), ...lines].join("\r\n");
}
