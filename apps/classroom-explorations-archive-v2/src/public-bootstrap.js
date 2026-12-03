(function () {
  "use strict";
  const script = document.currentScript, base = "https://cdn.nlightlabs.com/hrv/classroom-year-archives/";
  if (!script) return;
  const year = script.dataset.yearArchive, pageId = Number(script.dataset.nativePageId);
  const root = document.getElementById("hrv-year-archive-" + year), expected = script.dataset.publicationSha256, url = script.dataset.publicationUrl;
  const nativePath = "/hub/archive-" + year + "/", location = new URL(window.location.href);
  const preview = location.pathname === "/" && location.searchParams.get("page_id") === String(pageId) && location.searchParams.get("preview") === "true";
  if (!root || root.dataset.archiveLoading || root.dataset.nativeArchivePublication || !/^\d{4}-\d{4}$/.test(year) ||
      !Number.isSafeInteger(pageId) || [17, 2589, 2627, 2680, 2689, 2691].includes(pageId) ||
      location.origin !== "https://rmhughes.edublogs.org" || (location.pathname !== nativePath && !preview) ||
      !document.body.classList.contains("page-id-" + pageId) || !/^[a-f0-9]{64}$/.test(expected) ||
      typeof url !== "string" || !url.startsWith(base) || !/^publications\/[a-f0-9]{64}\/publication\.json$/.test(url.slice(base.length))) return;
  root.dataset.archiveLoading = "true";
  const fallback = [...root.childNodes].map(node => node.cloneNode(true)), styles = [];
  let moduleUrl, controller;
  const check = value => { if (!value) throw new Error("Archive delivery did not match its immutable publication."); };
  async function verified(address, sha, maximum, mediaType, exactSize) {
    const response = await fetch(address, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(12000) });
    check(response.ok && response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === mediaType);
    const reader = response.body.getReader(), chunks = []; let size = 0;
    try {
      for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > maximum) { await reader.cancel(); throw new Error("Archive artifact exceeds its bound."); } chunks.push(part.value); }
    } finally { reader.releaseLock(); }
    check(size > 0 && (exactSize === undefined || size === exactSize));
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const actual = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(byte => byte.toString(16).padStart(2, "0")).join("");
    check(actual === sha); return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  }
  (async () => {
    const publication = JSON.parse(await verified(url, expected, 2_000_000, "application/json"));
    check(publication.schemaVersion === "hrv-year-archive-publication/1.0.0" && publication.id === "sha256:" + url.slice(base.length).split("/")[1] &&
      publication.host.pageId === pageId && publication.runtime.page.schoolYear === year);
    const entries = { bootstrap: ["bootstrap.js", "application/javascript"], script: ["runtime.js", "application/javascript"], style: ["archive.css", "text/css"], host: ["host-compat.css", "text/css"] };
    check(Object.keys(publication.artifacts).sort().join() === Object.keys(entries).sort().join());
    for (const [role, [name, mediaType]] of Object.entries(entries)) {
      const item = publication.artifacts[role];
      check(/^[a-f0-9]{64}$/.test(item.sha256) && item.path === `artifacts/${item.sha256}/${name}` && item.url === base + item.path &&
        item.mediaType === mediaType && Number.isSafeInteger(item.bytes) && item.bytes > 0 && item.bytes <= 2_000_000);
    }
    const bootstrap = publication.artifacts.bootstrap;
    check(script.src === bootstrap.url && script.integrity === "sha256-" + btoa(String.fromCharCode(...bootstrap.sha256.match(/../g).map(byte => Number.parseInt(byte, 16)))));
    const files = await Promise.all(["script", "style", "host"].map(role => {
      const item = publication.artifacts[role]; return verified(item.url, item.sha256, 2_000_000, item.mediaType, item.bytes);
    }));
    moduleUrl = URL.createObjectURL(new Blob([files[0]], { type: "application/javascript" }));
    const runtime = await import(moduleUrl);
    for (const css of files.slice(1)) { const style = document.createElement("style"); style.dataset.yearArchiveStyle = year; style.textContent = css; document.head.appendChild(style); styles.push(style); }
    controller = await runtime.mountNativeYearArchive(root, publication, { expectedPublicationId: publication.id });
    delete root.dataset.archiveLoading;
  })().catch(() => {
    controller?.destroy(); styles.forEach(style => style.remove()); root.replaceChildren(...fallback); delete root.dataset.archiveLoading;
  }).finally(() => { if (moduleUrl) URL.revokeObjectURL(moduleUrl); });
})();
