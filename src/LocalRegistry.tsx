import { useEffect, useMemo, useState } from "react";
import { json } from "./grids.ts";
import type { Row } from "./model.ts";

export type Totals = [string, number, number, number];
export type LocalData = {
  year: number;
  districts: Record<string, Totals>;
  tambons: Record<string, Totals>;
};

// Never mix years within a map. The boundaries use the baseline geographic
// codes, and later NHA snapshots may introduce new codes or retire old ones.
function matchesProvince(base: LocalData, next: LocalData, row: Row) {
  return (["districts", "tambons"] as const).every((level) => {
    const codes = Object.keys(base[level]).filter((c) =>
      c.startsWith(row.code),
    );
    let male = 0,
      female = 0,
      houses = 0;
    for (const code of codes) {
      const totals = next[level]?.[code];
      if (!totals) return false;
      male += totals[1];
      female += totals[2];
      houses += totals[3];
    }
    return (
      male === row.pop[next.year]?.[0] &&
      female === row.pop[next.year]?.[1] &&
      houses === row.houses[next.year]
    );
  });
}

export function useRegistry(base: LocalData | undefined, row: Row) {
  const [releases, setReleases] = useState<number[]>([]);
  const [selection, select] = useState<number>();
  const [snapshot, setSnapshot] = useState<{
    year: number;
    data?: LocalData;
  }>();
  useEffect(() => {
    json<{ local: string[] }>("refresh")
      .then(({ local }) => {
        setReleases(
          local
            .filter((stem) => /^local-population-nha-\d{4}$/.test(stem))
            .map((stem) => Number(stem.slice(-4)))
            .sort((a, b) => b - a),
        );
      })
      .catch(() => {
        // The installed baseline also works without the optional index.
        setReleases([]);
      });
  }, []);
  const baseline = base?.year;
  const years = baseline
    ? [...releases.filter((y) => y > baseline), baseline]
    : [];
  const requested = selection ?? years[0];
  const pending =
    !!baseline && requested !== baseline && snapshot?.year !== requested;
  useEffect(() => {
    if (!pending) return;
    let current = true;
    json<LocalData>("local-population-nha-" + requested)
      .then((next) => {
        if (current)
          setSnapshot({
            year: requested,
            data: next.year === requested ? next : undefined,
          });
      })
      .catch(() => {
        if (current) setSnapshot({ year: requested });
      });
    return () => {
      current = false;
    };
  }, [pending, requested]);
  const local = useMemo(() => {
    const next = snapshot?.data;
    return base &&
      next &&
      next.year === requested &&
      matchesProvince(base, next, row)
      ? next
      : base;
  }, [base, snapshot, row, requested]);
  return {
    local,
    requested,
    years,
    select,
    pending,
  };
}

export function RegistryControl({
  registry,
}: {
  registry: ReturnType<typeof useRegistry>;
}) {
  const { years, requested, select, local, pending } = registry;
  if (!local || years.length < 2) return null;
  return (
    <>
      <label className="registryYear">
        ปีทะเบียนราษฎร
        <select value={requested} onChange={(e) => select(+e.target.value)}>
          {years.map((y) => (
            <option value={y} key={y}>
              {y + 543}
            </option>
          ))}
        </select>
      </label>
      {requested !== local.year && (
        <p role="status">
          {pending ? "กำลังโหลดทะเบียน…" : "ข้อมูลปีที่เลือกไม่พร้อมสำหรับขอบเขตนี้"} แสดงปี{" "}
          {local.year + 543}
        </p>
      )}
    </>
  );
}
