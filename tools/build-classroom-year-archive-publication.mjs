import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildYearArchivePublicationPackage, writeYearArchivePublicationPackage, verifyYearArchivePublicationPackage } from "./lib/classroom-year-archive-public-package.mjs";

const options = {}, args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 2) {
  const key = args[index];
  if (!["--year", "--source-revision", "--native-page", "--hub-source", "--routes", "--out"].includes(key) || !args[index + 1] || args[index + 1].startsWith("--") || options[key])
    throw new Error("Use --year YYYY-YYYY --source-revision <exact SHA> --native-page <authenticated reservation JSON> [--hub-source file] [--routes file] [--out directory].");
  options[key] = args[index + 1];
}
if (!options["--year"] || !options["--source-revision"] || !options["--native-page"]) throw new Error("A year, exact Source revision and real native Page reservation readback are required.");
const readJson = async path => {
  const value = await readFile(resolve(path)); if (value.length > 2_000_000) throw new Error("Archive input exceeds its bound."); return JSON.parse(value.toString("utf8"));
};
const [hubSource, registry, nativePage] = await Promise.all([
  readJson(options["--hub-source"] ?? "apps/classroom-explorations-hub/source/hub.source.json"),
  readJson(options["--routes"] ?? "registry/hrv-routes.source.json"), readJson(options["--native-page"]),
]);
const candidate = await buildYearArchivePublicationPackage({ hubSource, registry, nativePage, schoolYear: options["--year"], sourceRevision: options["--source-revision"] });
const directory = await writeYearArchivePublicationPackage(candidate, options["--out"] ?? "dist/year-archive-publications");
console.log(JSON.stringify({ directory, ...await verifyYearArchivePublicationPackage(directory) }, null, 2));
