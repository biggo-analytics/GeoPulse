// Geography only. Do not put search text, arbitrary map clicks or registry
// figures in the URL. Verify membership against the loaded province as well.
export type LocalView =
  | { level: "districts"; zone?: string }
  | { level: "areas"; district?: string; zone?: string }
  | { level: "villages"; district?: string; zone: string; village?: string };

export function readArea(params: URLSearchParams, province: string): LocalView {
  const home: LocalView = { level: "districts" };
  if (!province || params.get("view") !== "local") return home;
  const district = params.get("district") || undefined;
  const zone = params.get("zone") || undefined;
  const village = params.get("village") || undefined;
  const level = params.get("level");
  if (district && (!/^\d{4}$/.test(district) || !district.startsWith(province)))
    return home;
  if (zone && !zone.startsWith(district ?? province)) return home;
  if (level === "districts" && zone && /^\d{4}$/.test(zone))
    return { level, zone };
  if (zone && !/^\d{6}$/.test(zone)) return home;
  if (level === "areas") return { level, district, zone };
  if (level === "villages" && zone) {
    if (
      village &&
      (!/^\d{7,9}$/.test(village) || !village.startsWith(province))
    )
      return { level: "areas", district, zone };
    return { level, district, zone, village };
  }
  return home;
}

export function writeArea(params: URLSearchParams, view: LocalView) {
  params.set("view", "local");
  if (view.level === "districts" && !view.zone) return;
  params.set("level", view.level);
  if (view.level !== "districts" && view.district)
    params.set("district", view.district);
  if (view.zone) params.set("zone", view.zone);
  if (view.level === "villages" && view.village)
    params.set("village", view.village);
}

export function areaLink(province: string, view: LocalView) {
  const params = new URLSearchParams({ province });
  writeArea(params, view);
  return location.origin + location.pathname + "#" + params;
}
