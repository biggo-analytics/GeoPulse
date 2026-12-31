import editions from "../public/data/editions.json" with { type: "json" };
// Keep read-only datasets on Cloudflare Static Assets. Only API requests run JS.
type Env = { ASSETS: { fetch: (r: Request) => Promise<Response> } };
const names = ["population", "houses", "gpp", "health", "brightness"];
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const send = (body: unknown, status = 200) =>
      Response.json(body, {
        status,
        headers: {
          "Cache-Control": status === 200 ? "public, max-age=300" : "no-store",
          "Access-Control-Allow-Origin": "*",
          "X-Content-Type-Options": "nosniff",
        },
      });
    if (request.method !== "GET")
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    if (url.pathname === "/api/v1")
      return send({
        datasets: names,
        usage: "/api/v1/{dataset}?province=10",
        population: "2011–" + editions.population + " CE [male,female]",
        houses: "2011–" + editions.population + " CE registered houses",
        gpp:
          "2011–" +
          editions.gpp +
          " CE THB million, current prices (" +
          editions.gpp +
          " preliminary)",
        health: "2022 non-private hospitals",
        brightness: "2016 bright pixel share (%)",
        sources: "https://github.com/biggo-analytics/GeoPulse/tree/main/docs",
      });
    const name = url.pathname.split("/").pop()!;
    if (!names.includes(name) || url.pathname !== "/api/v1/" + name)
      return send({ error: "Unknown dataset" }, 404);
    const data = await env.ASSETS.fetch(
      new Request(new URL("/data/" + name + ".json", url)),
    );
    if (!data.ok) return send({ error: "Data unavailable" }, 503);
    const table = (await data.json()) as Record<string, unknown>;
    const province = url.searchParams.get("province");
    if (province === null) return send(table);
    if (!/^\d{2}$/.test(province) || !Object.hasOwn(table, province))
      return send({ error: "Unknown province code" }, 400);
    return send({ [province]: table[province] });
  },
};
