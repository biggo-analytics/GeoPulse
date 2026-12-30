import type { Province, Row } from "./model.ts";

export async function loadData() {
  const [map, pop, houses, health, gpp, light, built, poverty, cover] =
    await Promise.all(
      [
        "thailand",
        "population",
        "houses",
        "health",
        "gpp",
        "brightness",
        "built",
        "poverty",
        "grids/cover",
      ].map(async (name) => {
        const res = await fetch("/data/" + name + ".json");
        if (!res.ok) throw Error(name);
        return res.json();
      }),
    );
  const features: Province[] = map.features;
  const rows: Row[] = features.map(({ properties }) => {
    const { code } = properties;
    return {
      ...properties,
      pop: pop[code],
      houses: houses[code],
      health: health[code],
      gpp: gpp[code],
      light: light[code],
      built: built[code],
      poverty: poverty[code],
    };
  });
  return {
    features,
    rows,
    cover: cover as Record<string, { tree: number; built: number }>,
    nationalPoverty: poverty.TH as Row["poverty"],
  };
}
export type Data = Awaited<ReturnType<typeof loadData>>;
