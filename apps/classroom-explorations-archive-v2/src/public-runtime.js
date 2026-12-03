/** The builder combines this factory with the unchanged private v2 renderer. */
export function createNativeYearArchiveRuntime({ mountYearArchive, validateYearArchivePreview }) {
  const mounted = new WeakMap(), site = "https://rmhughes.edublogs.org";
  const canonical = value => Array.isArray(value) ? "[" + value.map(canonical).join(",") + "]" :
    value && typeof value === "object" ? "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}" : JSON.stringify(value);
  const check = condition => { if (!condition) throw new Error("This native archive does not match its verified publication."); };
  const hash = async (value, digest) => [...new Uint8Array(await digest(new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return async function mountNativeYearArchive(root, publication, options = {}) {
    const digest = options.digest ?? (bytes => globalThis.crypto.subtle.digest("SHA-256", bytes));
    check(publication?.schemaVersion === "hrv-year-archive-publication/1.0.0" && publication.compiler === "classroom-year-archive-public/1.0.0");
    const { id, ...payload } = publication;
    check(id === "sha256:" + await hash(canonical(payload), digest) && (!options.expectedPublicationId || options.expectedPublicationId === id));
    const manifest = await validateYearArchivePreview(publication.runtime, digest), host = publication.host, year = manifest.page.schoolYear;
    check(publication.sourceSnapshotId === manifest.sourceSnapshotId && Number.isSafeInteger(host?.pageId) && host.pageId > 0 &&
      ![17, 2589, 2627, 2680, 2689, 2691].includes(host.pageId) && host.type === "page" && host.parent === 17 &&
      host.slug === "archive-" + year && host.path === "/hub/archive-" + year + "/" && host.url === site + host.path && host.template === "page_fullwidth.php");
    const doc = root.ownerDocument, location = new URL(doc.location.href), preview = location.pathname === "/" &&
      location.searchParams.get("page_id") === String(host.pageId) && location.searchParams.get("preview") === "true";
    check(root.id === "hrv-year-archive-" + year && location.origin === site && (location.pathname === host.path || preview) && doc.body.classList.contains("page-id-" + host.pageId));
    const previous = mounted.get(root);
    if (previous) { check(previous.publicationId === id); return previous; }
    const fallback = [...root.childNodes].map(node => node.cloneNode(true)), restorations = [];
    function mark(element, name, value) {
      const before = element.getAttribute(name);
      if (name === "data-hrv-year-archive-host") check(before === null || before === year);
      element.setAttribute(name, value);
      restorations.push(() => before === null ? element.removeAttribute(name) : element.setAttribute(name, before));
    }
    const oldStyle = root.getAttribute("style"), oldClass = root.getAttribute("class"), oldPage = root.getAttribute("data-hrv-page"), oldSnapshot = root.getAttribute("data-archive-snapshot");
    const resize = () => root.style.setProperty("--hrv-year-viewport", (doc.documentElement.clientWidth || doc.defaultView.innerWidth) + "px");
    let controller;
    const restore = () => {
      doc.defaultView.removeEventListener("resize", resize);
      controller?.destroy(); restorations.reverse().forEach(undo => undo());
      for (const [name, value] of [["style", oldStyle], ["class", oldClass], ["data-hrv-page", oldPage], ["data-archive-snapshot", oldSnapshot]])
        value === null ? root.removeAttribute(name) : root.setAttribute(name, value);
      root.replaceChildren(...fallback.map(node => node.cloneNode(true))); mounted.delete(root);
    };
    try {
      controller = await mountYearArchive(root, manifest, { digest });
      root.querySelector(".year-archive-review")?.remove();
      root.classList.add("hrv-year-archive-native");
      mark(root, "data-native-archive-publication", id);
      for (let element = root.parentElement; element && element !== doc.body; element = element.parentElement)
        if (element.matches(".site-content,#content,.content-area,#primary,.site-main,#main,.entry-content,article")) mark(element, "data-hrv-year-archive-host", year);
      const article = root.closest("article");
      for (const element of article?.querySelectorAll(":scope > .entry-header,:scope > .entry-footer") ?? []) mark(element, "data-hrv-year-archive-hidden", year);
      resize(); doc.defaultView.addEventListener("resize", resize);
      const result = { publicationId: id, manifest, destroy: restore }; mounted.set(root, result); return result;
    } catch (error) { restore(); throw error; }
  };
}
