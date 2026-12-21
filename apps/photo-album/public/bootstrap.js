(function bootstrapHughesRoomViewsPhotoAlbum() {
  "use strict";

  var script = document.currentScript;
  if (!script) return;

  var mountId = script.getAttribute("data-mount") || "hrv-photo-album";
  var mount = document.getElementById(mountId);
  if (!mount || mount.getAttribute("data-hrv-bootstrap") === "started") return;
  mount.setAttribute("data-hrv-bootstrap", "started");

  var runtimeUrl = new URL(script.getAttribute("data-runtime") || "./assets/photo-album.js", script.src).href;
  var stylesheetUrl = new URL(script.getAttribute("data-stylesheet") || "./assets/photo-album.css", script.src).href;
  var manifestUrl = script.getAttribute("data-manifest") || "https://hrv-photo-album.drminty17.workers.dev/manifest.json";
  var layout = script.getAttribute("data-layout") === "contained" ? "contained" : "viewport";

  // Overlap the first public read with the runtime and stylesheet downloads.
  // Only the runtime may validate the response and select photo URLs.
  var started = performance.now();
  var controller = new AbortController();
  var timeout = setTimeout(function () { controller.abort(); }, 12000);
  var first = fetch(manifestUrl, {
    credentials: "omit",
    cache: "no-store",
    priority: "high",
    headers: { Accept: "application/json" },
    signal: controller.signal
  }).catch(function () { return null; });

  // Independent reads on an album deep link. Each group requires its own
  // current signed publication and membership checks in the public reader.
  // No IDs from an earlier visit, stored photos or persistent URL hints.
  function startGrid() {
    if (manifestUrl !== "https://hrv-photo-album.drminty17.workers.dev/manifest.json" ||
        layout !== "viewport" || document.hidden || typeof window === "undefined" ||
        !window.IntersectionObserver || !window.URL.createObjectURL) return;
    var route = /^#hrv-photo-album\/album\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(window.location.hash);
    var net = window.navigator.connection;
    if (!route || window.navigator.onLine === false || (net && (net.saveData || net.metered ||
        net.type === "cellular" || (net.effectiveType && net.effectiveType !== "4g") || net.downlink < 3))) return;

    // A sizing hint only. PhotoGrid still measures the actual device pixels
    // before accepting a particular width, including zoom and retina layouts.
    var w = window.innerWidth;
    var columns = w > 1320 ? 5 : w > 1040 ? 4 : w > 840 ? 3 : w > 350 ? 2 : 1;
    var css = (Math.min(w - 36, 1480) - 40 - (columns - 1) * Math.min(7, w * 0.0042)) / columns;
    var pixels = css * Math.max(1, window.devicePixelRatio || 1) *
      Math.max(1, (window.visualViewport && window.visualViewport.scale) || 1);
    if (pixels > 576 || css <= 0) return;
    var width = pixels <= 288 ? 288 : 576;
    var groupCount = Math.min(3, Math.max(1, Math.ceil(columns *
      Math.ceil(Math.max(1, window.innerHeight - 320) / (css * 0.75)) / 5)));
    if (width === 576) groupCount = Math.min(groupCount, 2);
    var cancel = new AbortController();
    var groups = [];
    var deadline = setTimeout(dispose, 2000);
    function dispose() {
      clearTimeout(deadline);
      cancel.abort();
      groups.length = 0;
    }
    async function group(offset) {
      var target = manifestUrl + "?open=" + route[1] + "&tile=" + width + "&start=" + offset;
      var response = await fetch(target, {
        credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
        headers: { Accept: "application/json" }, signal: cancel.signal, priority: offset ? "auto" : "high"
      });
      if (response.url !== target || !response.ok || response.headers.get("Cache-Control") !== "private, no-store" ||
          !/^application\/json(?:;|$)/i.test(response.headers.get("Content-Type") || "") ||
          Number(response.headers.get("Content-Length")) > 2250000) {
        await response.body?.cancel();
        return null;
      }
      return response.json();
    }
    for (var i = 0; i < groupCount; i++) groups.push(group(5 * i).catch(function () { return null; }));
    return { albumId: route[1], width: width, groups: groups, digest: "", signal: cancel.signal, dispose: dispose,
      fresh: function () { return !cancel.signal.aborted && performance.now() - started <= 2000; } };
  }

  async function initialFetch(url, options) {
    // A delayed script or a failed connection must get a fresh read.
    if (url !== manifestUrl || performance.now() - started > 2000) {
      if (early) early.dispose();
      clearTimeout(timeout);
      controller.abort();
      return fetch(url, options);
    }
    // Keep the runtime's own timeout in effect while it reads the body.
    options.signal.addEventListener("abort", function () { controller.abort(); }, { once: true });
    var response = await first;
    clearTimeout(timeout);
    if (early) {
      var tag = response && response.ok && response.url === manifestUrl && !response.redirected &&
        response.headers.get("Cache-Control") === "private, no-store" && response.headers.get("ETag");
      // Cloudflare may mark the same release digest weak when compressing
      // the JSON for transport. The reader checks the signed release bytes.
      var version = tag && /^(?:W\/)?"([a-f0-9]{64})"$/.exec(tag);
      if (version) early.digest = version[1];
      else early.dispose();
    }
    if (!response) return fetch(url, options);
    return response;
  }

  if (!document.querySelector('link[data-hrv-photo-album-styles="' + stylesheetUrl + '"]')) {
    var stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = stylesheetUrl;
    stylesheet.setAttribute("data-hrv-photo-album-styles", stylesheetUrl);
    document.head.appendChild(stylesheet);
  }

  var runtimeTask = import(runtimeUrl);
  var early;
  try { early = startGrid(); } catch (_) { /* Optional. Use the ordinary protected grid. */ }
  runtimeTask
    .then(function mountRuntime(runtime) {
      if (typeof runtime.mountPhotoAlbum !== "function") throw new Error("Photo Album runtime export is missing.");
      return runtime.mountPhotoAlbum(mount, {
        manifestUrl: manifestUrl, layout: layout, initialFetch: initialFetch, openingGrid: early
      }).ready;
    })
    .catch(function preserveFallback() {
      clearTimeout(timeout);
      if (early) early.dispose();
      controller.abort();
      mount.setAttribute("data-hrv-bootstrap", "failed");
      mount.setAttribute("role", "status");
      mount.textContent = "The Photo Album is temporarily unavailable. Please try again soon.";
    });
})();
