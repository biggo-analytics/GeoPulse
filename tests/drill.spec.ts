import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { VillageReport } from "../src/Villages.tsx";

async function openLocal(page: Page, code = "83") {
  await page.goto("/#view=local&province=" + code);
  await expect(page.getByRole("combobox", { name: "จังหวัดพื้นที่" })).toHaveValue(
    code,
  );
  return page.locator(".localSide");
}
async function asset(name: string) {
  return JSON.parse(await readFile("public/data/" + name + ".json", "utf8"));
}
async function villages(tambon: string) {
  const source: VillageReport = await asset("villages/" + tambon.slice(0, 2));
  const rows = source.rows.filter(([id]) => id.startsWith(tambon));
  const pins = rows.filter((row) => row[5] != null && row[6] != null);
  const sample = pins.find(
    ([, name, m, f, h]) => name && m != null && f != null && h != null,
  )!;
  const [id, name, male, female, homes] = sample;
  const total = male! + female!;
  return { rows, pins, id, name, male, female, homes, total, sample };
}
function format(value: number | null) {
  return value?.toLocaleString("en-US") ?? "—";
}

test("district scope follows the map down to a community and back to all tambons", async ({
  page,
}) => {
  const { rows, pins, id, name, male, female, homes, total, sample } =
    await villages("830101");
  const side = await openLocal(page);
  await expect(side.locator(".localRow")).toHaveCount(3);
  // The district polygons use Leaflet's canvas. Check the displayed feature
  // before clicking a point inside Mueang Phuket in the default desktop view.
  await page.mouse.move(710, 478);
  await expect(page.locator(".leaflet-tooltip")).toContainText("เมืองภูเก็ต");
  await page.mouse.click(710, 478);
  await side.getByRole("button", { name: "สำรวจระดับตำบล" }).click();
  await expect(side.getByRole("heading", { name: "เมืองภูเก็ต" })).toBeVisible();
  await expect(side.locator(".localRow")).toHaveCount(8);
  await expect(side.getByText("ป่าตอง")).toHaveCount(0);

  await side.getByRole("button", { name: /ตลาดใหญ่/ }).click();
  await side.getByRole("button", { name: /สำรวจระดับหมู่บ้าน/ }).click();
  await expect(side.locator(".localRow")).toHaveCount(rows.length);
  await expect(page.locator(".villagePin")).toHaveCount(pins.length);
  await page.getByTitle(name + " · " + id).click();
  await expect(side.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(side.locator(".big")).toHaveText(format(total) + " คน");
  await expect(side.locator(".localStats b")).toHaveText(
    [male, female, homes].map(format),
  );
  await expect(
    side.getByRole("link", { name: /กรมการปกครอง GIS-01/ }),
  ).toHaveAttribute("href", "https://data.go.th/dataset/gis-01");
  const started = page.waitForEvent("download");
  await page.getByTitle("ดาวน์โหลดข้อมูลพื้นที่").click();
  const csv = await started;
  expect(csv.suggestedFilename()).toBe("geopulse-830101-villages.csv");
  const text = await readFile(await csv.path(), "utf8");
  expect(text.split("\r\n")).toHaveLength(rows.length + 1);
  expect(text).toContain(
    [id, name, "830101", male, female, total, homes, ...sample.slice(5)]
      .map((v) => '"' + v + '"')
      .join(","),
  );

  await side.getByRole("button", { name: "วิเคราะห์รอบจุดนี้" }).click();
  const projected = side
    .locator(".inspect .field")
    .filter({ hasText: "คาดการณ์ในรัศมี" });
  await page.getByRole("checkbox", { name: /คาดการณ์/ }).check();
  await expect(projected).toContainText(/[\d,]+\.\d คน/);
  await page.getByTitle("ปิดผลวิเคราะห์").click();
  const trail = side.getByRole("navigation", { name: "ลำดับพื้นที่" });
  await trail.getByRole("button", { name: "ตลาดใหญ่" }).click();
  await expect(side.getByRole("heading", { name: "ตลาดใหญ่" })).toBeVisible();
  await trail.getByRole("button", { name: "เมืองภูเก็ต" }).click();
  await expect(page.locator(".villagePin")).toHaveCount(0);
  await expect(side.locator(".localRow")).toHaveCount(8);
  await side.getByRole("button", { name: "ดูตำบลทั้งจังหวัด" }).click();
  await expect(side.locator(".localRow")).toHaveCount(17);
  await expect(side.getByText("ป่าตอง")).toBeVisible();
});

test("a village without coordinates stays off the map and an empty source remains usable", async ({
  page,
}) => {
  const source: VillageReport = await asset("villages/81");
  const rows = source.rows.filter(([id]) => id.startsWith("810206"));
  const missing = rows.find(([id]) => id === "81020607") ?? rows[0];
  missing[5] = missing[6] = null;
  missing[2] = missing[3] = null;
  await page.route("**/data/villages/81.json", (route) =>
    route.fulfill({ json: source }),
  );
  await page.route(
    "**/data/villages/81.json",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  const side = await openLocal(page, "81");
  await page.getByRole("button", { name: "ตำบล", exact: true }).click();
  await side.getByRole("textbox", { name: "ค้นหาในพื้นที่" }).fill("810206");
  await side.getByRole("button", { name: /โคกหาร/ }).click();
  await side.getByRole("button", { name: /โหลดรายชื่อหมู่บ้านไม่ได้/ }).click();
  await side.getByRole("button", { name: /สำรวจระดับหมู่บ้าน/ }).click();
  await expect(page.locator(".villagePin")).toHaveCount(
    rows.filter((row) => row[5] != null).length,
  );
  await expect(side.locator(".localRow")).toHaveCount(rows.length);
  await side.locator(".localRow").filter({ hasText: missing[0] }).click();
  await expect(side.locator(".big")).toHaveText("— คน");
  await expect(side.getByText(/ไม่มีพิกัดที่ตรวจสอบได้/)).toBeVisible();
  await expect(page.locator(".villagePin.selected")).toHaveCount(0);
  await expect(side.getByRole("button", { name: "วิเคราะห์รอบจุดนี้" })).toHaveCount(
    0,
  );

  await page.getByRole("combobox", { name: "จังหวัดพื้นที่" }).selectOption("10");
  await page.getByRole("button", { name: "แขวง", exact: true }).click();
  await side.getByRole("button", { name: /พระบรมมหาราชวัง/ }).click();
  await expect(side.getByRole("status")).toContainText("ไม่มีรายชื่อหมู่บ้านหรือชุมชน");
  await expect(
    page.getByRole("button", { name: "หมู่บ้าน", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".villagePin")).toHaveCount(0);
  await expect(
    side.getByRole("heading", { name: "พระบรมมหาราชวัง" }),
  ).toBeVisible();
});

test("a later NHA register uses one year throughout and falls back if a code is missing", async ({
  page,
}) => {
  const source = await asset("local-population");
  const base = source.year,
    next = base + 1,
    missing = next + 1;
  await page.route("**/data/refresh.json", (route) =>
    route.fulfill({
      json: {
        local: [next, missing].map((year) => "local-population-nha-" + year),
      },
    }),
  );
  for (const key of ["population", "houses"]) {
    const values = await asset(key);
    values["83"][next] = values["83"][missing] = values["83"][base];
    await page.route("**/data/" + key + ".json", (route) =>
      route.fulfill({ json: values }),
    );
  }
  const incomplete = structuredClone(source);
  delete incomplete.tambons["830101"];
  for (const [year, values] of [
    [next, source],
    [missing, incomplete],
  ]) {
    await page.route(
      "**/data/local-population-nha-" + year + ".json",
      (route) => route.fulfill({ json: { ...values, year } }),
    );
  }
  const side = await openLocal(page);
  await expect(side.getByRole("status")).toContainText("แสดงปี " + (base + 543));
  await side
    .getByRole("combobox", { name: "ปีทะเบียนราษฎร" })
    .selectOption(String(next));
  await expect(
    side.getByText(new RegExp("ทะเบียนราษฎร พ.ศ. " + (next + 543))),
  ).toBeVisible();
  await side.getByRole("button", { name: /เมืองภูเก็ต/ }).click();
  await side.getByRole("button", { name: "สำรวจระดับตำบล" }).click();
  await expect(
    side.getByText(new RegExp("ทะเบียนราษฎร พ.ศ. " + (next + 543))),
  ).toBeVisible();
  await expect(side.locator(".localRow")).toHaveCount(8);
});

test.describe("mobile drilldown", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test("a tap path keeps district, tambon, and selected village in sync with the drawer", async ({
    page,
  }) => {
    const { rows, id, name, total } = await villages("830103");
    const side = await openLocal(page);
    await side.getByRole("button", { name: "ข้อมูลและผลวิเคราะห์" }).tap();
    await side.getByRole("button", { name: /เมืองภูเก็ต/ }).tap();
    await page.getByRole("button", { name: "ตำบล", exact: true }).tap();
    await expect(side.locator(".localRow")).toHaveCount(8);
    await side.getByRole("button", { name: /เกาะแก้ว/ }).tap();
    await page.getByRole("button", { name: "หมู่บ้าน", exact: true }).tap();
    await expect(side.locator(".localRow")).toHaveCount(rows.length);
    await side.getByRole("textbox", { name: "ค้นหาในพื้นที่" }).fill(id);
    await side.locator(".localRow").filter({ hasText: id }).tap();
    await expect(
      side.getByRole("heading", { name, exact: true }),
    ).toBeInViewport();
    await expect(side.locator(".big")).toHaveText(format(total) + " คน");
    await expect(page.locator(".villagePin.selected")).toBeInViewport();
    await side.getByRole("button", { name: "กลับไปแผนที่" }).tap();
    await expect(page.locator(".villagePin.selected")).toBeInViewport();
    await side.getByRole("button", { name: /ข้อมูลและผลวิเคราะห์/ }).tap();
    await page.getByTitle("ย้อนกลับหนึ่งระดับ").tap();
    await expect(
      side.getByRole("heading", { name: "เกาะแก้ว" }),
    ).toBeInViewport();
    await expect(page.locator(".villagePin.selected")).toHaveCount(0);
    expect(await side.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  });
});

test("a copied link reopens the same village, even after a phone rotation", async ({
  page,
  context,
}) => {
  const { id, name } = await villages("830101");
  const route =
    "/#view=local&province=83&level=villages&district=8301&zone=830101&village=" +
    id;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(route);
  const side = page.locator(".localSide");
  await expect(side.getByRole("heading", { name, exact: true })).toBeVisible();
  await side.getByTitle("คัดลอกลิงก์พื้นที่").click();
  await expect(side.getByText("คัดลอกแล้ว")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).hash).toContain("village=" + id);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("about:blank");
  await page.goto(link);
  for (const [width, height] of [
    [320, 568],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(
      side.getByRole("heading", { name, exact: true }),
    ).toBeInViewport();
    await expect(page.locator(".villagePin.selected")).toBeInViewport();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const map = document
            .querySelector(".localMap")!
            .getBoundingClientRect();
          const tools = document
            .querySelector(".localTools")!
            .getBoundingClientRect();
          const label = document
            .querySelector(".leaflet-tooltip")
            ?.getBoundingClientRect();
          return (
            map.height >= 134 &&
            tools.top >= map.top &&
            !!label &&
            label.top >= map.top
          );
        }),
      )
      .toBe(true);
  }
  await side.getByTitle("ย้อนกลับหนึ่งระดับ").click();
  await expect(page).not.toHaveURL(/village=/);
  await page.reload();
  await expect(side.getByRole("heading", { name: "ตลาดใหญ่" })).toBeVisible();
  await expect(page.locator(".villagePin.selected")).toHaveCount(0);
});

test("unknown subdistrict links fall back to a usable province", async ({
  page,
}) => {
  await page.goto(
    "/#view=local&province=83&level=villages&zone=839999&village=83999901",
  );
  await expect(page.locator(".localSide .localRow")).toHaveCount(3);
  await expect(page).not.toHaveURL(/839999/);
  await expect(page.locator(".villagePin")).toHaveCount(0);
});

test("a tambon link works when the browser blocks clipboard access", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.goto(
    "/#view=local&province=83&level=areas&district=8301&zone=830101",
  );
  const side = page.locator(".localSide");
  await expect(side.getByRole("heading", { name: "ตลาดใหญ่" })).toBeVisible();
  await side.getByTitle("คัดลอกลิงก์พื้นที่").click();
  const input = side.getByRole("textbox", { name: "ลิงก์พื้นที่" });
  await expect(input).toHaveValue(/level=areas&district=8301&zone=830101$/);
  await expect(input).toBeFocused();
  await page.getByRole("combobox", { name: "จังหวัดพื้นที่" }).selectOption("10");
  await expect(page).toHaveURL(/province=10/);
  await expect(page).not.toHaveURL(/zone=830101/);
  await expect(input).toHaveCount(0);
});
