import { readFile } from "node:fs/promises";
import { editions } from "../src/model.ts";
import { expect, test } from "@playwright/test";

test("Worker serves the catalogue, all provinces and filtered records from its asset binding", async ({
  request,
}) => {
  const catalogue = await request.get("/api/v1");
  expect(catalogue.ok()).toBe(true);
  const { datasets } = await catalogue.json();
  expect(datasets).toEqual([
    "population",
    "houses",
    "gpp",
    "health",
    "brightness",
  ]);
  for (const name of datasets) {
    const response = await request.get(`/api/v1/${name}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("max-age=300");
    expect(response.headers()["access-control-allow-origin"]).toBe("*");
    const table = await response.json();
    expect(Object.keys(table)).toHaveLength(77);
    const filtered = await request.get(`/api/v1/${name}?province=10`);
    expect(await filtered.json()).toEqual({ "10": table["10"] });
    if (name === "population")
      expect(table["10"]["2025"]).toEqual([2526272, 2896296]);
    if (name === "health") expect(table["10"]).toBe(51);
  }
});

test("Worker rejects unknown codes, unknown datasets and writes", async ({
  request,
}) => {
  for (const province of ["", "99", "1", "constructor"]) {
    const response = await request.get(
      `/api/v1/population?province=${province}`,
    );
    expect(response.status()).toBe(400);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(await response.json()).toHaveProperty("error");
  }
  expect((await request.get("/api/v1/missing")).status()).toBe(404);
  const post = await request.post("/api/v1/health");
  expect(post.status()).toBe(405);
  expect(post.headers().allow).toBe("GET");
});

test("map navigation, search, sorted rankings and return to country view", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await expect(page.locator("path[data-code]")).toHaveCount(77);
  await expect(page.locator(".big")).toContainText("65,809,011");
  const zoomOut = page.getByTitle("ย่อ", { exact: true });
  await expect(zoomOut).toBeDisabled();
  await page.getByTitle("ขยาย", { exact: true }).click();
  await expect(zoomOut).toBeEnabled();
  await page.getByTitle("กลับสู่ตำแหน่งเริ่มต้น").click();
  await expect(zoomOut).toBeDisabled();
  await page.getByTitle("เต็มแผนที่").click();
  await expect(page.getByRole("complementary")).toBeHidden();
  await page.getByTitle("แสดงแผงข้อมูล").click();

  const search = page.getByRole("textbox", { name: "ค้นหาจังหวัด" });
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("xyz");
  await expect(page.getByText("ไม่พบจังหวัด")).toBeVisible();
  await search.fill("Phuket");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "ภูเก็ต" })).toBeVisible();
  await expect(page.locator(".big")).toContainText("432,464");
  await page.getByTitle("กลับสู่ภาพรวม").click();
  await page.getByRole("button", { name: "ดูทั้งหมด" }).click();
  const dialog = page.getByRole("dialog", { name: "อันดับจังหวัด" });
  const ranks = dialog.locator(".rank");
  await expect(ranks).toHaveCount(77);
  await expect(ranks.first()).toContainText("กรุงเทพมหานคร");
  await dialog.getByRole("button", { name: /มากไปน้อย/ }).click();
  await expect(ranks.first()).toContainText("สมุทรสงคราม");
  await ranks.first().click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".big")).toContainText("185,281");
});

test("changing year and layer updates the dashboard and the downloaded 77-row CSV", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await page.getByTitle("2554", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("64,076,033");
  await page.getByRole("button", { name: "จำนวนบ้าน", exact: true }).click();
  await expect(page.locator(".big")).toContainText("22,240,259");
  await expect(page.locator(".date")).toContainText("2554");
  const started = page.waitForEvent("download");
  await page.getByTitle("ส่งออก CSV ทั้ง 77 จังหวัด").click();
  const download = await started;
  expect(download.suggestedFilename()).toBe("geopulse-houses-2011.csv");
  const csv = await readFile(await download.path(), "utf8");
  const [header, ...rows] = csv.split("\r\n");
  expect(header).toContain("province_code,province_th,year_ce");
  expect(rows).toHaveLength(77);
  expect(rows[0]).toMatch(
    /^10,กรุงเทพมหานคร,2011,5674843,2692954,2981889,2459680,/,
  );
  await page.getByTitle("2568", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("29,540,110");
});

test("People compares provinces and shows a forecast only with sufficient history", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await page.getByRole("button", { name: "People" }).click();
  await page.getByTitle("2568", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "จังหวัดเปรียบเทียบ" })
    .selectOption("50");
  const table = page.getByRole("table");
  await expect(table).toContainText("เชียงใหม่");
  await expect(table).toContainText("1,798,588");
  await expect(page.locator(".outcome")).toContainText("65,755,714");
  await expect(page.getByText(/ทดสอบย้อนหลัง 10 ปี/)).toContainText("MAPE 0.32%");
  await page.getByTitle("2554", { exact: true }).click();
  await expect(page.getByText(/เลือกปี 2558/)).toBeVisible();
  await expect(page.locator(".outcome")).toHaveCount(0);
});

test("Access toggles matched locations and Signals selects the correct year per source", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await page.getByRole("button", { name: "Access", exact: true }).click();
  await expect(page.locator(".summary")).toContainText("1,093 โรงพยาบาล");
  await expect(page.locator(".date")).toContainText("2565");
  const pins = page.locator("circle[data-hid]");
  await expect(pins).toHaveCount(875);
  await page.getByRole("checkbox", { name: /พิกัด/ }).uncheck();
  await expect(pins).toHaveCount(0);
  await page.getByRole("button", { name: "Signals" }).click();
  await expect(page.locator(".date")).toContainText(String(editions.gpp + 543));
  await page.getByTitle("2567", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("18,683,885");
  await page.getByRole("button", { name: "แสงไฟกลางคืน" }).click();
  await expect(page.locator(".date")).toContainText("2559");
  await expect(page.locator(".terrain")).toHaveCSS(
    "background-image",
    /lights\.webp/,
  );
  await expect(page.getByTitle("เล่นตามปี")).toHaveCount(0);
  await page.getByRole("button", { name: "Atlas", exact: true }).click();
  await expect(page.locator(".date")).toContainText(
    String(editions.population + 543),
  );
});

test("Policy Lab recalculates allocations and supports restoring the default scenario", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await page.getByRole("button", { name: "Policy Lab" }).click();
  const budget = page.getByRole("slider", { name: /งบรวม/ });
  const outcome = page.locator(".outcome");
  await expect(outcome).toContainText("+20 หน่วย");
  await budget.press("Home");
  await expect(outcome).toContainText("+0 หน่วย");
  await expect(page.locator(".summary")).toContainText(
    "13,628,534 → 13,628,534",
  );
  await budget.press("ArrowRight");
  await expect(outcome).toContainText("+1 หน่วย");
  await page.getByRole("slider", { name: /ต้นทุน/ }).press("End");
  await expect(outcome).toContainText("+0 หน่วย");
  await page.getByTitle("คืนค่าเริ่มต้น").click();
  await expect(outcome).toContainText("+20 หน่วย");
  await expect(page.locator(".summary")).toContainText(
    "13,628,534 → 12,628,534",
  );
});

test("assistant answers a suggestion and a Thai query without sending it to a server", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  await page.getByTitle("AI Assistant").click();
  const requests: string[] = [];
  page.on("request", (r) => {
    if (["xhr", "fetch"].includes(r.resourceType())) requests.push(r.url());
  });
  const dialog = page.getByRole("dialog", { name: "AI Assistant" });
  await dialog.getByRole("button", { name: "จังหวัดไหนมีประชากรมากที่สุด" }).click();
  await expect(dialog).toContainText("กรุงเทพมหานคร 5,422,568 คน");
  const input = dialog.getByRole("textbox", { name: "คำถาม" });
  await input.fill("ประชากรหญิงเชียงใหม่ ปี ๒๕๖๘");
  await input.press("Enter");
  await expect(dialog).toContainText("เชียงใหม่ 934,735 คน");
  await expect(input).toHaveValue("");
  expect(requests).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByTitle("แหล่งข้อมูล", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: /ประชากรและบ้าน/ }),
  ).toHaveAttribute("href", "https://data.go.th/dataset/popu2568");
});

test("failed data request presents a working retry action", async ({
  page,
}) => {
  await page.route(
    "**/data/population.json",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.goto("/#year=2025");
  await page.getByRole("button", { name: "ลองอีกครั้ง" }).click();
  await expect(page.locator(".big")).toContainText("65,809,011");
});

test.describe("phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("touch navigation, layers, dashboard drawer and search fit the viewport", async ({
    page,
  }) => {
    await page.goto("/#year=2025");
    await page.getByRole("button", { name: "ชั้นข้อมูล" }).tap();
    await page.getByRole("button", { name: "ความหนาแน่น" }).tap();
    await page.getByRole("button", { name: "ประเทศไทย", exact: true }).tap();
    await expect(page.locator(".summary")).toContainText("คน/ตร.กม.");
    await page.getByRole("button", { name: "กลับไปแผนที่" }).tap();
    const input = page.getByRole("textbox", { name: "ค้นหาจังหวัด" });
    await input.fill("กทม");
    await page.getByRole("button", { name: /กรุงเทพมหานคร.*Bangkok/ }).tap();
    await expect(
      page.getByRole("heading", { name: "กรุงเทพมหานคร" }),
    ).toBeInViewport();
    await page.getByRole("button", { name: "กลับไปแผนที่" }).tap();
    await page.getByTitle("เมนู", { exact: true }).tap();
    await page.getByRole("button", { name: "People" }).tap();
    await expect(
      page.getByRole("combobox", { name: "จังหวัดเปรียบเทียบ" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
});

test("province geometry on the map responds to clicks and timeline playback advances", async ({
  page,
}) => {
  await page.goto("/#year=2025");
  const chiangMai = page.locator('path[data-code="50"]');
  await expect(chiangMai).toBeVisible();
  const point = await chiangMai.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    for (let i = x + 3; i < x + width; i += 4)
      for (let j = y + 3; j < y + height; j += 4) {
        if (document.elementFromPoint(i, j) === el) return [i, j];
      }
    throw Error("No clickable area");
  });
  await page.mouse.click(point[0], point[1]);
  await expect(page.locator(".region h2")).toContainText("เชียงใหม่");
  await expect(page.locator(".big")).toContainText("1,798,588");
  await page
    .getByTitle(String(editions.population + 543), { exact: true })
    .click();
  await page.getByTitle("เล่นตามปี").click();
  await expect(page.locator(".date")).toContainText("2555");
  await page.getByTitle("หยุด").click();
  await expect(page.getByTitle("เล่นตามปี")).toBeVisible();
});
test("policy scenario can be reopened from its URL and rejects invalid parameters", async ({
  page,
}) => {
  await page.goto(
    "/#mode=Policy+Lab&budget=250&cost=0&target=50000&province=10",
  );
  await expect(page.locator(".outcome")).toContainText("+10 หน่วย");
  await expect(page.locator(".summary")).toContainText("กรุงเทพมหานคร");
  const budget = page.getByRole("slider", { name: /งบรวม/ });
  await budget.press("ArrowRight");
  await expect(page).toHaveURL(/budget=275/);
  await page.reload();
  await expect(page.locator(".outcome")).toContainText("+11 หน่วย");
});
