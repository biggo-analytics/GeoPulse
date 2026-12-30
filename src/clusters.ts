import { population, type Row } from "./model.ts";

type Cover = Record<string, { tree: number; built: number }>;
type Group = {
  members: string[];
  summary: string;
  means: Record<string, number>;
};

const dimensions = [
  ["density", "ความหนาแน่นสูง", "ความหนาแน่นต่ำ", Math.log],
  ["growth", "การเติบโตสูง", "การเติบโตต่ำ", (x: number) => x],
  ["gppPerPerson", "GPP ต่อคนสูง", "GPP ต่อคนต่ำ", Math.log],
  ["access", "คนต่อ รพ. มาก", "คนต่อ รพ. น้อย", Math.log],
  ["tree", "พื้นที่ไม้ยืนต้นมาก", "พื้นที่ไม้ยืนต้นน้อย", Math.log1p],
  ["built", "พื้นที่สิ่งปลูกสร้างมาก", "พื้นที่สิ่งปลูกสร้างน้อย", Math.log1p],
] as const;

function features(row: Row, cover: Cover) {
  const { tree, built } = cover[row.code] ?? {};
  const validCover = [tree, built].every(
    (n) => Number.isFinite(n) && n >= 0 && n <= 100,
  );
  const validNumbers = [row.area, row.health, row.gpp[2024]].every(
    (n) => Number.isFinite(n) && n > 0,
  );
  const validPopulation = [2020, 2022, 2024, 2025].every(
    (year) =>
      row.pop[year]?.length === 2 &&
      row.pop[year].every((n) => Number.isSafeInteger(n) && n >= 0) &&
      population(row, year) > 0,
  );
  if (
    !validCover ||
    tree + built > 100.0001 ||
    !validPopulation ||
    !validNumbers
  ) {
    throw new RangeError(
      `Incomplete or invalid clustering inputs for province ${row.code}`,
    );
  }
  return [
    population(row, 2025) / row.area,
    100 * (population(row, 2025) / population(row, 2020) - 1),
    (row.gpp[2024] * 1_000_000) / population(row, 2024),
    population(row, 2022) / row.health,
    tree,
    built,
  ];
}

function mean(values: number[]) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function standardize(rows: number[][]) {
  const columns = dimensions.map(([, , , transform], i) => {
    const values = rows.map((row) => transform(row[i]));
    const mu = mean(values);
    const sd = Math.sqrt(mean(values.map((v) => (v - mu) ** 2)));
    // Ignore constant features and bound the leverage of extreme values.
    return values.map((v) =>
      sd < 1e-12 ? 0 : Math.min(3, Math.max(-3, (v - mu) / sd)),
    );
  });
  return rows.map((_, i) => columns.map((c) => c[i]));
}

function distance(a: number[], b: number[]) {
  let sum = 0;
  for (let j = 0; j < a.length; j++) sum += (a[j] - b[j]) ** 2;
  return sum;
}

function centroid(points: number[][], ids: number[]) {
  return dimensions.map((_, j) => mean(ids.map((i) => points[i][j])));
}

function partition(points: number[][], k: number) {
  let best: number[][] = [];
  let cost = Infinity;
  // Try each province as the first seed. Farthest-first initialization avoids
  // random starts and the stable input order settles equal distances.
  for (const seed of points) {
    let centres = [seed];
    const nearest = points.map(() => Infinity);
    while (centres.length < k) {
      const last = centres[centres.length - 1];
      let farthest = 0;
      for (let i = 0; i < points.length; i++) {
        nearest[i] = Math.min(nearest[i], distance(points[i], last));
        if (nearest[i] > nearest[farthest]) farthest = i;
      }
      if (nearest[farthest] === 0)
        throw new RangeError("Too few distinct province profiles");
      centres.push(points[farthest]);
    }
    const assignment = points.map(() => -1);
    for (let pass = 0; pass < 100; pass++) {
      let changed = false;
      let loss = 0;
      const groups: number[][] = centres.map(() => []);
      points.forEach((point, i) => {
        const d = centres.map((c) => distance(c, point));
        const closest = d.indexOf(Math.min(...d));
        if (assignment[i] !== closest) changed = true;
        assignment[i] = closest;
        groups[closest].push(i);
        loss += d[closest];
      });
      if (groups.some((group) => !group.length)) break;
      if (!changed) {
        if (loss < cost) {
          best = groups;
          cost = loss;
        }
        break;
      }
      centres = groups.map((group) => centroid(points, group));
    }
  }
  if (best.length !== k) throw new Error("No converged nonempty partition");
  return best;
}

export function cluster(rows: Row[], cover: Cover): Group[] {
  if (
    rows.length !== 77 ||
    new Set(rows.map((r) => r.code)).size !== 77 ||
    rows.some((r) => !/^\d{2}$/.test(r.code))
  ) {
    throw new RangeError("Expected 77 distinct province codes");
  }
  const sorted = [...rows].sort((a, b) => Number(a.code) - Number(b.code));
  const raw = sorted.map((row) => features(row, cover));
  const scaled = standardize(raw);
  return partition(scaled, 5)
    .sort((a, b) => b.length - a.length || a[0] - b[0])
    .map((ids) => {
      const centre = centroid(scaled, ids);
      const means = centroid(raw, ids);
      const summary = centre
        .map((v, i) => ({
          magnitude: Math.abs(v),
          text: dimensions[i][v >= 0 ? 1 : 2],
        }))
        .sort((a, b) => b.magnitude - a.magnitude)
        .slice(0, 2)
        .map((item) => item.text)
        .join(" · ");
      return {
        members: ids.map((i) => sorted[i].code),
        summary,
        means: Object.fromEntries(
          dimensions.map(([key], i) => [key, means[i]]),
        ),
      };
    });
}
