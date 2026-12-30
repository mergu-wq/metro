import fs from "node:fs/promises";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";

const root = process.cwd();
const modelDir = path.join(root, "assets", "models");
const materialDir = path.join(root, "assets", "materials");
await fs.mkdir(modelDir, { recursive: true });
await fs.mkdir(materialDir, { recursive: true });

const models = [
  ["art-deco-apartment-building.glb", "https://mint.gg/free-3d-models/download/art-deco-apartment-building.glb"],
  ["art-deco-house.glb", "https://mint.gg/free-3d-models/download/art-deco-house.glb"],
  ["art-deco-skyscraper.glb", "https://mint.gg/free-3d-models/download/art-deco-skyscraper.glb"],
  ["palm-tree.glb", "https://mint.gg/free-3d-models/download/palm-tree.glb"],
  ["realistic-modern-car.glb", "https://mint.gg/free-3d-models/download/realistic-modern-car.glb"],
  ["walking-pedestrian-man.glb", "https://mint.gg/free-3d-models/download/walking-pedestrian-man.glb"]
];

async function fetchBinary(url, label = "3D/PBR asset") {
  const response = await fetchWithRetry(url, {
    redirect: "follow",
    headers: { "user-agent": "MIAMI-Metro-AssetBuilder/1.0" }
  }, {
    attempts: 4,
    timeoutMs: 45000,
    baseDelayMs: 1200,
    label: "Miami asset " + label
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return Buffer.from(await response.arrayBuffer());
}

for (const [name, url] of models) {
  const target = path.join(modelDir, name);
  try {
    let data;
    try { data = await fs.readFile(target); } catch { data = await fetchBinary(url, name); }
    if (data.length < 12 || data.subarray(0, 4).toString("ascii") !== "glTF") throw new Error("download is not a valid GLB");
    await fs.writeFile(target, data);
    console.log("[asset] " + name + " " + (data.length / 1024 / 1024).toFixed(2) + " MiB");
  } catch (error) {
    console.warn("[asset missing] " + name + ": " + error.message);
  }
}

function unzipJpegs(zip) {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("ZIP end directory not found");
  const entries = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  const extracted = [];
  for (let i = 0; i < entries; i++) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    if (name.toLowerCase().endsWith(".jpg") || name.toLowerCase().endsWith(".jpeg")) {
      const localNameLen = zip.readUInt16LE(localOffset + 26);
      const localExtraLen = zip.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = zip.subarray(dataStart, dataStart + compressedSize);
      const bytes = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null;
      if (bytes) extracted.push({ name: path.basename(name), bytes });
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return extracted;
}

const materialSets = [
  ["Asphalt001_1K-JPG.zip", "asphalt"],
  ["Concrete047A_1K-JPG.zip", "concrete"],
  ["PaintedPlaster017_1K-JPG.zip", "facade"],
  ["PavingStones144_1K-JPG.zip", "pavers"],
  ["Planks021_1K-JPG.zip", "deck"],
  ["Ground055S_1K-JPG.zip", "sand"],
  ["MetalPlates006_1K-JPG.zip", "metal"]
];
for (const [archive, prefix] of materialSets) {
  try {
    const zip = await fetchBinary("https://ambientcg.com/get?file=" + encodeURIComponent(archive), archive);
    const maps = unzipJpegs(zip);
    const pick = (terms) => maps.find((m) => terms.every((term) => m.name.toLowerCase().includes(term.toLowerCase())));
    const chosen = [
      ["color", pick(["color"])],
      ["normal", pick(["normalgl"]) || pick(["normal"])],
      ["roughness", pick(["roughness"])],
      ["metalness", pick(["metalness"])],
      ["ao", pick(["ambientocclusion"]) || pick(["ao"])],
      ["displacement", pick(["displacement"]) || pick(["height"])]
    ];
    for (const [type, file] of chosen) if (file) await fs.writeFile(path.join(materialDir, prefix + "-" + type + ".jpg"), file.bytes);
    if (!chosen.some((x) => x[1])) throw new Error("No texture maps found in archive");
    console.log("[material] " + archive + ": " + chosen.filter((x) => x[1]).map((x) => x[0]).join(", "));
  } catch (error) {
    console.warn("[material missing] " + archive + ": " + error.message);
  }
}
console.log("[asset builder] finished; missing assets remain missing rather than being replaced with placeholders.");