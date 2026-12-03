import { canonicalJson, sha256Text } from "./classroom-explorations-hub-contract.mjs";
import { YearArchiveError, validateFrozenYearArchive, projectYearArchiveRuntime, validateYearArchiveRuntime } from "./classroom-year-archive-v2.mjs";

export const YEAR_ARCHIVE_PUBLICATION_SCHEMA = "hrv-year-archive-publication/1.0.0";
export const YEAR_ARCHIVE_BINDING_SCHEMA = "hrv-year-archive-native-binding/1.0.0";
export const YEAR_ARCHIVE_PUBLIC_COMPILER = "classroom-year-archive-public/1.0.0";
export const YEAR_ARCHIVE_PUBLIC_BASE = "https://cdn.nlightlabs.com/hrv/classroom-year-archives/";
export const YEAR_ARCHIVE_OBJECT_PREFIX = "hrv/classroom-year-archives/";
const SITE = "https://rmhughes.edublogs.org", protectedPages = [17, 2589, 2627, 2680, 2689, 2691];
const roles = { bootstrap: ["bootstrap.js", "application/javascript"], script: ["runtime.js", "application/javascript"], style: ["archive.css", "text/css"], host: ["host-compat.css", "text/css"] };
const json = value => JSON.stringify(value, null, 2) + "\n";
function requireThat(condition, code, message) { if (!condition) throw new YearArchiveError(code, message); }
function seal(payload) { return { ...payload, id: "sha256:" + sha256Text(canonicalJson(payload)) }; }
function checkSeal(value, code) {
  const { id, ...payload } = value ?? {};
  requireThat(id === "sha256:" + sha256Text(canonicalJson(payload)), code, "The archive identity no longer matches its exact bytes.");
}
function expectedHost(runtime, pageId) {
  return { pageId, type: "page", parent: 17, slug: "archive-" + runtime.page.schoolYear,
    path: runtime.page.proposedPath, url: SITE + runtime.page.proposedPath, template: "page_fullwidth.php" };
}
function validPageId(id) { return Number.isSafeInteger(id) && id > 0 && !protectedPages.includes(id); }
function assertPage(page, expected) {
  requireThat(validPageId(page?.id) && page.id === expected.pageId && page.type === "page" && page.parent === 17 &&
    page.slug === expected.slug && page.template === expected.template && ["draft", "publish"].includes(page.status) && !page.password &&
    (page.link === expected.url || (page.status === "draft" && page.link === SITE + "/?page_id=" + page.id)),
  "YEAR_ARCHIVE_NATIVE_IDENTITY", "Use the distinct native archive Page with its exact year address, Hub parent and Full Width template.");
}
export function assertYearArchiveSourceLock(frozen, inputs) {
  requireThat(inputs && inputs.sourceRevision === frozen?.provenance?.sourceRevision && /^[a-f0-9]{40}$/.test(inputs.sourceRevision),
    "YEAR_ARCHIVE_SOURCE_STALE", "Source advanced after the archive was frozen. Rebuild and review the complete year before publishing.");
  validateFrozenYearArchive(frozen, { hubSource: inputs.hubSource, registry: inputs.registry });
}
function assertRouteAvailable(registry, runtime, host) {
  const expected = { ref: runtime.page.routeRef, wordpressPageId: host.pageId, wordpressParentPageId: 17,
    slug: host.slug, path: host.path, kind: "archive", state: "published" };
  for (const route of registry.routes) {
    if (route.ref === expected.ref || route.wordpressPageId === expected.wordpressPageId || route.path === expected.path)
      requireThat(canonicalJson(route) === canonicalJson(expected), "YEAR_ARCHIVE_ROUTE_COLLISION", "The archive route, Page number or address belongs to a different registered destination.");
  }
  return expected;
}
export function yearArchiveArtifact(role, text) {
  requireThat(Object.hasOwn(roles, role) && typeof text === "string" && text.length > 0,
    "YEAR_ARCHIVE_ARTIFACT_INVALID", "Archive artifacts need an explicit supported role and nonempty UTF-8 bytes.");
  const sha256 = sha256Text(text), [name, mediaType] = roles[role], path = "artifacts/" + sha256 + "/" + name;
  return { path, url: YEAR_ARCHIVE_PUBLIC_BASE + path, sha256, bytes: new TextEncoder().encode(text).length, mediaType };
}
function validateArtifacts(artifacts) {
  requireThat(artifacts && Object.keys(artifacts).sort().join() === Object.keys(roles).sort().join(),
    "YEAR_ARCHIVE_ARTIFACT_INVALID", "The public archive needs its exact bootstrap, renderer, style and host artifacts.");
  for (const [role, [name, mediaType]] of Object.entries(roles)) {
    const file = artifacts[role];
    requireThat(file && /^[a-f0-9]{64}$/.test(file.sha256) && Number.isSafeInteger(file.bytes) && file.bytes > 0 && file.bytes <= 2_000_000 &&
      file.path === `artifacts/${file.sha256}/${name}` && file.url === YEAR_ARCHIVE_PUBLIC_BASE + file.path && file.mediaType === mediaType &&
      Object.keys(file).sort().join() === ["path", "url", "sha256", "bytes", "mediaType"].sort().join(),
    "YEAR_ARCHIVE_ARTIFACT_INVALID", "Archive delivery escaped its immutable content-addressed artifact contract.");
  }
}

/** Prepare delivery from an authenticated native reservation readback. This pure builder performs no external write. */
export function buildYearArchivePublication({ frozen, inputs, nativePage, artifacts }) {
  assertYearArchiveSourceLock(frozen, inputs);
  const runtime = projectYearArchiveRuntime(frozen), host = expectedHost(runtime, nativePage?.id);
  assertPage(nativePage, host); assertRouteAvailable(inputs.registry, runtime, host); validateArtifacts(artifacts);
  return validateYearArchivePublication(seal({ schemaVersion: YEAR_ARCHIVE_PUBLICATION_SCHEMA, compiler: YEAR_ARCHIVE_PUBLIC_COMPILER,
    sourceSnapshotId: frozen.snapshotId, runtime, host, artifacts: structuredClone(artifacts) }));
}
export function validateYearArchivePublication(value) {
  requireThat(value?.schemaVersion === YEAR_ARCHIVE_PUBLICATION_SCHEMA && value.compiler === YEAR_ARCHIVE_PUBLIC_COMPILER,
    "YEAR_ARCHIVE_PUBLICATION_UNSUPPORTED", "Unsupported native archive publication contract.");
  checkSeal(value, "YEAR_ARCHIVE_PUBLICATION_CHANGED"); validateYearArchiveRuntime(value.runtime); validateArtifacts(value.artifacts);
  requireThat(value.sourceSnapshotId === value.runtime.sourceSnapshotId && validPageId(value.host?.pageId) &&
    canonicalJson(value.host) === canonicalJson(expectedHost(value.runtime, value.host.pageId)),
  "YEAR_ARCHIVE_NATIVE_IDENTITY", "The publication does not bind this exact school year to its distinct native archive Page.");
  return value;
}
export function yearArchivePublicationReference(publication) {
  validateYearArchivePublication(publication);
  const text = json(publication), path = "publications/" + publication.id.slice(7) + "/publication.json";
  return { id: publication.id, path, url: YEAR_ARCHIVE_PUBLIC_BASE + path, sha256: sha256Text(text), bytes: new TextEncoder().encode(text).length };
}
export function yearArchiveMountId(publication) {
  validateYearArchivePublication(publication);
  return "hrv-year-archive-" + publication.runtime.page.schoolYear;
}
function sri(sha256) {
  return "sha256-" + btoa(String.fromCharCode(...sha256.match(/../g).map(byte => Number.parseInt(byte, 16))));
}
export function yearArchiveDoorway(publication) {
  const reference = yearArchivePublicationReference(publication), root = yearArchiveMountId(publication), bootstrap = publication.artifacts.bootstrap;
  return {
    html: `<div id="${root}"><p class="hrv-unavailable" role="status">This classroom archive is temporarily unavailable. Please check back soon.</p></div>\n`,
    css: `#${root} > .hrv-unavailable { margin: 1rem auto; padding: 1rem; max-width: 42rem; }\n`,
    javascript: `(function () {\n  function start() {\n    if (!document.getElementById('${root}') || document.querySelector('script[data-year-archive="${publication.runtime.page.schoolYear}"]')) return;\n    var script = document.createElement('script');\n    script.src = '${bootstrap.url}';\n    script.integrity = '${sri(bootstrap.sha256)}';\n    script.crossOrigin = 'anonymous';\n    script.dataset.yearArchive = '${publication.runtime.page.schoolYear}';\n    script.dataset.nativePageId = '${publication.host.pageId}';\n    script.dataset.publicationUrl = '${reference.url}';\n    script.dataset.publicationSha256 = '${reference.sha256}';\n    document.head.appendChild(script);\n  }\n  if (document.getElementById('${root}')) start();\n  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });\n})();\n`,
  };
}
export function serializeYearArchiveDoorway(doorway) {
  return ["<!-- wp:html -->", '<style data-wp-block-html="css">', doorway.css.trim(), "</style>", "",
    '<script data-wp-block-html="js">', doorway.javascript.trim(), "</script>", "", doorway.html.trim(), "<!-- /wp:html -->"].join("\n");
}

/** Match the installed Edublogs three-field Custom HTML format, including its editor markers.
 * Its serializer may reorder fields or boundary whitespace; field contents remain exact.
 * This matches Lanternworks src/modules/page-drafts/doorway-markup.ts, not generic executable HTML. */
export function matchesYearArchiveDoorway(savedBody, doorway) {
  if (typeof savedBody !== "string") return false;
  const start = "<!-- wp:html -->", end = "<!-- /wp:html -->";
  const trimStart = text => text.replace(/^[\t\n\f\r ]+/, "");
  const body = savedBody.replace(/\r\n/g, "\n").replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
  if (!body.startsWith(start) || !body.endsWith(end)) return false;
  let remaining = trimStart(body.slice(start.length, -end.length));
  const pieces = [['<style data-wp-block-html="css">', doorway.css.trim(), "</style>"],
    ['<script data-wp-block-html="js">', doorway.javascript.trim(), "</script>"], [doorway.html.trim()]];
  while (pieces.length) {
    const index = pieces.findIndex(parts => remaining.startsWith(parts[0]));
    if (index < 0) return false;
    const [parts] = pieces.splice(index, 1);
    for (const part of parts) {
      if (!part || !remaining.startsWith(part)) return false;
      remaining = trimStart(remaining.slice(part.length));
    }
  }
  return remaining.length === 0;
}

/** Compare an actual edit-context native readback; a client assertion of installed=true is never accepted. */
export function verifyYearArchiveNativeBinding({ publication, frozen, inputs, nativePage }) {
  validateYearArchivePublication(publication); assertYearArchiveSourceLock(frozen, inputs);
  requireThat(canonicalJson(publication.runtime) === canonicalJson(projectYearArchiveRuntime(frozen)),
    "YEAR_ARCHIVE_PUBLICATION_CHANGED", "The installed publication no longer contains the complete reviewed frozen year.");
  assertPage(nativePage, publication.host); assertRouteAvailable(inputs.registry, publication.runtime, publication.host);
  const doorway = yearArchiveDoorway(publication), content = serializeYearArchiveDoorway(doorway);
  requireThat(matchesYearArchiveDoorway(nativePage.content?.raw, doorway),
    "YEAR_ARCHIVE_DOORWAY_CHANGED", "The native archive Page does not contain the exact immutable three-block doorway.");
  return seal({ schemaVersion: YEAR_ARCHIVE_BINDING_SCHEMA, publicationId: publication.id, sourceRevision: inputs.sourceRevision,
    sourceSnapshotId: frozen.snapshotId, runtimeSnapshotId: publication.runtime.snapshotId,
    host: { ...publication.host, status: nativePage.status }, doorwaySha256: sha256Text(content) });
}

/** Verify fetched/staged bytes; callers own authenticated observation and publish authority. */
export function verifyYearArchiveDelivery(publication, files) {
  validateYearArchivePublication(publication);
  const reference = yearArchivePublicationReference(publication);
  for (const file of [...Object.values(publication.artifacts), reference]) {
    const bytes = files.get(file.path);
    requireThat(typeof bytes === "string" && new TextEncoder().encode(bytes).length === file.bytes && sha256Text(bytes) === file.sha256,
      "YEAR_ARCHIVE_DELIVERY_CHANGED", "The delivered archive artifact differs from the reviewed immutable bytes: " + file.path);
  }
  return seal({ schemaVersion: "hrv-year-archive-delivery/1.0.0", publicationId: publication.id,
    sourceSnapshotId: publication.sourceSnapshotId, verifiedArtifacts: 5,
    digests: Object.fromEntries([...Object.entries(publication.artifacts), ["publication", reference]].map(([role, file]) => [role, file.sha256])) });
}

/** Typed source intent only. The app publisher must independently re-read native host/delivery before activation. */
export function yearArchivePublicationCommand({ publication, binding, delivery, frozen, inputs }) {
  validateYearArchivePublication(publication); assertYearArchiveSourceLock(frozen, inputs);
  checkSeal(binding, "YEAR_ARCHIVE_BINDING_CHANGED");
  checkSeal(delivery, "YEAR_ARCHIVE_DELIVERY_CHANGED");
  const reference = yearArchivePublicationReference(publication);
  const expectedDigests = Object.fromEntries([...Object.entries(publication.artifacts), ["publication", reference]].map(([role, file]) => [role, file.sha256]));
  requireThat(delivery.schemaVersion === "hrv-year-archive-delivery/1.0.0" && delivery.publicationId === publication.id &&
    delivery.sourceSnapshotId === publication.sourceSnapshotId && delivery.verifiedArtifacts === 5 && canonicalJson(delivery.digests) === canonicalJson(expectedDigests),
  "YEAR_ARCHIVE_DELIVERY_CHANGED", "The complete immutable archive delivery must match this exact publication before linking it.");
  const content = serializeYearArchiveDoorway(yearArchiveDoorway(publication));
  requireThat(binding.schemaVersion === YEAR_ARCHIVE_BINDING_SCHEMA && binding.publicationId === publication.id &&
    binding.sourceRevision === inputs.sourceRevision && binding.sourceSnapshotId === frozen.snapshotId &&
    binding.runtimeSnapshotId === publication.runtime.snapshotId && binding.doorwaySha256 === sha256Text(content) &&
    canonicalJson(binding.host) === canonicalJson({ ...publication.host, status: "publish" }) &&
    canonicalJson(publication.runtime) === canonicalJson(projectYearArchiveRuntime(frozen)),
  "YEAR_ARCHIVE_NOT_VERIFIED_PUBLIC", "A complete, source-locked published native archive readback is required before linking the archive.");
  const route = assertRouteAvailable(inputs.registry, publication.runtime, publication.host);
  return { operation: "hub.publish-archive", payload: { archiveId: frozen.page.relationshipId, schoolYear: frozen.page.schoolYear,
    routeRef: frozen.page.routeRef, ...(!inputs.registry.routes.some(item => item.ref === route.ref) && { route }) } };
}
