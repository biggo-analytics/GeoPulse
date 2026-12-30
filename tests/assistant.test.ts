import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer } from "../src/assistant.ts";
import type { Row, Province } from "../src/model.ts";

function load<T>(file: string): T {
  return JSON.parse(
    readFileSync(
      new URL(`../public/data/${file}.json`, import.meta.url),
      "utf-8",
    ),
  );
}
const pop = load<Record<string, Row["pop"]>>("population");
const houses = load<Record<string, Row["houses"]>>("houses");
const health = load<Record<string, number>>("health");
const gpp = load<Record<string, Row["gpp"]>>("gpp");
const light = load<Record<string, number>>("brightness");
const rows: Row[] = load<{ features: Province[] }>("thailand").features.map(
  ({ properties: p }) => ({
    ...p,
    pop: pop[p.code],
    houses: houses[p.code],
    health: health[p.code],
    gpp: gpp[p.code],
    light: light[p.code],
  }),
);
const ask = (q: string, code?: string) => answer(q, rows, 2025, code);

test("answers the suggested prompts with dates, units and sources", () => {
  assert.match(
    ask("จังหวัดไหนมีประชากรมากที่สุด", "50"),
    /ปี 2568.*\n1. กรุงเทพมหานคร 5,422,568 คน\nที่มา · กรมการปกครอง/,
  );
  assert.match(
    ask("เปรียบเทียบประชากรเชียงใหม่กับภูเก็ต"),
    /เชียงใหม่ 1,798,588 คน\nภูเก็ต 432,464 คน\nต่างกัน 1,366,124 คน/,
  );
  assert.match(ask("GPP ชลบุรี ปี 2567"), /ชลบุรี 1,234,302.75 ล้านบาท\n.*เบื้องต้น/);
  assert.match(
    ask("จังหวัดไหนมีโรงพยาบาลมากที่สุด"),
    /ปี 2565.*\n1. กรุงเทพมหานคร 51 แห่ง\nที่มา · สรพ./,
  );
});
test("recognizes all provinces in Thai and English, aliases and alternate years", () => {
  for (const row of rows) {
    for (const name of [row.name, row.en]) {
      const result = ask(`ประชากร${name} พ.ศ. ๒๕๖๘`);
      assert.ok(result.includes(row.name), result);
    }
  }
  assert.match(ask("ประชากรโคราช 2024"), /นครราชสีมา 2,620,172 คน/);
  assert.match(ask("บ้านกี่หลังใน กทม."), /3,356,358 หลัง/);
  assert.match(ask("จำนวนประชากอนในเชียงใหม่"), /เชียงใหม่ 1,798,588 คน/);
});
test("uses the selected context unless province names or a national comparison override it", () => {
  assert.match(ask("ประชากรหญิง", "50"), /เชียงใหม่ 934,735 คน/);
  assert.match(ask("จำนวนบ้านทั่วประเทศ", "50"), /ทั่วประเทศ 29,540,110 หลัง/);
  assert.match(ask("ประชากรพ.ศ. 2568"), /ทั่วประเทศ 65,809,011 คน/);
  assert.match(ask("ความหนาแน่นกรุงเทพ"), /กรุงเทพมหานคร 3,461.41 คน\/ตร.กม./);
  assert.match(ask("ประชากรต่อโรงพยาบาล กทม."), /107,743.76 คน\/รพ./);
});
test("ranks numeric measures and calculates differences from the older year", () => {
  assert.match(
    ask("3 จังหวัดที่ประชากรน้อยที่สุด"),
    /1. สมุทรสงคราม.*\n2. ระนอง.*\n3. สิงห์บุรี/,
  );
  assert.match(
    ask("เชียงใหม่ ปี 2568 เทียบ 2567 ประชากร"),
    /1,799,019 → 1,798,588 คน \(ลดลง 431 คน\)/,
  );
  assert.match(ask("จังหวัดไหนมีอัตราการเติบโตประชากรมากที่สุด"), /1. ระยอง.*%/);
  assert.match(ask("จังหวัดไหนมีประชากรเพิ่มมากที่สุด"), /1. ชลบุรี/);
});
test("avoids silently substituting other years, unsupported scopes or topics", () => {
  assert.match(ask("GPP 2568"), /2554–2567/);
  assert.match(ask("โรงพยาบาลปี 2568"), /เฉพาะปี 2565/);
  assert.match(ask("ประชากรอำเภอเมืองเชียงใหม่"), /ระดับจังหวัด/);
  assert.match(ask("ประชากรจังหวัดสมมติ"), /ไม่พบชื่อจังหวัด/);
  assert.match(ask("ราคาอาหาร"), /ถามได้จากข้อมูล/);
  assert.match(ask("ประชากรแบ่งตามอายุ"), /ยังตอบเรื่องนี้ไม่ได้/);
});
test("shows sex breakdowns, respects fixed-date measures and explains missing selections", () => {
  assert.match(ask("ประชากรชายหญิงของกรุงเทพ"), /ชาย 2,526,272 หญิง 2,896,296/);
  assert.match(ask("แสงไฟกลางคืนของ กทม."), /ปี 2559\nกรุงเทพมหานคร 97.58 %/);
  assert.match(ask("ประชากรจังหวัดนี้"), /เลือกจังหวัด/);
  assert.match(ask("ประชากรจังหวัดสมมติ", "50"), /ไม่พบชื่อจังหวัด/);
  assert.match(ask("ประชากรจังหวัดนี้", "50"), /เชียงใหม่ 1,798,588 คน/);
});
