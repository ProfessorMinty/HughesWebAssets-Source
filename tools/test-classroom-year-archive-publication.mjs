import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { canonicalJson, sha256Text } from "./lib/classroom-explorations-hub-contract.mjs";
import { applyHubCommand, documentRevisions } from "./lib/classroom-explorations-hub-transactions.mjs";
import { freezeYearArchive, validateYearArchiveRuntime } from "./lib/classroom-year-archive-v2.mjs";
import { buildYearArchivePackage } from "./lib/classroom-year-archive-package.mjs";
import { buildYearArchivePublicationPackage, writeYearArchivePublicationPackage, verifyYearArchivePublicationPackage } from "./lib/classroom-year-archive-public-package.mjs";
import { assertYearArchiveSourceLock, validateYearArchivePublication, yearArchivePublicationReference, yearArchiveDoorway, serializeYearArchiveDoorway, matchesYearArchiveDoorway,
  verifyYearArchiveNativeBinding, verifyYearArchiveDelivery, yearArchivePublicationCommand, YEAR_ARCHIVE_PUBLIC_BASE } from "./lib/classroom-year-archive-publication.mjs";
import { createNativeYearArchiveRuntime } from "../apps/classroom-explorations-archive-v2/src/public-runtime.js";
import { mountYearArchive, validateYearArchivePreview } from "../apps/classroom-explorations-archive-v2/src/runtime.js";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8"), readJson = async path => JSON.parse(await read(path));
const [source, registry, control] = await Promise.all([
  "apps/classroom-explorations-hub/source/hub.source.json", "registry/hrv-routes.source.json", "apps/classroom-explorations-hub/source/hub.control.json",
].map(readJson));
const revision = "692f4fa0ba477624c298e0e01aff0321fdb189c4", year = "2026-2027", pageId = 9701;
const site = "https://rmhughes.edublogs.org", path = "/hub/archive-2026-2027/";
const nativePage = (extra = {}) => ({ id: pageId, type: "page", status: "draft", parent: 17, slug: "archive-" + year,
  template: "page_fullwidth.php", link: site + path, password: "", ...extra });
function inputs() { return { hubSource: structuredClone(source), registry: structuredClone(registry), schoolYear: year, sourceRevision: revision }; }
function populatedInputs() {
  const value = inputs();
  value.hubSource.data.explorations.push({ id: "offscreen-garden", schoolYear: year, title: "An unseen garden memory", summary: "Recorded beyond the visible galleries",
    routeRef: "hrv-route:offscreen-garden", image: { kind: "external-url", url: "https://images.example.test/garden.jpg", alt: "Our garden" }, learningPoints: ["Observe leaf veins"], tags: ["Garden"] });
  value.registry.routes.push({ ref: "hrv-route:offscreen-garden", wordpressPageId: 9702, wordpressParentPageId: 17, slug: "offscreen-garden", path: "/hub/offscreen-garden/", kind: "exploration", state: "published" });
  for (const [id, number] of [["current-year-story", 9703], ["offscreen-year-story", 9704]]) {
    value.hubSource.data.twwl.push({ id, schoolYear: year, title: id, summary: "A remembered experiment", routeRef: "hrv-route:" + id, tags: ["Observation"] });
    value.registry.routes.push({ ref: "hrv-route:" + id, wordpressPageId: number, wordpressParentPageId: 17, slug: id, path: "/hub/" + id + "/", kind: "twwl", state: "published" });
  }
  value.hubSource.data.composition.currentTwwl = { id: "hub-slot:current-twwl", state: "published", contentId: "current-year-story" };
  return value;
}
const build = (value = inputs(), page = nativePage()) => buildYearArchivePublicationPackage({ ...value, nativePage: page });
function binding(candidate, status = "publish", extra = {}) {
  return verifyYearArchiveNativeBinding({ ...candidate, nativePage: nativePage({ status, content: { raw: serializeYearArchiveDoorway(candidate.installation.doorway) }, ...extra }) });
}
function publicCommand(candidate, overrides = {}) {
  return yearArchivePublicationCommand({ ...candidate, binding: binding(candidate), delivery: verifyYearArchiveDelivery(candidate.publication, candidate.files), ...overrides });
}
function command(documents, operation, payload, manifest = control, expected = documentRevisions(documents.source, documents.routes)) {
  return applyHubCommand({ ...documents, control: manifest, command: { schemaVersion: "1.0", commandId: "hub-command:test", idempotencyKey: "hub-idempotency:test",
    operation, payload, targetPageId: manifest.target.pageId, expected } }).documents;
}
function rolled(value) {
  let result = { source: structuredClone(value.hubSource), routes: structuredClone(value.registry) };
  result = command(result, "hub.set-featured-media", { mediaId: "welcome-classroom-explorations" });
  result = command(result, "hub.set-current-twwl-coming-soon", {});
  result = command(result, "hub.reorder-gallery", { gallery: "pastTwwl", orderedIds: [] });
  result = command(result, "hub.reorder-gallery", { gallery: "pastExplorations", orderedIds: [] });
  return command(result, "hub.roll-school-year", { schoolYear: { id: "2027-2028", label: "2027–2028" }, currentExplorationId: "next-garden",
    exploration: { id: "next-garden", schoolYear: "2027-2028", title: "Next garden", summary: "A new year", routeRef: "hrv-route:next-garden",
      image: { kind: "external-url", url: "https://images.example.test/next.jpg", alt: "New garden" }, learningPoints: [], tags: [] },
    route: { ref: "hrv-route:next-garden", wordpressPageId: 9710, wordpressParentPageId: 17, slug: "next-garden", path: "/hub/next-garden/", kind: "exploration", state: "published" },
    previousYearArchive: { id: "hub-archive:" + year, schoolYear: year, state: "coming-soon", routeRef: null } });
}

test("prepares immutable public delivery for every outgoing-year member while preserving private v2 and legacy bytes", async () => {
  const value = populatedInputs(), original = structuredClone(value), candidate = await build(value);
  assert.deepEqual(candidate.publication.runtime.stats, { explorations: 3, stories: 2, total: 5 });
  assert.ok(candidate.publication.runtime.collections.explorations.some(item => item.id === "offscreen-garden"));
  assert.ok(candidate.publication.runtime.collections.stories.some(item => item.id === "offscreen-year-story"));
  assert.equal(candidate.publication.host.pageId, pageId);
  assert.equal(candidate.publication.runtime.publicationAvailable, false);
  assert.equal(candidate.frozen.host.wordpressPageId, null);
  assert.deepEqual(value, original);
  assert.equal(candidate.installation.status, "prepared-not-installed");
  assert.deepEqual(candidate.installation.hubPublicationCommands, []);
  assert.equal(verifyYearArchiveDelivery(candidate.publication, candidate.files).verifiedArtifacts, 5);
  const privateCandidate = await buildYearArchivePackage(inputs());
  assert.equal(privateCandidate.index.candidateId, "sha256:8b8b8f7a8eabe3d01fe5227cce8a44c5c934c7a65d8622f050f942a699f4faf8");
  assert.equal(privateCandidate.runtime.page.wordpressPageId, null);
  assert.throws(() => validateYearArchiveRuntime(candidate.publication), { code: "YEAR_ARCHIVE_RUNTIME_UNSUPPORTED" });
  assert.throws(() => validateYearArchivePublication(privateCandidate.runtime), { code: "YEAR_ARCHIVE_PUBLICATION_UNSUPPORTED" });
  assert.throws(() => freezeYearArchive({ ...inputs(), schoolYear: "2025-2026" }), { code: "YEAR_ARCHIVE_LEGACY_PROTECTED" });
});

test("rejects a stale commit or changed input bytes before producing a public command", async () => {
  const candidate = await build(), verified = binding(candidate);
  assert.throws(() => assertYearArchiveSourceLock(candidate.frozen, { ...candidate.inputs, sourceRevision: "f".repeat(40) }), { code: "YEAR_ARCHIVE_SOURCE_STALE" });
  const changed = structuredClone(candidate.inputs); changed.hubSource.data.explorations[0].summary += " Changed";
  assert.throws(() => assertYearArchiveSourceLock(candidate.frozen, changed), { code: "YEAR_ARCHIVE_INPUTS_CHANGED" });
  assert.throws(() => publicCommand(candidate, { binding: verified, inputs: changed }), { code: "YEAR_ARCHIVE_INPUTS_CHANGED" });
  const altered = structuredClone(candidate.publication); altered.host.pageId += 1;
  assert.throws(() => validateYearArchivePublication(altered), { code: "YEAR_ARCHIVE_PUBLICATION_CHANGED" });
});

test("requires a distinct correctly typed Full Width native Page and exact saved doorway", async () => {
  for (const patch of [{ id: 17 }, { id: 2589 }, { id: 2627 }, { id: 2680 }, { id: 2689 }, { id: 2691 }, { type: "post" }, { parent: 0 },
    { template: "default" }, { slug: "wrong-year" }, { status: "private" }, { password: "hidden" }, { status: "publish", link: site + "/other/" }])
    await assert.rejects(build(inputs(), nativePage(patch)), { code: "YEAR_ARCHIVE_NATIVE_IDENTITY" });
  const candidate = await build(), draft = binding(candidate, "draft");
  assert.throws(() => publicCommand(candidate, { binding: draft }), { code: "YEAR_ARCHIVE_NOT_VERIFIED_PUBLIC" });
  assert.throws(() => publicCommand(candidate, { delivery: undefined }), { code: "YEAR_ARCHIVE_DELIVERY_CHANGED" });
  assert.throws(() => binding(candidate, "publish", { content: { raw: "<p>A different page</p>" } }), { code: "YEAR_ARCHIVE_DOORWAY_CHANGED" });
  assert.throws(() => binding(candidate, "publish", { id: pageId + 1 }), { code: "YEAR_ARCHIVE_NATIVE_IDENTITY" });
  const content = serializeYearArchiveDoorway(candidate.installation.doorway);
  assert.ok(!candidate.installation.doorway.html.includes("year-archive-grid"));
  assert.ok(!candidate.installation.doorway.css.includes("100vw"));
  assert.ok(!candidate.installation.doorway.javascript.includes("fetch("));
  assert.ok(content.includes(candidate.reference.url));
  assert.equal(binding(candidate).doorwaySha256, sha256Text(content));
});

test("requires the actual editable Edublogs three-field markers and preserves exact fields across native reserialization", async () => {
  const candidate = await build(), fields = candidate.installation.doorway, canonical = serializeYearArchiveDoorway(fields);
  const style = '<style data-wp-block-html="css">\n' + fields.css.trim() + '\n</style>';
  const script = '<script data-wp-block-html="js">\n' + fields.javascript.trim() + '\n</script>';
  assert.equal(canonical, ['<!-- wp:html -->', style, '', script, '', fields.html.trim(), '<!-- /wp:html -->'].join('\n'));
  const reordered = ['<!-- wp:html -->', fields.html.trim(), '', script, '', style, '<!-- /wp:html -->'].join('\r\n');
  assert.equal(matchesYearArchiveDoorway(reordered, fields), true);
  assert.equal(binding(candidate, 'publish', { content: { raw: reordered } }).doorwaySha256, binding(candidate).doorwaySha256);
  const executableOnly = ['<!-- wp:html -->', fields.html.trim(), '<style>', fields.css.trim(), '</style>',
    '<script>', fields.javascript.trim(), '</script>', '<!-- /wp:html -->'].join('\n');
  for (const raw of [executableOnly, canonical.replace('data-wp-block-html="css"', 'data-wp-block-html="js"'),
    canonical.replace(fields.css.trim(), 'body { display:none }'), canonical.replace(style, ''),
    canonical.replace('<!-- /wp:html -->', style + '\n<!-- /wp:html -->'),
    canonical.replace('<!-- /wp:html -->', '<p>Unexpected neighboring content</p>\n<!-- /wp:html -->')]) {
    assert.equal(matchesYearArchiveDoorway(raw, fields), false);
    assert.throws(() => binding(candidate, 'publish', { content: { raw } }), { code: 'YEAR_ARCHIVE_DOORWAY_CHANGED' });
  }
});

test("registers the successor archive after rollover without changing catalog members, old routes or old-format commands", async () => {
  const value = populatedInputs(), candidate = await build(value), projected = rolled(value);
  const action = publicCommand(candidate);
  const result = command(projected, action.operation, action.payload);
  assert.deepEqual(result.source.data.explorations.slice(0, -1), value.hubSource.data.explorations);
  assert.deepEqual(result.source.data.twwl, value.hubSource.data.twwl);
  assert.deepEqual(result.routes.routes.slice(0, -2), value.registry.routes);
  assert.deepEqual(result.source.data.composition.previousYears.at(-1), { id: "hub-archive:" + year, schoolYear: year, state: "published", routeRef: "hrv-route:archive-" + year });
  assert.equal(result.source.data.composition.currentSchoolYear, "2027-2028");
  assert.deepEqual(result.source.data.composition.pastExplorationIds, []);
  assert.deepEqual(result.source.data.composition.pastTwwlIds, []);
  assert.equal(result.source.data.composition.currentTwwl.state, "coming-soon");
  const olderControl = structuredClone(control); olderControl.commands.publishArchive.payloadFields = ["archiveId", "schoolYear", "routeRef"];
  assert.throws(() => command(projected, action.operation, action.payload, olderControl), { code: "HUB_ARCHIVE_ROUTE_UNSUPPORTED" });
  const noRegistration = { archiveId: "hub-archive:2025-2026", schoolYear: "2025-2026", routeRef: "hrv-route:archive-2025-2026" };
  assert.deepEqual(command(result, "hub.publish-archive", noRegistration, olderControl), result);
});

test("route registration rejects stale source and path, numeric identity, year and protected-Page collisions", async () => {
  const candidate = await build(), action = publicCommand(candidate), projected = rolled(inputs());
  const expected = documentRevisions(projected.source, projected.routes), stale = structuredClone(projected);
  stale.source.data.explorations[0].summary += " changed";
  assert.throws(() => command(stale, action.operation, action.payload, control, expected), { code: "HUB_TRANSACTION_STALE" });
  for (const patch of [{ slug: "archive-2027-2028" }, { path: "/hub/other/" }, { wordpressParentPageId: 2627 }, { wordpressPageId: 2589 }, { wordpressPageId: 2691 }, { kind: "exploration" }, { state: "unpublished" }])
    assert.throws(() => command(projected, action.operation, { ...action.payload, route: { ...action.payload.route, ...patch } }), { code: "HUB_ARCHIVE_ROUTE_INVALID" });
  const occupied = structuredClone(projected);
  occupied.routes.routes.push({ ...action.payload.route, ref: "hrv-route:occupied-year", wordpressPageId: 9800 });
  assert.throws(() => command(occupied, action.operation, action.payload), { code: "HUB_ARCHIVE_ROUTE_COLLISION" });
  assert.throws(() => command(projected, action.operation, { ...action.payload, route: { ...action.payload.route, wordpressPageId: 2463 } }), { code: "HUB_ROUTE_PAGE_ID_MISMATCH" });
  await assert.rejects(build(inputs(), nativePage({ id: 2463 })), { code: "YEAR_ARCHIVE_ROUTE_COLLISION" });
});

test("stores deterministic public packages separately from private review inputs and rejects modified bytes", async () => {
  const folder = await mkdtemp(join(tmpdir(), "hrv-public-archive-"));
  try {
    const first = await build(), second = await build();
    assert.deepEqual(first.publication, second.publication); assert.deepEqual([...first.files], [...second.files]);
    const location = await writeYearArchivePublicationPackage(first, folder);
    assert.equal(await writeYearArchivePublicationPackage(second, folder), location);
    assert.equal((await verifyYearArchivePublicationPackage(location)).status, "prepared-not-installed");
    assert.ok([...first.files.keys()].every(path => !path.includes("input") && !path.includes("frozen")));
    const artifact = first.publication.artifacts.style;
    await writeFile(join(location, "delivery", artifact.path), "changed");
    await assert.rejects(verifyYearArchivePublicationPackage(location), { code: "YEAR_ARCHIVE_DELIVERY_CHANGED" });
    await assert.rejects(writeYearArchivePublicationPackage(first, folder), { code: "YEAR_ARCHIVE_IMMUTABLE_CONFLICT" });
  } finally { await rm(folder, { recursive: true, force: true }); }
});

function hostDom(candidate, url = site + path, number = pageId) {
  return new JSDOM(`<html style="font-size:10px"><head></head><body class="page-id-${number}"><nav id="site-nav">School navigation</nav><div id="content" class="site-content"><main id="main"><article><header class="entry-header">Native title</header><div class="entry-content">${candidate.installation.doorway.html}</div><footer class="entry-footer">Native footer</footer></article></main></div><aside id="neighbor">Neighboring content</aside></body></html>`, { url });
}
const digest = bytes => webcrypto.subtle.digest("SHA-256", bytes);
test("public rendering reuses the complete v2 collection, scopes host changes and restores the native fallback", async () => {
  const candidate = await build(populatedInputs()), dom = hostDom(candidate);
  try {
    const doc = dom.window.document, root = doc.getElementById("hrv-year-archive-" + year);
    const original = doc.body.innerHTML;
    for (const role of ["style", "host"]) { const style = doc.createElement("style"); style.textContent = candidate.files.get(candidate.publication.artifacts[role].path); doc.head.append(style); }
    const mount = createNativeYearArchiveRuntime({ mountYearArchive, validateYearArchivePreview });
    const controller = await mount(root, candidate.publication, { digest });
    assert.equal(root.querySelectorAll("article").length, 5);
    assert.equal(root.querySelector(".year-archive-review"), null);
    assert.equal(doc.getElementById("site-nav").hasAttribute("data-hrv-year-archive-hidden"), false);
    assert.equal(doc.getElementById("neighbor").hasAttribute("data-hrv-year-archive-host"), false);
    assert.equal(dom.window.getComputedStyle(doc.documentElement).fontSize, "10px");
    assert.equal(dom.window.getComputedStyle(root).fontSize, "16px");
    assert.equal(dom.window.getComputedStyle(root.querySelector(".year-archive-summary")).fontSize, "14.4px");
    assert.equal(dom.window.getComputedStyle(root.querySelector("input")).fontSize, "13.6px");
    assert.equal(dom.window.getComputedStyle(root.querySelector("button")).fontSize, "12.8px");
    assert.equal(doc.querySelector(".entry-header").getAttribute("data-hrv-year-archive-hidden"), year);
    const search = root.querySelector("input"); search.value = "unseen"; search.dispatchEvent(new dom.window.Event("input"));
    assert.equal(root.querySelector('[role="status"]').textContent, "1 of 5 memories");
    assert.equal(await mount(root, candidate.publication, { digest }), controller);
    controller.destroy(); assert.equal(doc.body.innerHTML, original);
  } finally { dom.window.close(); }
});

test("public renderer rejects wrong native identity and content while private preview remains private", async () => {
  const candidate = await build(), mount = createNativeYearArchiveRuntime({ mountYearArchive, validateYearArchivePreview });
  for (const [url, number] of [[site + path, 2627], [site + "/hub/", pageId], ["https://other.example" + path, pageId]]) {
    const dom = hostDom(candidate, url, number);
    try { const root = dom.window.document.getElementById("hrv-year-archive-" + year), before = root.innerHTML;
      await assert.rejects(mount(root, candidate.publication, { digest })); assert.equal(root.innerHTML, before); }
    finally { dom.window.close(); }
  }
  const reserved = structuredClone(candidate.publication); reserved.host.pageId = 2691;
  const { id: _priorId, ...payload } = reserved; reserved.id = 'sha256:' + sha256Text(canonicalJson(payload));
  const helperDom = hostDom(candidate, site + path, 2691);
  try { await assert.rejects(mount(helperDom.window.document.getElementById('hrv-year-archive-' + year), reserved, { digest })); }
  finally { helperDom.window.close(); }
  const dom = hostDom(candidate, site + "/?page_id=" + pageId + "&preview=true");
  try {
    const root = dom.window.document.getElementById("hrv-year-archive-" + year), controller = await mount(root, candidate.publication, { digest });
    controller.destroy(); const privateController = await mountYearArchive(root, candidate.publication.runtime, { digest });
    assert.match(root.querySelector(".year-archive-review").textContent, /Private archive preview/); privateController.destroy();
  } finally { dom.window.close(); }
});

async function bootstrap(candidate, fault, nativeId = pageId) {
  const dom = hostDom(candidate, site + path, nativeId), doc = dom.window.document, root = doc.getElementById("hrv-year-archive-" + year);
  const tag = doc.createElement("script"), artifact = candidate.publication.artifacts.bootstrap;
  tag.src = artifact.url; tag.integrity = "sha256-" + Buffer.from(artifact.sha256, "hex").toString("base64");
  Object.assign(tag.dataset, { yearArchive: year, nativePageId: String(nativeId), publicationUrl: candidate.reference.url, publicationSha256: candidate.reference.sha256 });
  Object.defineProperty(doc, "currentScript", { get: () => tag });
  const requests = [];
  const fetcher = async address => {
    requests.push(address);
    const relative = address.slice(YEAR_ARCHIVE_PUBLIC_BASE.length), descriptor = [...Object.values(candidate.publication.artifacts), { ...candidate.reference, mediaType: "application/json" }].find(item => item.path === relative);
    assert.ok(descriptor, "Only exact immutable package files may be fetched");
    const text = fault && descriptor === candidate.publication.artifacts.script ? "wrong renderer bytes" : candidate.files.get(relative);
    return new Response(text, { headers: { "content-type": descriptor.mediaType } });
  };
  class ModuleBlob { constructor(parts) { this.text = parts.join(""); } }
  class ModuleURL extends URL { static createObjectURL(blob) { return "data:text/javascript;base64," + Buffer.from(blob.text).toString("base64"); } static revokeObjectURL() {} }
  const context = vm.createContext({ document: doc, window: dom.window, fetch: fetcher, crypto: webcrypto, URL: ModuleURL,
    Blob: ModuleBlob, TextEncoder, TextDecoder, AbortSignal, btoa });
  const run = vm.compileFunction(await read("apps/classroom-explorations-archive-v2/src/public-bootstrap.js"), [],
    { parsingContext: context, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  run();
  for (let i = 0; root.dataset.archiveLoading && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(root.dataset.archiveLoading, undefined, "Bootstrap must finish or fail closed within the test bound");
  return { dom, root, requests, run };
}
test("the exact public bootstrap verifies immutable bytes before rendering and preserves fallback on mismatch", async () => {
  const candidate = await build(populatedInputs());
  const good = await bootstrap(candidate, false);
  try {
    assert.equal(good.root.dataset.nativeArchivePublication, candidate.publication.id);
    assert.equal(good.root.querySelectorAll("article").length, 5);
    assert.equal(good.dom.window.document.querySelectorAll("style[data-year-archive-style]").length, 2);
    assert.equal(good.requests.length, 4); good.run(); assert.equal(good.requests.length, 4);
  } finally { good.dom.window.close(); }
  const failed = await bootstrap(candidate, true);
  try {
    assert.equal(failed.root.dataset.nativeArchivePublication, undefined);
    assert.equal(failed.root.querySelectorAll("article").length, 0);
    assert.match(failed.root.textContent, /temporarily unavailable/);
    assert.equal(failed.dom.window.document.querySelectorAll("style[data-year-archive-style]").length, 0);
  } finally { failed.dom.window.close(); }
  const protectedHelper = await bootstrap(candidate, false, 2691);
  try {
    assert.equal(protectedHelper.requests.length, 0);
    assert.equal(protectedHelper.root.dataset.nativeArchivePublication, undefined);
    assert.match(protectedHelper.root.textContent, /temporarily unavailable/);
  } finally { protectedHelper.dom.window.close(); }
});
