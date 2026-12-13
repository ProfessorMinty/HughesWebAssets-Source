import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const releaseId = process.argv[2];
if (!releaseId || !/^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(releaseId)) {
  throw new Error("Provide a release identifier such as 2026.08.10.2.");
}

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const buildRoot = join(repositoryRoot, "dist", "photo-album");
const releaseRoot = join(repositoryRoot, "releases", "photo-album", releaseId);

if (!existsSync(buildRoot)) {
  throw new Error("Build output is missing. Run npm run build first.");
}
if (existsSync(releaseRoot)) {
  throw new Error(`Release ${releaseId} already exists and is immutable.`);
}

const runtime = await import(pathToFileURL(join(buildRoot, "assets/photo-album.js")).href);
if (typeof runtime.mountPhotoAlbum !== "function") {
  throw new Error("The Edublogs bootstrap requires the named mountPhotoAlbum runtime export.");
}

const assetEntries = await readdir(join(buildRoot, "assets"), { withFileTypes: true });
const paths = ["bootstrap.js", "index.html", ...assetEntries.map(entry => {
  if (!entry.isFile()) throw new Error(`Unexpected nested release asset: ${entry.name}`);
  return `assets/${entry.name}`;
}).sort()];
for (const required of ["assets/photo-album.js", "assets/photo-album.css", "assets/standalone.js"]) {
  if (!paths.includes(required)) throw new Error(`Build is missing ${required}`);
}

const manifest = {
  application: "hughes-room-views-photo-album",
  releaseId,
  manifestContract: 1,
  sourceRepository: "ProfessorMinty/HughesWebAssets-Source",
  artifacts: [],
};
await mkdir(join(repositoryRoot, "releases", "photo-album"), { recursive: true });
const staging = await mkdtemp(`${releaseRoot}.staging-`);
try {
  await mkdir(join(staging, "assets"));
  for (const path of paths) {
    const destination = join(staging, path);
    await copyFile(join(buildRoot, path), destination);
    const bytes = await readFile(destination);
    manifest.artifacts.push({
      path,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  await writeFile(join(staging, "release.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(staging, releaseRoot);
} finally {
  await rm(staging, { recursive: true, force: true });
}

console.log(`Staged immutable Photo Album release ${releaseId}.`);
console.log(`Release path: releases/photo-album/${releaseId}`);
