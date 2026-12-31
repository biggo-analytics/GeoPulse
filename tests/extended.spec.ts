import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function openLocal(page: Page) {
  await page.goto("/#province=83");
  await page.getByTitle("สำรวจพื้นที่", { exact: true }).click();
  const province = page.getByRole("combobox", { name: "จังหวัดพื้นที่" });
  await province.selectOption("83");
  await expect(
    page.getByRole("heading", { name: "ภูเก็ต", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /3 อำเภอ/ })).toBeVisible();
}

test("Local drills into Phuket districts and subdistricts and exports the active level", async ({
  page,
}) => {
  await openLocal(page);
  const releases = JSON.parse(await readFile("public/data/refresh.json", "utf8"));
  if (releases.local.some((key: string) => /^local-population-nha-/.test(key))) {
    await page.getByRole("combobox", { name: "ปีทะเบียนราษฎร" }).selectOption("2025");
  }
  const search = page.getByRole("textbox", { name: "ค้นหาในพื้นที่" });
  await search.fill("8301");
  await page.getByRole("button", { name: /เมืองภูเก็ต.*253,052/ }).click();
  await expect(page.getByRole("heading", { name: "เมืองภูเก็ต" })).toBeVisible();
  await expect(page.getByText("161,181", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "สำรวจระดับตำบล" }).click();
  await expect(page.getByRole("heading", { name: /17 พื้นที่ตำบล/ })).toBeVisible();
  await search.fill("ตลาดใหญ่");
  await page.getByRole("button", { name: /ตลาดใหญ่.*48,752/ }).click();
  await expect(page.getByRole("heading", { name: "ตลาดใหญ่" })).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByTitle("ดาวน์โหลดข้อมูลพื้นที่").click();
  const download = await file;
  expect(download.suggestedFilename()).toBe("geopulse-83-areas.csv");
  const contents = await readFile(await download.path(), "utf8");
  expect(contents.split("\r\n")).toHaveLength(18);
  expect(contents).toContain(
    '"830101","ตลาดใหญ่","เมืองภูเก็ต","22562","26190","48752","16285"',
  );
  await page.getByTitle("กลับสู่ Atlas").click();
  await expect(page.getByRole("textbox", { name: "ค้นหาจังหวัด" })).toBeVisible();
});

test("a facility opens native WorldCover and WorldPop analysis with a responsive search radius", async ({
  page,
}) => {
  await openLocal(page);
  await page.getByRole("button", { name: "สถานบริการ", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "24 จุดในจังหวัด" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "ประเภทสถานบริการ" })
    .selectOption("โรงพยาบาล");
  await expect(
    page.getByRole("heading", { name: "4 จุดในจังหวัด" }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "ค้นหาในพื้นที่" }).fill("วชิระภูเก็ต");
  await page.getByRole("button", { name: /โรงพยาบาลวชิระภูเก็ต/ }).click();
  await expect(
    page.getByRole("heading", { name: "วิเคราะห์รอบจุด" }),
  ).toBeVisible();
  const field = (name: string) =>
    page.locator(".inspect .field").filter({ hasText: name }).locator("b");
  const pixels = field("พิกเซล 10 ม.");
  // Check the native raster output, not just the labels or a successful HTTP response.
  await expect(pixels).toHaveText(/^9,\d{3}$/, { timeout: 15_000 });
  await expect(field("ประชากรในรัศมี")).toHaveText(/[\d,]+\.\d คน/);
  await expect(field("สถานบริการในรัศมี")).toContainText(/[1-9] แห่ง/);
  await page.getByRole("button", { name: "250 ม.", exact: true }).click();
  await expect(pixels).toHaveText(/^2,\d{3}$/);
  await page.getByTitle("ปิดผลวิเคราะห์").click();
  await expect(page.getByRole("heading", { name: "วิเคราะห์รอบจุด" })).toHaveCount(
    0,
  );
});

test("local raster controls and cluster panel distinguish grid estimates from registration totals", async ({
  page,
}) => {
  await openLocal(page);
  const cover = page.getByRole("checkbox", { name: "สิ่งปกคลุมดิน" });
  const pop = page.getByRole("checkbox", { name: "ประชากรกริด" });
  await expect(cover).toBeChecked();
  await cover.uncheck();
  await expect(
    page.getByRole("checkbox", { name: "สีตามอันดับพื้นที่" }),
  ).toBeDisabled();
  await pop.check();
  await expect(page.locator("img.pixelGrid").first()).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("slider", { name: /ความทึบ/ }).press("End");
  await expect(page.getByRole("slider", { name: /ความทึบ/ })).toHaveValue("1");
  await page.getByRole("button", { name: "AI วิเคราะห์" }).click();
  await expect(
    page.getByRole("heading", { name: "จังหวัดลักษณะใกล้กัน" }),
  ).toBeVisible();
  await expect(page.getByText(/จัดกลุ่มด้วย K-means/)).toBeVisible();
  await expect(
    page.locator(".field").filter({ hasText: "WorldPop" }),
  ).toContainText("985,353 คน");
  await expect(
    page.locator(".field").filter({ hasText: "ทะเบียน" }),
  ).toContainText("432,464 คน");
  await expect(
    page.locator(".field").filter({ hasText: "สัดส่วนคนจน" }),
  ).toContainText("ไม่มีการเผยแพร่");
});

test("catalogue searches by province and format, downloads a local dataset and links to source imagery", async ({
  page,
}) => {
  await openLocal(page);
  await page.getByRole("button", { name: "ดาวน์โหลดและที่มา" }).click();
  const catalog = page.getByRole("region", { name: "คลังดาวน์โหลด" });
  const search = catalog.getByRole("textbox", { name: "ค้นหาชุดข้อมูล" });
  await search.fill("Phuket GeoJSON");
  await expect(catalog.getByRole("status")).toContainText("พบ 2 ไฟล์");
  const subdistricts = catalog.getByRole("link", { name: /ภูเก็ต.*ขอบเขตตำบล/ });
  await expect(subdistricts).toHaveAttribute("href", "/data/areas/83.json");
  const file = page.waitForEvent("download");
  await subdistricts.click();
  const download = await file;
  expect(download.suggestedFilename()).toBe("geopulse-areas-83.json");
  const json = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(json.type).toBe("FeatureCollection");
  expect(json.features).toHaveLength(17);
  await search.fill("WorldPop 2025 GeoTIFF");
  const original = catalog.getByRole("link", { name: /WorldPop.*\(2025\)/ });
  await expect(original).toHaveAttribute(
    "href",
    /^https:\/\/data\.worldpop\.org\/.*\.tif$/,
  );
  await expect(original).toHaveAttribute("target", "_blank");
  await search.fill("GHSL CSV");
  await expect(catalog.getByRole("status")).toContainText("พบ 3 ไฟล์");
  const rows = page.waitForEvent("download");
  await catalog.getByRole("link", { name: /รัศมี 500 ม\./ }).click();
  const csv = await readFile(await (await rows).path(), "utf8");
  expect(csv.trimEnd().split("\n")).toHaveLength(10523);
  expect(csv).toContain(
    "8899210200795,83,8301,830101,7.89671,98.38388,500,9225,48.93",
  );
  await search.fill("impossible-search-9999999");
  await expect(catalog.getByRole("status")).toContainText("ไม่พบข้อมูล");
  await catalog.getByRole("button", { name: "ล้างคำค้น" }).click();
  await expect(search).toHaveValue("");
});

test("poverty uses the published national estimate and leaves suppressed observations blank", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Signals" }).click();
  await page.getByRole("button", { name: "สัดส่วนคนจน", exact: true }).click();
  await page.getByTitle("2568", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("3.27");
  await expect(page.locator(".summary")).toContainText("74 จาก 77");
  await page.getByRole("button", { name: "ดูทั้งหมด" }).click();
  const dialog = page.getByRole("dialog", { name: "อันดับจังหวัด" });
  await expect(dialog.locator(".rank")).toHaveCount(74);
  await expect(dialog.locator(".rank").first()).toContainText("แม่ฮ่องสอน");
  await page.keyboard.press("Escape");
  const search = page.getByRole("textbox", { name: "ค้นหาจังหวัด" });
  await search.fill("นนทบุรี");
  await search.press("Enter");
  await expect(page.locator(".big")).toHaveText("ไม่มีข้อมูล");
  const file = page.waitForEvent("download");
  await page.getByTitle("ส่งออก CSV ทั้ง 77 จังหวัด").click();
  const csv = await readFile(await (await file).path(), "utf8");
  const [header, ...lines] = csv.split("\r\n");
  expect(header).toContain("poverty_headcount_pct");
  expect(lines).toHaveLength(77);
  expect(
    lines
      .filter((line) => line.endsWith(","))
      .map((line) => line.split(",")[0])
      .sort(),
  ).toEqual(["12", "40", "83"]);
  await page.getByTitle("2562", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("0.22");
});

test("built-up surface timeline includes early snapshots, five-year playback and export", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Signals" }).click();
  await page.getByRole("button", { name: "พื้นที่สิ่งปลูกสร้าง", exact: true }).click();
  await expect(page.locator(".big")).toContainText("6,709.23");
  await page.getByTitle("2543", { exact: true }).click();
  await expect(page.locator(".big")).toContainText("4,586.25");
  const file = page.waitForEvent("download");
  await page.getByTitle("ส่งออก CSV ทั้ง 77 จังหวัด").click();
  const download = await file;
  expect(download.suggestedFilename()).toBe("geopulse-built-2000.csv");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain("built_surface_km2");
  expect(csv.split("\r\n")).toHaveLength(78);
  expect(csv).not.toMatch(/NaN|undefined/);
  await page.getByTitle("เล่นตามปี").click();
  await expect(page.locator(".date")).toContainText("2548");
  await page.getByTitle("หยุด").click();
});

test("stacked GHSL years reproduce native cell values and radius totals around Vachira Phuket Hospital", async ({
  page,
}) => {
  await openLocal(page);
  await page.getByRole("button", { name: "สถานบริการ", exact: true }).click();
  await page.getByRole("textbox", { name: "ค้นหาในพื้นที่" }).fill("วชิระภูเก็ต");
  await page.getByRole("button", { name: /โรงพยาบาลวชิระภูเก็ต/ }).click();
  // Select out of order. The table compares earliest with latest regardless of overlay order.
  for (const year of [2563, 2543, 2548, 2553, 2558]) {
    const layer = page.getByRole("button", {
      name: "สิ่งปลูกสร้าง " + year,
      exact: true,
    });
    await layer.click();
    await expect(layer).toHaveAttribute("aria-pressed", "true");
  }
  const table = page.getByRole("region", { name: "พื้นที่สิ่งปลูกสร้าง" });
  // Independent Rasterio reads from the five original regional TIFFs, 7.89671 N, 98.38388 E.
  await expect(table.getByRole("cell")).toHaveText(
    [
      "3,186 ตร.ม.",
      "137,876 ตร.ม.",
      "3,189 ตร.ม.",
      "144,948 ตร.ม.",
      "3,192 ตร.ม.",
      "152,083 ตร.ม.",
      "3,195 ตร.ม.",
      "157,790 ตร.ม.",
      "3,195 ตร.ม.",
      "157,861 ตร.ม.",
    ],
    { timeout: 15000 },
  );
  await expect(table).toContainText("+19,985 ตร.ม.");
  await page.getByRole("button", { name: "250 ม.", exact: true }).click();
  await expect(table).toContainText("+6,911 ตร.ม.");
  await expect(
    page.getByRole("link", { name: /CSV รอบจุดบริการ/ }),
  ).toHaveAttribute("href", "/data/overlays/250.csv");
  await page.getByRole("button", { name: "1000 ม.", exact: true }).click();
  await expect(table).toContainText("+62,967 ตร.ม.");
  await page.getByText("ความทึบแยกชั้น", { exact: true }).click();
  const slider = page.getByRole("slider", {
    name: "ปรับ สิ่งปลูกสร้าง 2543",
    exact: true,
  });
  await slider.press("Home");
  await expect(slider).toHaveValue("0.05");
  await expect(
    page.locator(".leaflet-raster2-pane img.pixelGrid").first(),
  ).toHaveCSS("opacity", "0.05");
});
