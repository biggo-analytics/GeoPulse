# ขอบเขตจังหวัด 77 จังหวัด

ไฟล์ [thailand.json](../public/data/thailand.json) ดัดแปลงจาก [OpenGISData-Thailand โดย chingchai](https://github.com/chingchai/OpenGISData-Thailand/tree/fafcea179cda88b689f5697c3866a449e79cd298) ซึ่งอ้างอิงข้อมูลขอบเขตการปกครองจากกรมการปกครอง กระทรวงมหาดไทย เผยแพร่ข้อมูลชุดที่ดัดแปลงนี้ภายใต้ [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) เช่นเดียวกับต้นทาง โปรดระบุที่มา สัญญาอนุญาต และการปรับเปลี่ยนเมื่อนำไปเผยแพร่ต่อ

ไฟล์เป็น GeoJSON FeatureCollection ตาม RFC 7946 ใช้ Polygon และ MultiPolygon ระบบ WGS84 เรียงพิกัดเป็นลองจิจูด ละติจูด ตัวอย่างกรุงเทพมหานครมีรหัส `10` และบึงกาฬมีรหัส `38`

| ฟิลด์ | ต้นทาง | ความหมาย |
| --- | --- | --- |
| `code` | `pro_code` | รหัสจังหวัดแบบข้อความสองหลักสำหรับเชื่อมตาราง |
| `name` | `pro_th` | ชื่อจังหวัดภาษาไทย |
| `en` | `pro_en` | ชื่อจังหวัดภาษาอังกฤษตามต้นทาง |
| `area` | `area_sqkm` | พื้นที่โดยประมาณจากชุดข้อมูลเดิม หน่วย ตร.กม. ปัดสามตำแหน่ง |

ปรับเส้นขอบที่เหลื่อมกัน ลดจำนวนจุดโดยใช้แนวเขตร่วม ปัดพิกัดเป็นทศนิยมสี่ตำแหน่ง และตัดฟิลด์ที่ไม่ได้ใช้ออก รวมทั้งรหัสไปรษณีย์ เหมาะกับการแสดงภาพระดับประเทศ พื้นที่ตามชุดข้อมูลนี้อาจต่างจากสถิติทางราชการ การรังวัดหรือการยืนยันเขตทางกฎหมายควรใช้เอกสารจากหน่วยงานที่เกี่ยวข้อง

## สร้างซ้ำ

สั่งจากไดเรกทอรีว่างด้วย Node.js 24 และ npm จากนั้นเปรียบเทียบไฟล์ที่ได้กับไฟล์ใน `public/data/`

```sh
set -eu
rev=fafcea179cda88b689f5697c3866a449e79cd298
curl -fsSL "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/$rev/provinces.geojson" -o province.geojson
echo '310c3adf5c3f5ce574e0ecbc4fadc5761f520d02050fcc3a6373fd9f22d011c0  province.geojson' | sha256sum -c -
npx --yes mapshaper@0.8.40 province.geojson \
  -clean gap-fill-area=0.01km2 -simplify 84% keep-shapes \
  -each 'code=pro_code,name=pro_th,en=pro_en,area=+area_sqkm.toFixed(3)' \
  -filter-fields code,name,en,area -sort code \
  -o precision=0.0001 format=geojson rfc7946 thailand.json
echo 'ff0bdf38e59a18ab54ed52f4a27d6d736d05b78a62bf2cbe1c367235cd109a35  thailand.json' | sha256sum -c -
```

ตรวจสอบไฟล์ที่ได้ด้วย Shapely 2.2.0 และ GEOS 3.14.1 แล้ว พบ 77 รหัสตรงตามชุดจังหวัด ชื่อไทยและอังกฤษไม่ซ้ำกัน ทุกพื้นที่มีรูปทรงถูกต้อง และการตรวจ `coverage_is_valid(geometries, gap_width=0.0001)` ผ่าน
