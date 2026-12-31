import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer } from "../src/assistant.ts";
import { editions, type Row, type Province } from "../src/model.ts";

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
const built = load<Record<string, Row["built"]>>("built");
const poverty = load<Record<string, Row["poverty"]>>("poverty");
const extra = {
  cover: load<Record<string, { tree: number; built: number }>>("grids/cover"),
  nationalPoverty: poverty.TH,
};
const rows: Row[] = load<{ features: Province[] }>("thailand").features.map(
  ({ properties: p }) => ({
    ...p,
    pop: pop[p.code],
    houses: houses[p.code],
    health: health[p.code],
    gpp: gpp[p.code],
    light: light[p.code],
    built: built[p.code],
    poverty: poverty[p.code],
  }),
);
const ask = (q: string, code?: string) => answer(q, rows, 2025, code, extra);

test("answers the suggested prompts with dates, units and sources", () => {
  assert.match(
    ask("จังหวัดไหนมีประชากรมากที่สุด", "50"),
    /ปี 2568.*\n1. กรุงเทพมหานคร 5,422,568 คน\nที่มา · กรมการปกครอง/,
  );
  assert.match(
    ask("เปรียบเทียบประชากรเชียงใหม่กับภูเก็ต"),
    /เชียงใหม่ 1,798,588 คน\nภูเก็ต 432,464 คน\nต่างกัน 1,366,124 คน/,
  );
  assert.match(ask("GPP ชลบุรี ปี 2567"), /ชลบุรี 1,234,302.75 ล้านบาท/);
  assert.match(ask("GPP ชลบุรี ปี " + (editions.gpp + 543)), /เบื้องต้น/);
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
  assert.match(
    ask("GPP " + (editions.gpp + 544)),
    new RegExp("2554–" + (editions.gpp + 543)),
  );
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

test("uses published poverty estimates and percentage points without imputing suppressed cells", () => {
  assert.match(ask("สัดส่วนคนจนทั่วประเทศ ปี 2568", "10"), /ทั่วประเทศ 3.27 %/);
  assert.match(ask("เปรียบเทียบสัดส่วนคนจนปี 2567 กับ 2568"), /ลดลง 1.59 จุดเปอร์เซ็นต์/);
  assert.match(ask("ความยากจนของภูเก็ต 2568"), /ภูเก็ต ไม่มีการเผยแพร่ปี 2568/);
  assert.match(ask("สัดส่วนคนจนปี 2562 นนทบุรี"), /นนทบุรี 0.22 %/);
  const comparison = ask("สัดส่วนคนจน นนทบุรี เทียบ กรุงเทพฯ");
  assert.match(comparison, /นนทบุรี ไม่มีการเผยแพร่ปี 2568\nกรุงเทพมหานคร 0.34 %/);
  assert.doesNotMatch(comparison, /ต่างกัน|NaN/);
  assert.match(ask("สัดส่วนคนจนภูเก็ต 2567–2568"), /ไม่มีการเผยแพร่ปี 2568/);
  assert.match(
    ask("จังหวัดไหนมีสัดส่วนคนจนมากที่สุด"),
    /1. แม่ฮ่องสอน 25.37 %\nมีข้อมูลครบ 74 จาก 77 จังหวัด/,
  );
  assert.match(ask("อันดับคนจนขอนแก่นปี 2568"), /ขอนแก่น ไม่มีการเผยแพร่ปี 2568/);
  assert.match(ask("จำนวนคนจนเชียงใหม่"), /ไม่สามารถนำไปคูณ/);
  assert.match(ask("สัดส่วนคนจน นนทบุรี ปี ๖๒"), /ปี 2562\nนนทบุรี 0.22 %/);
  assert.match(ask("สัดส่วนคนจน นนทบุรี ปี 256"), /4 หลัก/);
  assert.match(answer("สัดส่วนคนจนทั่วประเทศ", rows, 2025), /ไม่มีข้อมูล/);
});

test("uses the five GHSL snapshots and does not fill missing years", () => {
  assert.match(ask("พื้นที่สิ่งปลูกสร้างทั่วประเทศ"), /ปี 2563\nทั่วประเทศ 6,709.23 ตร.กม./);
  assert.match(
    ask("ชลบุรี พื้นที่สิ่งปลูกสร้างเพิ่มขึ้นเท่าไรจากปี 2543 ถึงปี 2563"),
    /เพิ่มขึ้น 119.12 ตร.กม./,
  );
  assert.match(ask("พื้นที่สิ่งปลูกสร้างเพิ่มขึ้นเท่าไรในปี 2563"), /2558–2563/);
  assert.match(ask("พื้นที่สิ่งปลูกสร้าง 2561"), /2543, 2548, 2553, 2558, 2563/);
  assert.match(
    ask("จังหวัดไหนมีพื้นที่สิ่งปลูกสร้างมากที่สุด"),
    /กรุงเทพมหานคร 333.23 ตร.กม./,
  );
});

test("distinguishes WorldCover proportions from built-up area and rejects unavailable years", () => {
  assert.match(
    ask("สัดส่วนพื้นที่สิ่งปลูกสร้าง กทม."),
    /ปี 2564\nกรุงเทพมหานคร 48.73 %\nที่มา · ESA WorldCover/,
  );
  assert.match(ask("จังหวัดไหนมีไม้ยืนต้นมากที่สุด"), /ยะลา 91.76 %/);
  assert.match(
    ask("พื้นที่ป่าไม้ทั่วประเทศ"),
    /ทั่วประเทศ 55.33 %\nที่มา · ESA WorldCover.*ถ่วงน้ำหนัก/,
  );
  assert.match(ask("ไม้ยืนต้น ภูเก็ต 2564"), /ภูเก็ต 65.38 %/);
  assert.match(ask("พื้นที่ป่าไม้ปี 2568"), /เฉพาะปี 2564/);
  assert.match(ask("ต้นไม้เชียงใหม่ปี 2559 กับ 2564"), /เทียบต่างปีไม่ได้/);
  assert.match(answer("ต้นไม้เชียงใหม่", rows, 2025), /ยังไม่มีข้อมูล ESA/);
});
