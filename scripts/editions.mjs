// Produce a small, typed calendar from validated data, independent of wall clock.
import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../public/data/", import.meta.url);
async function table(name) {
  return JSON.parse(await readFile(new URL(name + ".json", root), "utf8"));
}
async function end(name) {
  const rows = Object.values(await table(name));
  const last = Math.max(...Object.keys(rows[0]).map(Number));
  const expected = Array.from({ length: last - 2010 }, (_, i) =>
    String(i + 2011),
  ).join();
  if (
    !Number.isInteger(last) ||
    last < 2024 ||
    last > 2100 ||
    rows.length !== (name === "poverty" ? 78 : 77) ||
    rows.some((row) => Object.keys(row).join() !== expected)
  )
    throw Error("Incomplete annual release: " + name);
  return last;
}
const population = await end("population");
if ((await end("houses")) !== population)
  throw Error("Unmatched registration years");
const dates = new Set(
  (await table("grids/truecolor")).map((x) =>
    x.url.split("/default/")[1]?.slice(0, 10),
  ),
);
const modis = Array.from(dates)[0];
if (dates.size !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(modis))
  throw Error("Mixed MODIS observation dates");
const projection = (await table("grids/projection/index")).year;
const result = {
  population,
  poverty: await end("poverty"),
  gpp: await end("gpp"),
  projection,
  modis,
};
const json = JSON.stringify(result, null, 2) + "\n";
const target = new URL("editions.json", root);
if (process.argv.includes("--check")) {
  if ((await readFile(target, "utf8")) !== json)
    throw Error("Stale map calendar. Run node scripts/editions.mjs");
} else await writeFile(target, json);
