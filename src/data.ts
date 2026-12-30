import type { Province, Row } from "./model.ts";

export async function loadData() {
  const [map, pop, houses, health, gpp, light] = await Promise.all(
    ["thailand", "population", "houses", "health", "gpp", "brightness"].map(
      async (name) => {
        const res = await fetch("/data/" + name + ".json");
        if (!res.ok) throw Error(name);
        return res.json();
      },
    ),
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
    };
  });
  return { features, rows };
}
export type Data = Awaited<ReturnType<typeof loadData>>;
