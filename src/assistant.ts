import {
  combine,
  metrics,
  period,
  population,
  value,
  type Row,
} from "./model.ts";

type Context = {
  cover: Record<string, { tree: number; built: number }>;
  nationalPoverty: Row["poverty"];
};

const measures = {
  poverty: ["คนจน", "ความยากจน", "ยากจน", "poverty", "จนที่สุด"],
  tree: ["ไม้ยืนต้น", "พื้นที่ป่า", "ป่าไม้", "ต้นไม้", "เรือนยอดไม้", "treecover"],
  built: ["สิ่งปลูกสร้าง", "พื้นที่ก่อสร้าง", "พื้นที่อาคาร", "built", "ghsl"],
  light: ["แสงไฟ", "แสงกลางคืน", "สว่าง", "nightlight"],
  access: ["ต่อโรงพยาบาล", "ต่อรพ", "การเข้าถึง"],
  density: ["ความหนาแน่น", "หนาแน่น", "แออัด", "ต่อตารางกิโลเมตร", "density"],
  hospitals: ["โรงพยาบาล", "รพ", "hospital", "สถานพยาบาล"],
  gpp: ["gpp", "ผลิตภัณฑ์จังหวัด", "มูลค่าเศรษฐกิจ", "เศรษฐกิจ"],
  houses: [
    "จำนวนบ้าน",
    "บ้านตามทะเบียน",
    "บ้านกี่หลัง",
    "หลังคาเรือน",
    "กี่หลัง",
    "houses",
  ],
  area: ["ขนาดพื้นที่", "พื้นที่", "เนื้อที่", "area"],
  pop: [
    "ประชากร",
    "จำนวนคน",
    "กี่คน",
    "คนอยู่",
    "คนมาก",
    "คนน้อย",
    "คนเยอะ",
    "population",
  ],
};
type Measure = keyof typeof measures;
const aliases: Record<string, string[]> = {
  "10": ["กทม", "กรุงเทพ", "bkk"],
  "14": ["อยุธยา"],
  "30": ["โคราช", "korat"],
  "34": ["อุบลฯ"],
  "84": ["สุราษฎร์ฯ"],
};
const display = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
const thYear = (year: number) => year + 543;

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - 0xe50))
    .replace(/(?:ปี\s*|พ\.?ศ\.?\s*)([4-9]\d)(?!\d)/g, "ปี25$1")
    .replace(/พ\.?ศ\.?(?=\s*\d)|ค\.?ศ\.?(?=\s*\d)/g, "")
    .replace(/[\s.,?]/g, "");
}

function identifyMeasure(q: string): Measure | undefined {
  // Prioritize precise phrases. Otherwise retrieve the closest bigram match
  // over short windows, allowing one spelling mistake in a longer Thai term.
  let best: Measure | undefined;
  let score = 0.68;
  for (const [key, phrases] of Object.entries(measures)) {
    for (const phrase of phrases) {
      if (q.includes(phrase)) return key as Measure;
      if (phrase.length < 6) continue;
      const pairs = new Set(
        Array.from(phrase.slice(1), (_, i) => phrase.slice(i, i + 2)),
      );
      const length = Math.min(q.length, phrase.length);
      for (let pos = 0; pos <= q.length - length; pos++) {
        let matches = 0;
        for (let i = pos; i < pos + length - 1; i++) {
          if (pairs.has(q.slice(i, i + 2))) matches++;
        }
        const similarity = (2 * matches) / (phrase.length + length - 2);
        if (similarity > score) {
          best = key as Measure;
          score = similarity;
        }
      }
    }
  }
  return best;
}

function places(q: string, rows: Row[]) {
  const names = rows
    .flatMap((row) =>
      [row.name, row.en, ...(aliases[row.code] ?? [])].map((name) => ({
        row,
        name: normalize(name),
      })),
    )
    .sort((a, b) => b.name.length - a.name.length);
  const found = new Map<Row, number>();
  let rest = q;
  for (const { row, name } of names) {
    if (!name || !rest.includes(name)) continue;
    found.set(row, q.indexOf(name));
    rest = rest.replaceAll(name, "|");
  }
  return {
    mentioned: [...found.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([row]) => row),
    rest,
  };
}

const help =
  "ถามได้จากข้อมูลรายจังหวัดเรื่องประชากร จำนวนบ้าน พื้นที่ ความหนาแน่น โรงพยาบาล GPP ความยากจน พื้นที่สิ่งปลูกสร้าง และไม้ยืนต้น เช่น “เชียงใหม่มีประชากรกี่คน ปี 2568” หรือ “5 จังหวัดที่มีประชากรมากที่สุด”";

export function answer(
  question: string,
  rows: Row[],
  year: number,
  current?: string,
  context?: Context,
): string {
  const q = normalize(question.slice(0, 500));
  if (!q || !rows.length) return help;
  if (
    /อำเภอ|ตำบล|พัทยา|เทศบาล|รายเขต|ภาคเหนือ|ภาคใต้|ภาคกลาง|ภาคตะวัน|ภาคอีสาน|ภาคอิสาน/.test(
      q,
    )
  ) {
    return "ข้อมูลนี้รองรับระดับจังหวัดและทั่วประเทศเท่านั้น " + help;
  }
  if (
    /คาดการณ์|ทำนาย|พยากรณ์|ทำไม|สาเหตุ|รายได้|อายุ|เด็ก|เกิดใหม่|ย้ายถิ่น|ตกงาน|เตียง|เอกชน|ครัวเรือน/.test(
      q,
    )
  ) {
    return "ข้อมูลที่มียังตอบเรื่องนี้ไม่ได้ " + help;
  }
  const { mentioned, rest } = places(q, rows);
  const nationwide =
    /ทั่วประเทศ|ทั้งประเทศ|ประเทศไทย|รวมประเทศ|ไทยมีประชากร|national/.test(q);
  const ranking =
    /ที่สุด|จัดอันดับ|อันดับ|ลำดับ|ท็อป|top|bottom|จังหวัดไหน|จังหวัดใด|จังหวัดอะไร|สูงสุด|ต่ำสุด|โตเร็วสุด|มากสุด|น้อยสุด|เยอะสุด|สูงเป็น/.test(
      q,
    );
  const growth =
    /เติบโต|ขยายตัว|เพิ่ม|ลดลง|ลดมาก|หดตัว|เปลี่ยนแปลง|เทียบปีก่อน|ต่างจากปีก่อน|growth|โตสุด|โตเร็ว/.test(
      q,
    );
  const sex =
    /ชาย|หญิง/.test(q) && !/ชาย.*หญิง|หญิง.*ชาย/.test(q)
      ? q.includes("ชาย")
        ? 0
        : 1
      : undefined;
  const key =
    identifyMeasure(rest) ??
    (growth || sex !== undefined || (mentioned.length && /เทียบ|vs/.test(q))
      ? "pop"
      : undefined);
  if (!key) return help;
  if (/ปี\d{1,3}(?!\d)/.test(q))
    return "กรุณาระบุปี พ.ศ. หรือ ค.ศ. 4 หลัก เช่น 2568 หรือ 2025";

  const years = [
    ...new Set(
      Array.from(q.matchAll(/\d{4}/g), ([n]) => (+n >= 2400 ? +n - 543 : +n)),
    ),
  ].sort((a, b) => a - b);
  if (years.length > 2) return "เปรียบเทียบได้ครั้งละสองปี กรุณาระบุปีเริ่มต้นและปีสิ้นสุด";
  if (key === "poverty" && /กี่คน|จำนวนคนจน|จำนวนผู้ยากจน|กี่ครอบครัว/.test(q)) {
    return "สศช. เผยแพร่สัดส่วนคนจนเป็นร้อยละในชุดข้อมูลนี้ ไม่สามารถนำไปคูณกับยอดทะเบียนเพื่อหาจำนวนคนได้";
  }
  const isCover =
    key === "tree" ||
    (key === "built" &&
      (/worldcover|esa|ภาพดาวเทียม/.test(q) ||
        (!growth && /สัดส่วน|ร้อยละ|เปอร์เซ็นต์|%/.test(q))));
  if (isCover && !context?.cover) return "ยังไม่มีข้อมูล ESA WorldCover สำหรับคำถามนี้";
  const metric =
    key === "hospitals"
      ? "access"
      : key === "area" || key === "tree"
        ? "pop"
        : key;
  const available = isCover ? [2021] : period(metric);
  if (isCover && /ตรกม|ตารางกิโลเมตร|กี่ไร่/.test(q))
    return "ESA WorldCover ปี 2564 ในระบบแสดงสัดส่วนพื้นที่เป็นร้อยละ ลองถามสัดส่วนพื้นที่ไม้ยืนต้นหรือสิ่งปลูกสร้าง";
  const latest = available.at(-1)!;
  const end =
    years.at(-1) ??
    (available.includes(year) && !q.includes("ล่าสุด") ? year : latest);
  const interval = key === "built" && !isCover && !/ปีก่อน|ปีที่แล้ว/.test(q) ? 5 : 1;
  const start =
    years.length === 2 ? years[0] : growth ? end - interval : undefined;
  if (key === "area" && start !== undefined)
    return "พื้นที่ในระบบใช้ขอบเขตจังหวัดชุดเดียว จึงเทียบต่างปีไม่ได้";
  if (
    !available.includes(end) ||
    (start !== undefined && !available.includes(start))
  ) {
    if (isCover) return "ภาพ ESA WorldCover มีเฉพาะปี 2564 จึงเทียบต่างปีไม่ได้";
    if (key === "built")
      return `พื้นที่สิ่งปลูกสร้างของ JRC มีเฉพาะปี พ.ศ. ${available.map(thYear).join(", ")}`;
    if (available.length === 1)
      return `${key === "hospitals" ? "จำนวนโรงพยาบาล" : metrics[metric][0]} มีเฉพาะปี ${thYear(latest)} จึงเทียบต่างปีไม่ได้`;
    return `ไม่มีข้อมูลปีที่ขอ ช่วงปีที่มีคือ พ.ศ. ${thYear(available[0])}–${thYear(latest)}`;
  }
  if (mentioned.length > 5) return "ระบุได้ครั้งละไม่เกิน 5 จังหวัด หรือถามอันดับทั่วประเทศ";
  if (
    !mentioned.length &&
    /จังหวัด(?!ไหน|ใด|อะไร|ที่|ทั่ว|ทั้งหมด|แรก|สุดท้าย|นี้)/.test(q) &&
    !ranking &&
    !nationwide
  ) {
    return "ไม่พบชื่อจังหวัด กรุณาลองพิมพ์ชื่อเต็ม เช่น เชียงใหม่";
  }
  const selected = rows.find((row) => row.code === current);
  const targets = mentioned.length
    ? mentioned
    : selected && !nationwide && !ranking
      ? [selected]
      : [];
  if (!targets.length && q.includes("จังหวัดนี้"))
    return "เลือกจังหวัดบนแผนที่หรือระบุชื่อจังหวัดในคำถาม";

  const percent =
    key !== "poverty" &&
    start !== undefined &&
    /อัตรา|ร้อยละ|เปอร์เซ็นต์|%|โตเร็ว/.test(q);
  const perCapita = key === "gpp" && /ต่อคน|ต่อหัว/.test(q);
  const coverSource =
    "ESA WorldCover (2564)" +
    (!targets.length && !ranking
      ? " · ค่าเฉลี่ยถ่วงน้ำหนักตามเนื้อที่จังหวัดโดยประมาณ"
      : "");
  const [label, unit, source] = {
    poverty: [
      "สัดส่วนคนจนด้านรายจ่าย",
      "%",
      "สศช. · สำรวจภาวะเศรษฐกิจและสังคมของครัวเรือน",
    ],
    built: isCover
      ? ["สัดส่วนพื้นที่สิ่งปลูกสร้าง", "%", coverSource]
      : ["พื้นที่สิ่งปลูกสร้างโดยประมาณ", "ตร.กม.", "JRC · GHS-BUILT-S"],
    tree: ["สัดส่วนพื้นที่ไม้ยืนต้น", "%", coverSource + " · อาจรวมพื้นที่เพาะปลูกไม้ยืนต้น"],
    pop: [
      sex === 0 ? "ประชากรชาย" : sex === 1 ? "ประชากรหญิง" : "ประชากรตามทะเบียน",
      "คน",
      "กรมการปกครอง",
    ],
    density: [
      "ความหนาแน่นประชากร",
      "คน/ตร.กม.",
      "กรมการปกครอง และ OpenGISData-Thailand",
    ],
    houses: ["บ้านตามทะเบียน", "หลัง", "กรมการปกครอง"],
    hospitals: ["โรงพยาบาลในทะเบียนที่ไม่ได้ระบุสังกัดเอกชน", "แห่ง", "สรพ."],
    access: [
      "ประชากรต่อโรงพยาบาล",
      "คน/รพ.",
      "กรมการปกครอง และ สรพ. (ไม่รวมเอกชน)",
    ],
    light: ["พื้นที่สว่างโดยประมาณ", "%", "NASA VIIRS"],
    gpp: [
      perCapita ? "GPP หารด้วยประชากรตามทะเบียน" : "GPP รวม",
      perCapita ? "บาท/คน" : "ล้านบาท",
      "สภาพัฒน์ ณ ราคาประจำปี" +
        (perCapita ? " และกรมการปกครอง" : "") +
        (end === period("gpp").at(-1)
          ? " (ปี " + (end + 543) + " เป็นข้อมูลเบื้องต้น)"
          : ""),
    ],
    area: ["พื้นที่โดยประมาณ", "ตร.กม.", "OpenGISData-Thailand"],
  }[key];
  const changeUnit = unit === "%" ? "จุดเปอร์เซ็นต์" : unit;
  function read(row: Row, y: number) {
    if (isCover && context) {
      const field = key === "tree" ? "tree" : "built";
      if (row.code === "TH")
        return (
          rows.reduce(
            (sum, r) => sum + r.area * context.cover[r.code]?.[field],
            0,
          ) / row.area
        );
      return context.cover[row.code]?.[field] ?? NaN;
    }
    if (key === "hospitals") return row.health;
    if (key === "area") return row.area;
    if (key === "pop" && sex !== undefined) return row.pop[y][sex];
    if (perCapita) return (row.gpp[y] * 1_000_000) / population(row, y);
    return value(row, metric, y);
  }
  function result(row: Row) {
    const now = read(row, end);
    const then = start === undefined ? undefined : read(row, start);
    const missing: number[] = [];
    if (start !== undefined && !Number.isFinite(then)) missing.push(start);
    if (!Number.isFinite(now)) missing.push(end);
    if (missing.length) {
      const cause =
        key === "poverty" && missing.some((y) => row.poverty?.[y] === null)
          ? "ไม่มีการเผยแพร่"
          : "ไม่มีข้อมูล";
      return {
        score: NaN,
        text: `${cause}ปี ${missing.map(thYear).join(", ")}`,
      };
    }
    const diff = then === undefined ? now : now - then;
    const score = percent && then !== undefined ? (diff / then) * 100 : diff;
    const change = diff > 0 ? "เพิ่มขึ้น" : diff < 0 ? "ลดลง" : "เท่าเดิม";
    const delta =
      then === undefined
        ? ""
        : ` (${change} ${display.format(Math.abs(score))}${percent ? "%" : " " + changeUnit})`;
    const before = then === undefined ? "" : display.format(then) + " → ";
    const sexes =
      key === "pop" &&
      q.includes("ชาย") &&
      q.includes("หญิง") &&
      start === undefined
        ? ` (ชาย ${display.format(row.pop[end][0])} หญิง ${display.format(row.pop[end][1])})`
        : "";
    return {
      score,
      text: `${before}${display.format(now)} ${unit}${delta}${sexes}`,
    };
  }
  const periodLabel =
    key === "area"
      ? ""
      : ` ปี ${start === undefined ? "" : thYear(start) + "–"}${thYear(end)}`;
  const title = label + periodLabel;
  const footer = `\nที่มา · ${source}`;
  if (ranking) {
    const ascending = /น้อย|ต่ำ|เล็ก|ลดลง|ลดมาก|หดตัว|bottom/.test(q);
    const rank = rows
      .map((row) => ({ row, ...result(row) }))
      .filter((item) => Number.isFinite(item.score))
      .sort((a, b) => (ascending ? 1 : -1) * (a.score - b.score));
    const limit = Number(
      q
        .match(
          /(?:top|bottom|ท็อป|อันดับ)(\d{1,2})(?!\d)|(?<!\d)(\d{1,2})(?:อันดับ|จังหวัด)/,
        )
        ?.slice(1)
        .find(Boolean) ?? 1,
    );
    if (limit > 10) return "แสดงได้ครั้งละไม่เกิน 10 อันดับ กรุณาลดจำนวนจังหวัด";
    const requested = targets.length
      ? rank.filter((item) => targets.includes(item.row))
      : rank.slice(0, Math.max(1, limit));
    const lines = requested.map(
      (item) =>
        `${rank.findIndex((r) => r.score === item.score) + 1}. ${item.row.name} ${item.text}`,
    );
    for (const row of targets)
      if (!rank.some((item) => item.row === row))
        lines.push(`${row.name} ${result(row).text}`);
    if (!lines.length) lines.push("ไม่มีข้อมูลที่ใช้จัดอันดับได้");
    if (rank.length < rows.length)
      lines.push(`มีข้อมูลครบ ${rank.length} จาก ${rows.length} จังหวัด`);
    return `${title} เรียงจาก${ascending ? "น้อย" : "มาก"}\n${lines.join("\n")}${footer}`;
  }
  const lines = targets.length
    ? targets.map((row) => `${row.name} ${result(row).text}`)
    : [`ทั่วประเทศ ${result(combine(rows, context?.nationalPoverty)).text}`];
  if (targets.length === 2 && start === undefined) {
    const difference = Math.abs(read(targets[0], end) - read(targets[1], end));
    if (Number.isFinite(difference))
      lines.push(`ต่างกัน ${display.format(difference)} ${changeUnit}`);
  }
  return `${title}\n${lines.join("\n")}${footer}`;
}
