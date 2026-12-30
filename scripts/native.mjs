// Copy original DEFLATE blocks from checksum-verified WorldCover COGs. Keep
// multi-gigabyte originals outside Git and serve only blocks intersecting Thailand.
import { mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const root = "dist/data/grids";
const read = async (name) =>
  JSON.parse(await readFile(join(root, name + ".json"), "utf8"));
const jobs = await read("esa");
const local = process.argv[2];
const folder = local || (await mkdtemp(join(tmpdir(), "geopulse-")));
const dest = join(root, "native");
await mkdir(dest, { recursive: true });
let count = 0;
async function copy() {
  while (jobs.length) {
    const { key, url, sha256 } = jobs.shift();
    if (
      !url.startsWith(
        "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/",
      )
    )
      throw Error("Invalid source");
    const path = join(folder, basename(url));
    if (!local)
      await promisify(execFile)("curl", [
        "--fail",
        "--silent",
        "--show-error",
        "--retry",
        "3",
        "--max-time",
        "300",
        "-o",
        path,
        url,
      ]);
    const bytes = await readFile(path);
    if (createHash("sha256").update(bytes).digest("hex") !== sha256)
      throw Error("WorldCover checksum mismatch: " + key);
    for (const [id, , , , , offset, length] of await read(key)) {
      if (!/^N\d{2}E\d{3}-0-\d+-\d+$/.test(id)) continue;
      const block = bytes.subarray(offset, offset + length);
      if (
        inflateSync(block, { maxOutputLength: 1024 * 1024 }).length !==
        1024 * 1024
      )
        throw Error(id);
      await writeFile(join(dest, id + ".bin"), block);
      count++;
    }
    console.log("Verified", key);
  }
}
try {
  const done = await Promise.allSettled([copy(), copy(), copy()]);
  for (const result of done)
    if (result.status === "rejected") throw result.reason;
  if (count !== 6858) throw Error("Unexpected block count: " + count);
  console.log("Ready:", count, "native tiles");
} finally {
  if (!local) await rm(folder, { recursive: true, force: true });
}
