import { useEffect, useEffectEvent, useMemo, useState } from "react";
import L from "leaflet";
import { json } from "./grids.ts";

export type VillageReport = {
  province: string;
  year: number;
  rows: [
    code: string,
    name: string,
    male: number | null,
    female: number | null,
    houses: number | null,
    lat: number | null,
    lon: number | null,
  ][];
};

export function useVillages(province: string, tambons?: string[]) {
  const [source, setSource] = useState<VillageReport>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const requested = !!tambons && source?.province !== province;
  useEffect(() => {
    if (!requested) return;
    let current = true;
    setError(false);
    json<VillageReport>("villages/" + province)
      .then((report) => {
        if (report.province !== province) throw new Error("Province mismatch");
        if (current) setSource(report);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [province, requested, attempt]);
  const rows = useMemo(() => {
    if (!tambons || source?.province !== province) return [];
    return source.rows
      .filter(([code]) => tambons.includes(code.slice(0, 6)))
      .map(([code, name, male, female, houses, lat, lon]) => ({
        code,
        name,
        male,
        female,
        houses,
        total: male == null || female == null ? null : male + female,
        point: lat == null || lon == null ? undefined : L.latLng(lat, lon),
      }));
  }, [province, source, tambons]);
  return {
    rows,
    year: source?.year,
    loading: requested && !error,
    failed: requested && error,
    retry: () => retry((n) => n + 1),
  };
}

type Village = ReturnType<typeof useVillages>["rows"][number];

export function useVillageMarkers(
  map: L.Map | undefined,
  villages: Village[] | undefined,
  selected: Village | undefined,
  onSelect: (code: string) => void,
) {
  const pick = useEffectEvent(onSelect);
  useEffect(() => {
    if (!map || !villages) return;
    const group = L.layerGroup().addTo(map);
    for (const { code, name, point } of villages) {
      if (!point) continue;
      const active = selected?.code === code;
      const label = document.createElement("span");
      label.textContent = name || "ไม่ระบุชื่อ";
      L.marker(point, {
        title: label.textContent + " · " + code,
        icon: L.divIcon({
          className: "villagePin" + (active ? " selected" : ""),
          iconSize: [28, 28],
        }),
        zIndexOffset: active ? 1000 : 0,
        riseOnHover: true,
      })
        .bindTooltip(label, {
          direction: "top",
          permanent: active,
          offset: [0, -12],
        })
        .on("click", () => pick(code))
        .addTo(group);
    }
    return () => {
      group.remove();
    };
  }, [map, villages, selected]);
}

export function VillageSource({ year }: { year?: number }) {
  return (
    <a
      href="https://data.go.th/dataset/gis-01"
      target="_blank"
      rel="noreferrer"
    >
      กรมการปกครอง GIS-01{year && " · ปรับปรุง " + (year + 543)} ↗
    </a>
  );
}
