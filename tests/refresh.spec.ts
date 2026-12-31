import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { editions } from "../src/model.ts";

test("shows the deployed catalogue, date and village downloads", async ({
  page,
}) => {
  await page.goto("/#view=local&province=83");
  await page.getByRole("button", { name: "ดาวน์โหลดและที่มา" }).click();
  const catalog = page.getByRole("region", { name: "คลังดาวน์โหลด" });
  const status = catalog.locator(".freshness");
  await status.locator("summary").click();
  await expect(status).toContainText(editions.modis);
  await expect(status.locator("em")).toHaveCount(18);
  await catalog.getByRole("textbox", { name: "ค้นหาชุดข้อมูล" }).fill("ภูเก็ต หมู่บ้าน");
  await expect(
    catalog.getByRole("link", { name: /ภูเก็ต.*หมู่บ้าน/ }),
  ).toHaveAttribute("href", "/data/villages/83.json");
});

test("the nationwide Excel download matches the verified village workbook", async ({
  page,
}) => {
  await page.goto("/#view=local&province=83");
  await page.getByRole("button", { name: "ดาวน์โหลดและที่มา" }).click();
  const catalog = page.getByRole("region", { name: "คลังดาวน์โหลด" });
  await catalog
    .getByRole("textbox", { name: "ค้นหาชุดข้อมูล" })
    .fill("หมู่บ้าน Excel");
  const incoming = page.waitForEvent("download");
  await catalog.getByRole("link", { name: /หมู่บ้านและชุมชนทั่วประเทศ/ }).click();
  const download = await incoming;
  expect(download.suggestedFilename()).toBe("geopulse-villages.xlsx");
  const bytes = await readFile(await download.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.equals(await readFile("public/data/villages.xlsx"))).toBe(true);
});

test("WorldPop projection is a separate raster with the displayed year", async ({
  page,
}) => {
  await page.goto("/#view=local&province=83");
  const projection = page.getByRole("checkbox", {
    name: "คาดการณ์ " + (editions.projection + 543),
  });
  await page.getByRole("checkbox", { name: "สิ่งปกคลุมดิน" }).uncheck();
  const response = page.waitForResponse(
    (r) =>
      r.url().includes("/data/grids/projection/") && r.url().endsWith(".bin"),
  );
  await projection.check();
  expect((await response).ok()).toBe(true);
  await expect(page.locator("img.pixelGrid").first()).toBeVisible({
    timeout: 15000,
  });
  await expect(
    page.getByRole("checkbox", { name: "ประชากรกริด" }),
  ).not.toBeChecked();
});
