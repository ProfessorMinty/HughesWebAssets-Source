import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { canonicalJson } from "./classroom-explorations-hub-contract.mjs";
import { freezeYearArchive, validateFrozenYearArchive, YearArchiveError } from "./classroom-year-archive-v2.mjs";
import { yearArchiveArtifact, buildYearArchivePublication, yearArchivePublicationReference, yearArchiveDoorway,
  verifyYearArchiveDelivery, assertYearArchiveSourceLock } from "./classroom-year-archive-publication.mjs";

const json = value => JSON.stringify(value, null, 2) + "\n";
const runtimeRoot = new URL("../../apps/classroom-explorations-archive-v2/src/", import.meta.url);

/** Builds bytes only. A reserved native Page is not an installed or published archive. */
export async function buildYearArchivePublicationPackage({ hubSource, registry, schoolYear, sourceRevision, frozen, nativePage }) {
  const inputs = { hubSource, registry, sourceRevision };
  frozen ??= freezeYearArchive({ ...inputs, schoolYear });
  assertYearArchiveSourceLock(frozen, inputs);
  if (schoolYear !== frozen.page.schoolYear) throw new YearArchiveError("YEAR_ARCHIVE_YEAR_MISMATCH", "The reserved Page must describe the requested frozen year.");
  const [privateRuntime, publicFactory, bootstrap, style, host] = await Promise.all([
    "runtime.js", "public-runtime.js", "public-bootstrap.js", "public.css", "public-host-compat.css",
  ].map(name => readFile(new URL(name, runtimeRoot), "utf8")));
  // Both modules are self-contained. No import path or mutable dependency survives into browser delivery.
  const script = privateRuntime + "\n" + publicFactory + "\nexport const mountNativeYearArchive = createNativeYearArchiveRuntime({ mountYearArchive, validateYearArchivePreview });\n";
  const contents = { bootstrap, script, style, host }, artifacts = Object.fromEntries(Object.entries(contents).map(([role, text]) => [role, yearArchiveArtifact(role, text)]));
  const publication = buildYearArchivePublication({ frozen, inputs, nativePage, artifacts }), reference = yearArchivePublicationReference(publication);
  const files = new Map(Object.entries(contents).map(([role, text]) => [artifacts[role].path, text]));
  files.set(reference.path, json(publication));
  verifyYearArchiveDelivery(publication, files);
  return { publication, reference, files, frozen, inputs,
    installation: { schemaVersion: "hrv-year-archive-public-installation/1.0.0", status: "prepared-not-installed",
      publicationId: publication.id, sourceRevision, nativePage: publication.host, doorway: yearArchiveDoorway(publication),
      requiredReadbacks: ["authenticated-native-draft", "exact-immutable-delivery", "authenticated-native-published", "signed-out-host"],
      sourceMutationPerformed: false, nativeMutationPerformed: false, deliveryPerformed: false, hubPublicationCommands: [] },
  };
}

export async function writeYearArchivePublicationPackage(candidate, outputDirectory) {
  const directory = join(resolve(outputDirectory), candidate.publication.runtime.page.schoolYear, candidate.publication.id.slice(7));
  const entries = [
    ...[...candidate.files].map(([path, text]) => ["delivery/" + path, text]),
    ["review/hub-source.input.json", json(candidate.inputs.hubSource)], ["review/routes.input.json", json(candidate.inputs.registry)],
    ["review/frozen-source.json", json(candidate.frozen)], ["INSTALLATION.json", json(candidate.installation)],
    ["REFERENCE.json", json(candidate.reference)],
  ];
  for (const [path, text] of entries) {
    const target = join(directory, path); await mkdir(resolve(target, ".."), { recursive: true });
    try { await writeFile(target, text, { flag: "wx" }); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (await readFile(target, "utf8") !== text) throw new YearArchiveError("YEAR_ARCHIVE_IMMUTABLE_CONFLICT", "An existing archive package has different bytes: " + path);
    }
  }
  return directory;
}

export async function verifyYearArchivePublicationPackage(directory) {
  const root = resolve(directory), readJson = async path => JSON.parse(await readFile(join(root, path), "utf8"));
  const reference = await readJson("REFERENCE.json");
  if (!/^publications\/[a-f0-9]{64}\/publication\.json$/.test(reference.path)) throw new YearArchiveError("YEAR_ARCHIVE_PACKAGE_PATH", "Invalid publication package path.");
  const publication = await readJson("delivery/" + reference.path), host = publication.host;
  const hubSource = await readJson("review/hub-source.input.json"), registry = await readJson("review/routes.input.json");
  const frozen = validateFrozenYearArchive(await readJson("review/frozen-source.json"), { hubSource, registry });
  const rebuilt = await buildYearArchivePublicationPackage({ hubSource, registry, frozen, schoolYear: frozen.page.schoolYear,
    sourceRevision: frozen.provenance.sourceRevision,
    nativePage: { id: host.pageId, type: host.type, parent: host.parent, slug: host.slug, template: host.template, link: host.url, status: "draft" } });
  if (canonicalJson(publication) !== canonicalJson(rebuilt.publication) || canonicalJson(reference) !== canonicalJson(rebuilt.reference) ||
      canonicalJson(await readJson("INSTALLATION.json")) !== canonicalJson(rebuilt.installation))
    throw new YearArchiveError("YEAR_ARCHIVE_COMPILER_MISMATCH", "The package does not match this exact public compiler and complete source input.");
  const delivered = new Map(await Promise.all([...rebuilt.files.keys()].map(async path => [path, await readFile(join(root, "delivery", path), "utf8")])));
  return { ...verifyYearArchiveDelivery(publication, delivered), nativePageId: host.pageId, status: "prepared-not-installed" };
}
