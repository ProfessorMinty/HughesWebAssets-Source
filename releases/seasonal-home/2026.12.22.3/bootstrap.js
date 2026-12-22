(function seasonalHome() {
  "use strict";
  const release = "2026.12.22.3";
  const script = document.currentScript;
  const mount = document.getElementById("hrv-seasonal-home");
  if (!(script instanceof HTMLScriptElement) || !script.src || !mount ||
      mount.hasAttribute("data-hrv-home-ready")) return;

  // The service selects one public scene in school time. Never infer a season
  // from family devices or request another picture if this response is bad.
  const service = "https://hrv-seasonal-home.drminty17.workers.dev";
  /** @type {RequestInit} */
  const fetchOptions = {
    credentials: "omit", mode: "cors", cache: "no-store", redirect: "error",
    referrerPolicy: "no-referrer"
  };
  const inRange = (value, min, max) =>
    Number.isFinite(value) && value >= min && value <= max;
  
  function validFrame(p) {
    return p && inRange(p.x, 0, 100) && inRange(p.y, 0, 100)
      && inRange(p.zoom, 100, 300) && [0, 90, 180, 270].includes(p.turn)
      && typeof p.flip === "boolean" && typeof p.whole === "boolean";
  }
  
  function validScene(scene) {
    if (!scene || scene.version !== 1 || typeof scene.custom !== "boolean"
      || !["spring", "summer", "fall", "winter"].includes(scene.season)
      || typeof scene.nextChange !== "string" || !Number.isFinite(Date.parse(scene.nextChange))
      || !Number.isInteger(scene.width) || !Number.isInteger(scene.height)
      || !inRange(scene.width, 1, 2400) || !inRange(scene.height, 1, 2000)
      || !validFrame(scene.frames?.desktop) || !validFrame(scene.frames?.mobile)
      || typeof scene.large !== "string" || typeof scene.small !== "string") return false;
    const prefix = service + "/v1/art/";
    const hash = scene.large.slice(prefix.length, prefix.length + 64);
    const suffix = scene.custom ? ".jpg" : ".webp";
    return /^[0-9a-f]{64}$/.test(hash)
      && scene.large === prefix + hash + "/large" + suffix
      && scene.small === prefix + hash + "/small" + suffix;
  }
  
  function framePicture(hero, scene, tall) {
    const mat = hero.querySelector(".hrv-mat");
    mat.hidden = !scene.custom;
    hero.toggleAttribute("data-custom", scene.custom);
    if (!scene.custom) return;
    const p = tall ? scene.frames.mobile : scene.frames.desktop;
    const ratio = scene.width / scene.height;
    const properties = {
      "--frame-zoom": p.zoom / 100, "--frame-x": p.x + "%", "--frame-y": p.y + "%",
      "--frame-rot": p.turn + "deg", "--frame-scale-x": p.flip ? -1 : 1,
      "--frame-ratio": p.turn % 180 ? 1 / ratio : ratio, "--side": p.turn % 180 ? 1 : 0,
      "--whole": p.whole ? 1 : 0, "--frame-backdrop": p.whole ? "block" : "none"
    };
    for (const [key, value] of Object.entries(properties)) mat.style.setProperty(key, value);
  }
  
  function variant(hero, scene, tall) {
    if (!scene.custom) return scene.large;
    const p = tall ? scene.frames.mobile : scene.frames.desktop;
    const ratio = p.turn % 180 ? scene.height / scene.width : scene.width / scene.height;
    const extent = (p.whole ? Math.min : Math.max)(hero.clientWidth, hero.clientHeight * ratio);
    const pixels = Math.max(extent, extent / ratio) * (window.devicePixelRatio || 1) * p.zoom / 100;
    return pixels > 0 && pixels <= 1080 ? scene.small : scene.large;
  }
  
  async function loadArt(url, signal) {
    const response = await fetch(url, { ...fetchOptions, signal });
    const allowedType = url.endsWith(".jpg") ? "image/jpeg" : "image/webp";
    if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== allowedType)
      throw Error("Invalid scene art");
    const blob = await response.blob();
    if (!blob.size || blob.size > 12 * 1024 * 1024) throw Error("Invalid artwork size");
    const local = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = local;
      await image.decode();
      if (signal.aborted || !image.naturalWidth || !image.naturalHeight) throw Error("No picture");
      return local;
    } catch (error) {
      URL.revokeObjectURL(local);
      throw error;
    }
  }
  
  function followSelection(hero, lifetime) {
    const tall = window.matchMedia("(max-aspect-ratio:1/1)");
    let last, request, poll, resize, failures = 0;
    const unavailable = () => lifetime.aborted || document.hidden || !hero.isConnected;
    function release() {
      if (last) URL.revokeObjectURL(last.local);
      last = undefined;
      hero.style.removeProperty("--scene");
      hero.removeAttribute("data-custom");
      hero.removeAttribute("data-season");
      hero.querySelector(".hrv-mat").hidden = true;
    }
    function suspend() {
      clearTimeout(poll);
      clearTimeout(resize);
      request?.abort();
      request = undefined;
    }
    async function refresh() {
      if (unavailable() || request) return;
      clearTimeout(poll);
      const job = new AbortController();
      request = job;
      const timeout = setTimeout(() => job.abort(), 15000);
      let delay = 60000;
      try {
        const response = await fetch(service + "/v1/scene", { ...fetchOptions, signal: job.signal });
        if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "application/json")
          throw Error("Scene unavailable");
        const scene = await response.json();
        if (!validScene(scene)) throw Error("Invalid scene");
        if (unavailable() || job.signal.aborted) return;
        // Once the service confirms a switch, stop showing the previous picture.
        if (last && last.scene.large !== scene.large) release();
        const url = variant(hero, scene, tall.matches);
        if (!last || (url !== last.url && url === scene.large)) {
          const local = await loadArt(url, job.signal);
          if (unavailable() || job.signal.aborted) {
            URL.revokeObjectURL(local);
            return;
          }
          if (last) URL.revokeObjectURL(last.local);
          last = { scene, url, local };
          hero.style.setProperty("--scene", 'url("' + local + '")');
        }
        last.scene = scene;
        framePicture(hero, scene, tall.matches);
        hero.dataset.season = scene.season;
        hero.dataset.scene = "ready";
        failures = 0;
        // Prefer the service clock if available. Retry at the boundary even if
        // the foreground interval would otherwise keep last season visible.
        const serverTime = Date.parse(response.headers.get("date"));
        const now = Number.isFinite(serverTime) ? serverTime : Date.now();
        const remaining = Date.parse(scene.nextChange) - now;
        if (remaining > 0) delay = Math.min(delay, remaining + 250);
        else if (remaining > -60000) delay = 1000;
      } catch {
        if (job !== request) return;
        hero.dataset.scene = last ? "retained" : "unavailable";
        delay = Math.min(60000, 3000 * 2 ** Math.min(5, failures++));
      } finally {
        clearTimeout(timeout);
        if (job === request) {
          request = undefined;
          if (!unavailable()) poll = setTimeout(refresh, delay);
        }
      }
    }
    function reframe() {
      if (!last) return;
      framePicture(hero, last.scene, tall.matches);
      clearTimeout(resize);
      if (last.url !== last.scene.large && variant(hero, last.scene, tall.matches) === last.scene.large)
        resize = setTimeout(refresh, 150);
    }
    const options = { signal: lifetime };
    tall.addEventListener("change", reframe, options);
    window.addEventListener("resize", reframe, options);
    window.addEventListener("pagehide", suspend, options);
    window.addEventListener("pageshow", e => { if (e.persisted) refresh(); }, options);
    window.addEventListener("online", refresh, options);
    document.addEventListener("visibilitychange", () => document.hidden ? suspend() : refresh(), options);
    lifetime.addEventListener("abort", () => { suspend(); release(); }, { once: true });
    refresh();
  }
  // site-shell 2026.08.15.1 tries to clear a 520px masthead at +700ms.
  // While its automatic movement is pending, the *only* vertical snap target
  // is a one-pixel point at the beginning of the Home canvas. Never rewrite
  // URLs, intercept scrollTo, or change any visitor's history/restored scroll.
  function protectArrival(mount, lifetime) {
    const entry = performance.getEntriesByType?.("navigation")[0];
    if (location.hash || window.scrollY > 40 ||
        (entry && "type" in entry && entry.type === "back_forward")) return;
    const root = document.documentElement;
    let timer;
    const guard = new AbortController();
    const stop = () => {
      guard.abort();
      clearTimeout(timer);
      observer.disconnect();
      root.removeAttribute("data-hrv-home-arrival");
    };
    function armed() {
      if (root.dataset.hrvSiteShell !== "2026.08.15.1") return;
      observer.disconnect();
      root.setAttribute("data-hrv-home-arrival", "");
      const start = () => { timer = setTimeout(stop, 1350); };
      if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", start, { once: true, signal: guard.signal });
      else start();
    }
    const observer = new MutationObserver(armed);
    observer.observe(root, { attributes: true, attributeFilter: ["data-hrv-site-shell"] });
    for (const name of ["wheel", "touchstart", "pointerdown", "keydown", "hashchange", "pagehide"])
      window.addEventListener(name, stop, { signal: guard.signal, passive: true, capture: true });
    lifetime.addEventListener("abort", stop, { once: true });
    armed();
  }
  
  function watchPortalMenus(masthead, destinations, lifetime) {
    const attr = "data-hrv-home-collapse";
    const collapsed = new Set();
    function duplicates(nav, mobile = false) {
      if (!nav || nav.querySelector('button,input,select,textarea,summary,[role="switch"],[role="button"]:not(a),[role="link"]:not(a),[tabindex]:not(a):not([tabindex="-1"])'))
        return false;
      // Amadeus inserts this empty anchor to open SlickNav. Other "#" links
      // may be real controls and must keep their menu available.
      const toggle = mobile && nav.querySelector(':scope > .slicknav_menu > a.slicknav_btn[href="#"]');
      const links = [...nav.querySelectorAll("a")].filter(a => a !== toggle || a.textContent.trim());
      return links.length > 0 && links.every(link => destinations.has(link.href));
    }
    function sync() {
      const desktop = masthead.querySelector("#site-navigation");
      const mobile = masthead.querySelector(":scope > nav.mobile-nav");
      const wanted = new Set();
      if (duplicates(desktop)) {
        wanted.add(desktop);
        if (duplicates(mobile, true)) wanted.add(mobile);
      }
      for (const nav of collapsed) {
        if (wanted.has(nav)) continue;
        nav.removeAttribute(attr);
        collapsed.delete(nav);
      }
      for (const nav of wanted) {
        if (nav.hasAttribute(attr)) continue;
        nav.setAttribute(attr, "");
        collapsed.add(nav);
      }
    }
    const observer = new MutationObserver(sync);
    observer.observe(masthead, {
      childList: true, subtree: true, characterData: true,
      attributeFilter: ["href", "class", "role", "tabindex", "id"]
    });
    lifetime.addEventListener("abort", () => {
      observer.disconnect();
      for (const nav of collapsed) nav.removeAttribute(attr);
    }, { once: true });
    sync();
  }
  
  function fitHost(mount, shadow, lifetime) {
    const root = document.documentElement;
    const changed = [];
    const mark = (node, attr) => {
      if (!node || node.hasAttribute(attr)) return;
      node.setAttribute(attr, "");
      changed.push([node, attr]);
    };
    const hide = node => mark(node, "data-hrv-home-collapse");
    lifetime.addEventListener("abort", () => {
      for (const [node, attr] of changed) node.removeAttribute(attr);
      mount.style.removeProperty("--hrv-home-width");
      mount.style.removeProperty("--hrv-home-top");
    }, { once: true });
    const article = mount.closest("article");
    for (let el = mount.parentElement; el && el !== document.body; el = el.parentElement)
      mark(el, "data-hrv-home-container");
    hide(article?.querySelector(".entry-header"));
    hide(article?.querySelector(".entry-footer:empty"));
    const page = mount.closest("#page");
    const menu = page?.querySelector("#masthead #site-navigation");
    const destinations = new Set([...shadow.querySelectorAll(".portal")].map(a => a.href));
    destinations.add("https://rmhughes.edublogs.org/");
    // Only replace the actual duplicated menu. New links or global tools stay.
    if (menu) {
      const masthead = menu.closest("#masthead");
      watchPortalMenus(masthead, destinations, lifetime);
      hide(masthead.querySelector(".branding-wrapper"));
      hide(page.querySelector(".header-image"));
    }
    mark(root, "data-hrv-seasonal-home");
    mark(mount, "data-hrv-home-ready");
    function measure() {
      if (root.clientWidth)
        mount.style.setProperty("--hrv-home-width", root.clientWidth + "px");
      const top = Math.max(0, Math.round(mount.getBoundingClientRect().top + window.scrollY));
      mount.style.setProperty("--hrv-home-top", Math.min(top, window.innerHeight / 4) + "px");
    }
    measure();
    window.addEventListener("resize", measure, { signal: lifetime });
    if ("ResizeObserver" in window) {
      const sizes = new ResizeObserver(measure);
      sizes.observe(root);
      lifetime.addEventListener("abort", () => sizes.disconnect(), { once: true });
    }
    protectArrival(mount, lifetime);
  }
  function fitLowerEdge(mount, signal){
    // The loader can win the race with the parser on a warm visit.
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => fitLowerEdge(mount, signal), { once:true, signal });
      return;
    }
    const tail=mount.closest("#page")?.querySelector("#colophon.site-footer");
    const up=tail?.querySelector(".scrolltop");
    if (up && !up.textContent.trim() && !up.hasAttribute("aria-label")) {
      up.setAttribute("aria-label","Back to top");
      signal.addEventListener("abort",()=>up.removeAttribute("aria-label"),{once:true});
    }
    if (tail && typeof ResizeObserver!=="undefined") {
      const measure=()=>mount.style.setProperty("--hrv-footer-height",tail.offsetHeight+"px");
      const resize=new ResizeObserver(measure);
      resize.observe(tail);
      measure();
      signal.addEventListener("abort",()=>{
        resize.disconnect();
        mount.style.removeProperty("--hrv-footer-height");
      },{once:true});
    }
    const footer=mount.closest("article")?.querySelector(":scope > footer.entry-footer");
    const sidebar=mount.closest("#page")?.querySelector("#sidebar-footer");
    function flag(element, attr){
      if (element.hasAttribute(attr)) return;
      element.setAttribute(attr,"");
      signal.addEventListener("abort",()=>element.removeAttribute(attr),{once:true});
    }
    if (footer) {
      const edit=footer.querySelector(":scope > .edit-link > a.post-edit-link:only-child");
      const tool=document.querySelector("#wpadminbar #wp-admin-bar-edit a");
      if ((!footer.children.length && !footer.textContent.trim()) ||
          (edit && tool && edit.href===tool.href && footer.children.length===1 &&
           footer.textContent.trim()===edit.textContent.trim() && !footer.querySelector("button,input,img,svg"))) {
        flag(footer,"data-hrv-home-collapse");
      }
    }
    // Leave the global script and any actual widgets in place.
    if (sidebar?.querySelector("#block-61")) {
      const check=()=>{
        const widgets=sidebar.querySelectorAll("aside,.widget");
        const copy=sidebar.cloneNode(true);
        copy.querySelectorAll("script,style,link").forEach(el=>el.remove());
        if (widgets.length===1 && !copy.textContent.trim() &&
            !copy.querySelector("input,button,img,iframe,video,svg,a,[role=button]"))
          flag(sidebar,"data-hrv-shell-only");
        else sidebar.removeAttribute("data-hrv-shell-only");
      };
      check();
      const observer=new MutationObserver(check);
      observer.observe(sidebar,{childList:true,subtree:true,characterData:true});
      signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
    }
  }
  // Only the newest public post. A story can include its own artwork, ticker
  // and scripts, so *never* transplant its HTML into the page.
  const school = "https://rmhughes.edublogs.org";
  const latestURL = school + "/wp-json/wp/v2/posts?status=publish&per_page=1&orderby=date&order=desc&_fields=link,date,title,excerpt,content";
  const tidy = s => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069\uFEFF]/g, " ").replace(/\s+/g, " ").trim();
  
  function plainParts(html) {
    if (typeof html !== "string" || html.length > 1200000) return null;
    const template = document.createElement("template");
    template.innerHTML = html;
    const root = template.content;
    root.querySelectorAll('script,style,svg,noscript,template,iframe,object,embed,form,nav,button,video,audio,[hidden],[aria-hidden="true"],[inert],.screen-reader-text,.ds,.hrv-subtitle,[class*="ticker"],[class*="marquee"]').forEach(n => n.remove());
    root.querySelectorAll("br").forEach(n => n.replaceWith(" "));
    return root;
  }
  function teaser(content, excerpt) {
    const body = plainParts(content);
    const paragraphs = Array.from(body?.querySelectorAll("p") || [], n=>tidy(n.textContent))
      .filter(s=>s.length>=48 && !/^(?:https?:|#|\[)|(?:\p{Extended_Pictographic}.*){3}/u.test(s)).slice(0,3);
    const summary = tidy(plainParts(excerpt)?.textContent || "");
    const caption = tidy(body?.querySelector("figcaption")?.textContent || "");
    const candidates = [...paragraphs, summary, caption].filter(s=>s && !/^(?:https?:|#|\[)|(?:\p{Extended_Pictographic}.*){3}/u.test(s));
    for(const s of candidates){
      const sentence = s.match(/^.{37,117}?[.!?](?=\s|$)/u)?.[0];
      if(sentence)return sentence;
    }
    const first = candidates[0] || "";
    return first.length <= 118 ? first : first.slice(0,116).replace(/\s+\S*$/, "").trimEnd()+"…";
  }
  
  function postInfo(rows) {
    const post = rows?.[0];
    if (!Array.isArray(rows) || !post || typeof post.link!=="string" || !post.link.startsWith(school+"/") ||
        post.content?.protected || post.excerpt?.protected) return null;
    const dest = new URL(post.link);
    if (dest.origin!==school || dest.username || dest.password || dest.search || dest.hash || dest.pathname==="/" ||
       /^\/(?:wp-|feed\b|author\/|posts\/|xmlrpc)/i.test(dest.pathname) || /[\\\u0000-\u0020]/.test(post.link)) return null;
    const title = tidy(plainParts(post.title?.rendered)?.textContent || "");
    if (!title || /^protected:/i.test(title) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(post.date)) return null;
    const day = post.date.slice(0,10);
    const date = new Date(day+"T12:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day) return null;
    return {url:dest.href,title,day,label:new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(date),
      text:teaser(post.content?.rendered,post.excerpt?.rendered)};
  }
  
  function watchNews(root, lifetime) {
    const card=root.querySelector(".latest");
    let pending, timer;
    function display(info){
      card.dataset.post=info?"ready":"archive";
      card.href=info?.url || school+"/posts/";
      card.querySelector(".kicker").textContent=info?"Latest post":"Classroom News";
      const stamp=card.querySelector("time");
      stamp.hidden=!info;
      stamp.dateTime=info?.day || "";
      stamp.textContent=info?.label || "";
      card.querySelector("h2").textContent=info?.title || "Catch up on classroom news";
      card.querySelector(".excerpt").textContent=info?.text || "";
      card.querySelector(".read-label").textContent=info?"Read post":"View posts";
    }
    function suspend(){
      clearTimeout(timer);
      pending?.abort();
      pending=null;
    }
    async function refresh(){
      if (pending||lifetime.aborted||document.hidden) return;
      clearTimeout(timer);
      const job=pending=new AbortController();
      const timeout=setTimeout(()=>job.abort(),8500);
      let success=false;
      try {
        const response=await fetch(latestURL,{credentials:"omit",mode:"cors",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store",signal:job.signal});
        if (!response.ok || response.headers.get("content-type")?.split(";")[0]!=="application/json") throw Error("Feed unavailable");
        const post=postInfo(await response.json());
        if (pending!==job || job.signal.aborted) return;
        display(post);
        success=true;
      }catch{
        if (pending===job)display(null);
      }finally{
        clearTimeout(timeout);
        if (pending===job) {
          pending=null;
          if (!lifetime.aborted&&!document.hidden)timer=setTimeout(refresh,success?300000:45000);
        }
      }
    }
    const options={signal:lifetime};
    document.addEventListener("visibilitychange",()=>document.hidden?suspend():refresh(),options);
    window.addEventListener("pagehide",suspend,options);
    window.addEventListener("pageshow",e=>{if(e.persisted)refresh();},options);
    window.addEventListener("online",refresh,options);
    lifetime.addEventListener("abort",suspend,{once:true});
    refresh();
  }

  function validLocation(url) {
    const tail = "/releases/seasonal-home/" + release + "/bootstrap.js";
    if (url.search || url.hash || url.username || url.password) return false;
    if (url.origin === service) return url.pathname === tail;
    if (url.origin === "https://cdn.jsdelivr.net") {
      const match = /^\/gh\/ProfessorMinty\/HughesWebAssets-(?:Source|Testing)@[0-9a-f]{40}(\/.*)$/.exec(url.pathname);
      return match?.[1] === tail;
    }
    return url.origin === location.origin && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  }
  function setupDialog(shadow) {
    const about = shadow.getElementById("about");
    const story = shadow.getElementById("story");
    about.hidden = false;
    shadow.querySelector(".dot").hidden = false;
    if (typeof story.showModal !== "function") {
      // Keep About readable on older browsers with no native dialog.
      story.querySelector("form").remove();
      story.hidden = true;
      about.removeAttribute("aria-haspopup");
      about.setAttribute("aria-controls", story.id);
      about.setAttribute("aria-expanded", "false");
      about.addEventListener("click", () => {
        story.hidden = !story.hidden;
        story.toggleAttribute("open", !story.hidden);
        about.setAttribute("aria-expanded", String(!story.hidden));
      });
      return;
    }
    about.addEventListener("click", () => story.showModal());
    story.addEventListener("click", event => {
      if (event.target !== story) return;
      const r = story.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right ||
          event.clientY < r.top || event.clientY > r.bottom) story.close();
    });
    story.addEventListener("close", () => about.focus({ preventScroll: true }));
  }

  const url = new URL(script.src);
  if (!validLocation(url)) return;
  const fallback = [...mount.childNodes];
  const lifetime = new AbortController();
  const sheet = document.createElement("style");
  const view = document.createElement("div");
  function teardown() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    sheet.remove();
    if (view.parentNode === mount) mount.replaceChildren(...fallback);
  }

  try {
    const shadow = view.attachShadow({ mode: "open" });
    view.setAttribute("data-hrv-home-view", release);
    const styles = document.createElement("style");
    if (script.nonce) sheet.nonce = styles.nonce = script.nonce;
    sheet.textContent = "@font-face{font-family:HrvHomeViews;src:url('fonts/heading.woff2') format('woff2');font-weight:900;font-display:swap}\n@font-face{font-family:HrvHomeShelf;src:url('fonts/sub.woff2') format('woff2');font-weight:700;font-display:swap}\n@font-face{font-family:HrvHomeSchool;src:url('fonts/body.woff2') format('woff2');font-weight:700;font-display:swap}\n\n/* Only the ancestors of a live Home mount may escape the Amadeus gutters. */\nhtml[data-hrv-seasonal-home] body {\n  margin: 0 !important;\n  padding: 0 !important;\n}\nhtml[data-hrv-seasonal-home] [data-hrv-home-container],\nhtml[data-hrv-seasonal-home] #hrv-seasonal-home[data-hrv-home-ready] {\n  display: block !important;\n  float: none !important;\n  position: relative !important;\n  box-sizing: border-box !important;\n  width: 100% !important;\n  min-width: 0 !important;\n  max-width: none !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border: 0 !important;\n  box-shadow: none !important;\n  background: transparent !important;\n  transform: none !important;\n  overflow: visible !important;\n}\nhtml[data-hrv-seasonal-home] [data-hrv-home-collapse] {\n  display: none !important;\n}\nhtml[data-hrv-seasonal-home] #hrv-seasonal-home[data-hrv-home-ready] {\n  /* clientWidth excludes a classic scrollbar. The content column is centered. */\n  left: 50% !important;\n  margin-left: calc(var(--hrv-home-width, 100%) / -2) !important;\n  width: var(--hrv-home-width, 100%) !important;\n  overflow-x: clip !important;\n  text-align: initial !important;\n}\nhtml[data-hrv-seasonal-home] #hrv-seasonal-home > [data-hrv-home-view] {\n  display: block !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  max-width: none !important;\n  border: none !important;\n}\nhtml[data-hrv-seasonal-home][data-hrv-home-arrival] {\n  scroll-snap-type: y mandatory !important;\n}\nhtml[data-hrv-seasonal-home][data-hrv-home-arrival] #hrv-seasonal-home::before {\n  content: \"\" !important;\n  position: absolute !important;\n  inset: 0 auto auto 0 !important;\n  width: 1px !important;\n  height: 1px !important;\n  pointer-events: none !important;\n  scroll-snap-align: start !important;\n  scroll-margin-top: var(--hrv-home-top, 0px) !important;\n}\n\n/* Apply only after a successful mount. No changes to the shared site shell. */\nhtml[data-hrv-seasonal-home] body.custom-background{background:#173941!important}\n/* Keep Amadeus' floated sidebar column from narrowing the following footer. */\nhtml[data-hrv-seasonal-home] #sidebar-footer[data-hrv-shell-only] {display:flow-root!important;margin:0!important;padding:0!important;border:0!important;height:0!important;min-height:0!important;overflow:clip!important}\nhtml[data-hrv-seasonal-home] #colophon.site-footer {\n  display:flex;justify-content:center;align-items:center;gap:20px;\n  flex-wrap:wrap;position:relative;min-height:44px;\n  background:#173941;color:#d8e4e2;font:600 12px/1.45 HrvHomeSchool,sans-serif;\n  box-sizing:border-box;text-align:center;margin:0;padding:0 56px;border:0;\n}\nhtml[data-hrv-seasonal-home] #colophon .site-info{color:inherit;font:inherit;padding:9px 0;margin:0;width:auto}\nhtml[data-hrv-seasonal-home] #colophon .site-info a{color:inherit;text-decoration:none}\nhtml[data-hrv-seasonal-home] #colophon .site-info a:hover{text-decoration:underline}\nhtml[data-hrv-seasonal-home] #colophon .scroll-container{position:absolute;left:auto;right:10px;top:0;margin:0;padding:0;width:44px;height:44px;border:0}\nhtml[data-hrv-seasonal-home] #colophon .scrolltop{position:static;margin:0;padding:0;border:0;width:44px;height:44px;display:grid;place-items:center;color:#fffdf0;background:transparent;line-height:1;font-size:16px}\nhtml[data-hrv-seasonal-home] #colophon .scrolltop svg{width:19px;height:19px}\nhtml[data-hrv-seasonal-home] [data-hrv-home-container] > footer.entry-footer {margin:0;padding:0;text-align:center;background:#173941;color:white}\nhtml[data-hrv-seasonal-home] [data-hrv-home-container] > footer.entry-footer a{display:inline-block;padding:6px;color:inherit}\n"
      .replaceAll("url('fonts/", "url('" + new URL("./fonts/", url).href);
    styles.textContent = "*{box-sizing:border-box}\n:host{all:initial;display:block;--scene:none;color-scheme:light;--ink:#152f47;--paper:#fffcf0;--forest:#144932;font:700 16px/1.45 HrvHomeSchool,system-ui,sans-serif;color:var(--ink);background:#fff0bd}\nh1,h2,p,ul,figure{margin:0}\na,button,summary{color:inherit;font:inherit;touch-action:manipulation}\nsvg,img{display:block}\nbutton,summary{cursor:pointer}\nbutton{border:0;background:transparent;padding:0}\na{text-decoration:none}\na:focus-visible,button:focus-visible,summary:focus-visible{outline:4px solid #193b67;outline-offset:4px;box-shadow:0 0 0 4px #fff;border-radius:12px}\n.hero{--spread:min(75.8vw,1180px,132vh);min-height:100vh;min-height:100svh;position:relative;isolation:isolate;overflow:clip;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 0 clamp(21.6px,4vh,60.8px);background:#eef5fb var(--scene) center center/100% 100% no-repeat}\n#classroom{width:var(--spread)}\n.sky{text-align:center;position:relative;padding-top:clamp(76.8px,10.9vh,140.8px);padding-bottom:clamp(28.8px,4.7vh,68px)}\n.banner{position:relative;display:inline-block}\nh1{color:#153553;font:900 clamp(41.6px,min(5.96vw,9.8vh),96px)/1.05 HrvHomeViews,Georgia,serif;letter-spacing:-.043em;paint-order:stroke fill;-webkit-text-stroke:.074em #fffbea;text-shadow:0 .061em 0 #fffbea,0 .105em .025em #1739544a,0 .155em .14em #16395642}\n\n.motto{display:flex;align-items:center;justify-content:center;margin-top:clamp(11.2px,1.35vh,17.6px);gap:.85em;font:700 clamp(16px,1.54vw,23.04px)/1.4 HrvHomeSchool,system-ui,sans-serif;color:#143654;text-shadow:0 1px 4px #ffffffe0;letter-spacing:.045em}\n.motto::before,.motto::after{content:\"\";width:2.4em;height:.64em;border-top:2px solid #215169;border-radius:60% 80% 0 0;transform:rotate(5deg) translateY(.26em)}\n.motto::after{transform:scaleX(-1) rotate(5deg) translateY(.26em)}\n.motto svg{width:.69em;height:.69em;fill:#ffd258;stroke:#a05b0d;stroke-width:1.35}\n.skybits{position:absolute;left:-1.01em;bottom:.38em;width:.86em;font-size:clamp(48px,5.6vw,97.6px);color:#fffdf4;filter:drop-shadow(0 1px 2px #19507233)}\n.skybits path{transform-box:fill-box;transform-origin:center;animation:twinkle 2.6s ease-in-out infinite}\n.skybits path:nth-child(2){animation-delay:.45s}\n@keyframes twinkle{0%,100%{transform:scale(1)}45%{transform:scale(.56) rotate(13deg)}}\nul{padding:0;list-style:none}\n.portals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(19.2px,2vw,32px);width:100%}\n.portal{--r:clamp(17px,1.7vw,28px);display:flex;flex-direction:column;position:relative;width:100%;height:100%;padding:clamp(5px,.47vw,8px);border-radius:var(--r);background:var(--paper);box-shadow:0 3px 0 #efcf91,0 5px 5px -2px #3a240c66,0 12px 18px -5px #41290761,0 3px 9px #34230e30;transition:transform .22s,box-shadow .22s}\n.art{aspect-ratio:2.25;position:relative;display:block;overflow:hidden;background:var(--tint);border-radius:calc(var(--r) - 5px) calc(var(--r) - 5px) calc(var(--r)*.57) calc(var(--r)*.57)}\n.art img{height:100%;width:100%;object-fit:cover;transition:transform .42s}\n.label{display:flex;align-items:center;justify-content:space-between;gap:6.72px;padding:.51em .48em .3em .54em;flex:1;color:var(--ink);font:700 clamp(18.88px,min(1.92vw,3.45vh),30.24px)/1.15 HrvHomeShelf,Georgia,serif;letter-spacing:-.027em}\n.arrow{flex:none;display:grid;place-items:center;border-radius:100%;width:1.34em;height:1.34em;color:var(--accent);background:var(--tint);transition:background .2s,color .2s}\n.arrow svg{width:59%;height:59%;stroke:currentColor;fill:none;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;transition:transform .16s}\n.portal:focus-visible{outline-offset:5px;border-radius:var(--r)}\n@media(hover:hover){.portal:hover{transform:translateY(-5px);box-shadow:0 3px 0 #efcf91,0 7px 7px -3px #3a240c57,0 20px 27px -6px #41290775,0 4px 12px #34230e35}\n.portal:hover img{transform:scale(1.05)}\n.portal:hover .arrow{background:var(--accent);color:#fff}\n.portal:hover .arrow svg{transform:translateX(6%)}}\n.portal:active{transform:translateY(1px)}\n.secondary{display:flex;align-items:center;justify-content:center;gap:9.6px 14.4px;flex-wrap:wrap;margin:clamp(23.2px,4.5vh,52px) 12.8px 0;color:#293d3d}\n.secondary a,.secondary button{display:inline-flex;align-items:center;justify-content:center;gap:.47em;min-height:44px;padding:8px 12.8px;font-size:16px}\n.secondary svg{height:1.16em;width:1.16em;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}\n.secondary a:hover span,.secondary button:hover span{text-decoration:underline;text-underline-offset:4px}\n.secondary a .ext{height:.9em;width:.9em}\n.dot{height:4px;width:4px;border-radius:50%;background:#926a2b}\n[hidden]{display:none!important}\ndialog{background:var(--paper);color:var(--ink);border:none;max-width:min(512px,93vw);max-height:88svh;border-radius:24px;box-shadow:0 8px 20px #10243d4d,0 22px 65px #10243d66;padding:clamp(20px,4vw,32px)}\ndialog::backdrop{background:#0b243473;backdrop-filter:blur(5px)}\ndialog h2{font:700 32px/1.1 HrvHomeShelf,serif;padding-right:38.4px}\ndialog p{margin:1em 0}\ndialog button{position:absolute;top:16px;right:16px;display:grid;place-items:center;width:44px;height:44px;background:#e2efe9;border-radius:100%;color:#154332}\ndialog summary{padding:.7em 0;min-height:44px}\ndialog details{border-top:1px solid #d2d9cc;font-size:15.2px}\n@media(max-aspect-ratio:1/1) and (min-width:761px){.hero{--spread:85vw;justify-content:center;background-size:auto 100%}.sky{padding-top:9vh;padding-bottom:5.5vh}.portals{grid-template-columns:repeat(2,minmax(0,1fr));gap:2.6vw}.label{font-size:2.68vw}h1{font-size:6.8vw}.secondary{background:var(--paper);padding:0 16px;border-radius:99px}}\n@media(max-height:639px) and (min-width:761px){.hero{--spread:min(83vw,1050px);padding-bottom:20px}.sky{padding:57.6px 0 26.4px}h1{font-size:5.25vw}.label{font-size:2vw}}\n@media(max-width:760px){\n .portal{box-shadow:0 2px 0 #efcf91,0 4px 4px -2px #3a240c66,0 8px 11px -3px #41290761,0 2px 5px #34230e30}\n .hero{--spread:min(92vw,590px);padding-bottom:57.6px;background-size:auto 100%;background-position:center top}\n .sky{padding-top:clamp(72px,13vw,100px);padding-bottom:32px}\n h1{font-size:clamp(32px,7.65vw,51.2px)}\n .portals{grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(13px,3.3vw,18px)}\n .skybits{display:none}\n .label{font-size:clamp(16.48px,3.75vw,22.08px);padding:.66em .28em .42em .35em;gap:.15em}\n .arrow{width:1.25em;height:1.25em}\n .art{aspect-ratio:1.76}\n .motto{gap:.6em;font-size:clamp(15.2px,3.5vw,18.4px)}\n .motto::before,.motto::after{width:1.6em}\n .secondary{font-size:13.76px;background:#fffbeeec;padding:2.88px 9.6px;border-radius:22px;gap:4.8px;margin-top:27.2px}\n .secondary a,.secondary button{font-size:inherit;padding:6.4px}\n}\n@media(max-width:385px){.arrow{display:none}.label{justify-content:center;text-align:center}.art{aspect-ratio:1.6}.hero{--spread:93vw}.motto::before,.motto::after{display:none}.secondary .dot{display:none}.secondary{column-gap:8px}.secondary a,.secondary button{padding:3.2px;font-size:13.392px}}\n@media(max-width:315px){.portals{grid-template-columns:1fr}.sky{padding-top:120px}.motto{flex-wrap:wrap}.label{font-size:19.52px}.art{aspect-ratio:2.18}}\n@media(forced-colors:active){.portal,dialog{border:2px solid ButtonText}h1{-webkit-text-stroke:0;text-shadow:none}.hero{background:Canvas}.secondary,.label,h1,.motto{color:CanvasText}}\n/* Reserve comfortable spacing between words and a quiet base for the two secondary actions. */\nh1{letter-spacing:-.02em;word-spacing:.055em;font-size:clamp(36px,min(5.65vw,9.5vh),93.6px);-webkit-text-stroke-width:.063em}\n.secondary{border-radius:99px;background:#fffcefef;padding:2.4px 12.48px;box-shadow:0 2px 3px #4a350d42,0 7px 13px -3px #422b0c52}\n@media(max-aspect-ratio:1/1) and (min-width:761px){h1{font-size:6.68vw}}\n@media(max-width:760px){h1{font-size:clamp(28.48px,7.8vw,51.52px)}.secondary{padding:2.4px 9.28px}}\n@media(max-width:360px){.secondary{border-radius:23.2px}h1{font-size:8.75vw}}\n@media(min-width:1101px) and (max-height:785px){.sky{padding-top:83.2px;padding-bottom:26.4px}.secondary{margin-top:25.6px}.hero{padding-bottom:21.6px}}\n@media(min-width:761px) and (max-width:990px) and (orientation:landscape){.hero{--spread:85vw}.label{font-size:2.15vw}}\n@media(min-width:1750px){.hero{background-size:cover;background-position:center 32%}.sky{padding-top:clamp(104px,16vh,192px)}}\n@media(max-width:960px) and (max-height:620px) and (orientation:landscape){.sky{padding-top:35.2px}}\n@media(min-width:761px) and (max-width:1300px) and (max-height:745px){.hero{padding-bottom:16px}.sky{padding-bottom:23.2px}}\n#classroom{container-type:inline-size}\n.portal,.label,.motto,h1{overflow-wrap:anywhere}\n.motto{flex-wrap:wrap}\n@container(max-width:280px){.portals{grid-template-columns:1fr}.label{font-size:16px}.art{aspect-ratio:2.2}.skybits{display:none}.banner{max-width:100%}.motto{font-size:13.6px;gap:.32em}}\n@media(max-width:360px){h1{font-size:max(26.4px,8.75vw)}}\n@container(max-width:280px){h1{font-size:22.88px}.motto{font-size:11.84px}.motto svg{display:none}.sky{padding-top:32px}}\n.motto svg{animation:twinkle 3.45s ease-in-out infinite;transform-origin:center}\n.motto svg+svg{animation-delay:-1.5s}\n.portal:focus-visible img{transform:scale(1.05)}\n.portal:focus-visible .arrow svg{transform:translateX(6%)}\n\n/* Companion sparkle, balanced around the title. */\n.skybits.end{left:auto;right:-1.01em;transform:scaleX(-1)}\n.skybits.end path{animation-delay:-1.2s}\n.skybits.end path:nth-child(2){animation-delay:-.68s}\n@media(min-width:761px) and (max-width:960px) and (orientation:landscape){.hero{--spread:88vw}}\n@media(min-width:761px) and (max-aspect-ratio:1/1){\n .portals{grid-template-columns:repeat(3,minmax(0,1fr));gap:1.85vw}\n .hero{--spread:91vw}\n .label{font-size:2.19vw}\n .art{aspect-ratio:1.55}\n .sky{padding-top:3.5vh}\n}\n@media(min-width:761px) and (max-width:1100px){\n .label{font-size:clamp(16px,2.02vw,20px);padding-inline:.33em;gap:.24em}\n}\n@media(max-width:460px){.label{justify-content:center;text-align:center;letter-spacing:-.033em;padding-inline:.13em;font-size:clamp(15.68px,4.15vw,17.76px)}.arrow{display:none}}\n@media(max-width:355px){.label{font-size:14.976px}}\n/* A continuous painting with the canopy and flowers visible on portrait screens. */\n@media(max-aspect-ratio:1/1){\n .hero{background-color:#f6e8b7;background-size:auto 215%;background-position:center 64%}\n .hero:before,.hero:after{content:\"\";position:absolute;inset:0;z-index:-1;background-image:var(--scene);background-repeat:no-repeat;background-size:100% auto;pointer-events:none}\n .hero:before{background-position:center top;mask-image:linear-gradient(black 27vw,transparent 38vw)}\n .hero:after{background-position:center bottom;mask-image:linear-gradient(to top,black 14vw,transparent 26vw)}\n}\n@media(forced-colors:active){.hero:before,.hero:after{display:none}}\n\n/* The composition includes the visible host toolbar when one is present. */\n.hero{min-height:calc(100svh - var(--hrv-home-top,0px))}\n.hero[data-custom]{background-image:none}\n.hero[data-custom]::before,.hero[data-custom]::after{display:none}\n.hero>.hrv-mat{z-index:-1}\n.hero[data-custom] .motto{width:fit-content;max-width:100%;margin-inline:auto;padding:.27em .9em;border-radius:1.5em;background:#fffcf0ed;color:#143654}\n.hero[data-custom] .motto:before,.hero[data-custom] .motto:after{display:none}\n@media(forced-colors:active){.hero .hrv-mat{display:none}}\n\n/* Shared by the framing surface, previews and downloaded Home page.\n   Percentages are positions in the available travel, independent of viewport size. */\n.hrv-mat{position:absolute;inset:0;overflow:hidden;container-type:size;pointer-events:none;isolation:isolate}\n.hrv-mat i{\n --wide:calc(100cqh * var(--frame-ratio));\n --cover:max(100cqw, var(--wide));\n --contain:min(100cqw, var(--wide));\n --frame-extent:calc(var(--cover) * (1 - var(--whole)) + var(--contain) * var(--whole));\n --w:calc(var(--frame-extent) * var(--frame-zoom));\n --h:calc(var(--w) / var(--frame-ratio));\n position:absolute;display:block;width:var(--w);height:var(--h);\n left:var(--frame-x);top:var(--frame-y);\n transform:translate(calc(-1 * var(--frame-x)),calc(-1 * var(--frame-y)));\n}\n.hrv-mat i:before{\n content:\"\";position:absolute;top:50%;left:50%;\n width:calc(var(--w) * (1 - var(--side)) + var(--h) * var(--side));\n height:calc(var(--h) * (1 - var(--side)) + var(--w) * var(--side));\n transform:translate(-50%,-50%) scaleX(var(--frame-scale-x)) rotate(var(--frame-rot));\n background:var(--scene) center/100% 100% no-repeat;\n}\n.hrv-mat i:first-child{\n --frame-extent:var(--cover);--frame-x:50%;--frame-y:50%;--frame-zoom:1.15;\n display:var(--frame-backdrop,none);filter:blur(14px) brightness(.84)\n}\n\n/* The paper row belongs to the Home scene, above the two secondary links. */\n.hero {\n  --tail:var(--hrv-footer-height,44px);\n  --room:calc(100svh - var(--hrv-home-top,0px));\n  --row-gap:clamp(16px,2.2vh,30px);\n  min-height:calc(100svh - var(--hrv-home-top,0px) - var(--tail));\n  padding:clamp(24px,3.5vh,72px) 0 clamp(15px,1.85vh,31px);\n  justify-content:center;\n}\n.sky{padding-top:0;padding-bottom:clamp(20px,2.55vh,36px)}\n.secondary{margin-top:clamp(16px,1.95vh,28px);flex-shrink:0}\n#classroom,.latest{flex-shrink:0}\n.latest {\n  position:relative;display:flex;align-items:center;\n  gap:clamp(13px,2.14vh,25px);width:var(--spread);margin-top:var(--row-gap);\n  padding:clamp(11px,1.35vh,20px) clamp(18px,3.3vh,36px) clamp(11px,1.35vh,20px) clamp(14px,1.95vh,23px);\n  background:radial-gradient(ellipse 180px 148px at 7% 72%,#ffedae88,transparent),var(--paper);\n  box-shadow:0 3px 0 #efcf91,0 4px 5px -2px #3a240c61,0 9px 16px -5px #41290754,0 3px 9px #34230e20;\n  border-radius:clamp(18px,1.55vw,26px);text-align:left;\n  transition:transform .22s, box-shadow .22s;\n}\n.latest:focus-visible{outline-offset:5px;border-radius:24px}\n.journal{width:clamp(80px,min(8.3vw,12.5vh),142px);flex:none;overflow:visible;transition:transform .24s}\n.news-copy{min-width:0;flex:1}\n.byline{display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;color:#4b5e62;line-height:1.2;font-size:clamp(13px,.93vw,15px)}\n.kicker{font-size:.9em;font-weight:900;text-transform:uppercase;letter-spacing:.112em;color:#19604f}\n.byline time:not([hidden]){display:flex;align-items:center;gap:12px;font-variant-numeric:tabular-nums}\n.byline time:before{content:\"\";width:5px;height:5px;background:#ce8b1e;border-radius:50%}\n.news-copy h2{font:700 clamp(21px,min(2.04vw,3.35vh),32px)/1.15 HrvHomeShelf,Georgia,serif;letter-spacing:-.021em;margin:5px 0;overflow-wrap:anywhere;text-wrap:pretty}\n.excerpt{font-size:clamp(15px,min(1.17vw,1.81vh),18px);color:#364d5c;font-weight:700;line-height:1.32;text-wrap:pretty;overflow-wrap:anywhere}\n.excerpt:empty{display:none}\n.read{display:inline-flex;align-items:center;justify-content:center;gap:.65em;background:#175849;color:#fffef2;box-shadow:0 2px 0 #0b3f35;padding:0 1.16em;border-radius:99px;min-height:44px;font-size:clamp(15px,1.03vw,17px);font-weight:800;flex:none;transition:background .2s}\n.read svg{width:1.1em;height:1.1em;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:2.6;transition:transform .22s}\n@media(hover:hover){\n .latest:hover{transform:translateY(-3px)}\n .latest:hover .read{background:#0d4439}\n .latest:hover .journal{transform:rotate(-3deg) scale(1.03)}\n .latest:hover .read svg{transform:translateX(3px)}\n}\n@media(min-width:761px) and (orientation:landscape){\n .hero{--spread:min(76.5vw,1180px,max(800px,calc(var(--room)*1.185)));\n   padding-top:calc(clamp(24px,3.5vh,72px) - min(8px,var(--hrv-home-top,0px)*.25))}\n .excerpt{font-size:clamp(15px,min(1.17vw,calc(var(--room)*.0181)),18px)}\n .portals{row-gap:var(--row-gap);column-gap:clamp(19px,1.7vw,31px)}\n h1{font-size:clamp(44px,min(5.65vw,calc(var(--room)*.0885)),93px)}\n .motto{margin-top:clamp(8px,1.1vh,13px);font-size:clamp(16px,min(1.58vw,2.45vh),23px)}\n .label{font-size:clamp(17px,min(1.92vw,calc(var(--room)*.031)),30px);padding-block:.43em .29em}\n .art{aspect-ratio:2.28}\n .skybits{font-size:clamp(40px,min(5.6vw,9vh),92px)}\n .sky{padding-top:0}\n}\n@media(min-width:761px) and (max-width:1120px){.hero{--spread:88vw}.label{font-size:clamp(16px,2.05vw,22px)}.read{padding:0;width:42px;min-height:42px}.read-label{display:none}}\n@media(min-width:1750px) and (min-aspect-ratio:19/10){.hero{background-position:center 17%}}\n@media(min-width:761px) and (orientation:landscape) and (max-height:824px){\n .hero{--row-gap:16px;padding-block:18px 13px}\n .sky{padding-bottom:20px}\n .secondary{margin-top:16px}\n .portal{padding:6px}\n .art{aspect-ratio:2.38}\n .latest{padding-block:11px}\n .read-label{display:none}.read{padding:0;width:42px;min-height:42px}\n}\n@media(min-width:761px) and (max-aspect-ratio:1/1){\n .hero{--spread:91vw;--row-gap:2.2vw;padding-top:3.3vh;padding-bottom:5.5vh}\n .sky{padding-bottom:5vh}\n .news-copy h2{font-size:clamp(22px,3vw,29px)}\n .latest{padding-block:22px}\n .secondary{margin-top:2.8vh}\n}\n@media(max-width:760px){\n .hero{--row-gap:clamp(13px,3.5vw,18px);padding:clamp(36px,10vw,70px) 0 21px}\n .sky{padding:0 0 clamp(22px,5.5vw,33px)}\n .motto{margin-top:10px}\n .hero:not([data-custom]) .motto{position:relative;isolation:isolate;text-shadow:0 1px 3px white,0 0 2px white}\n .hero:not([data-custom]) .motto:where(p){background:radial-gradient(ellipse closest-side,#f5fbffed 55%,#f5fbffb8 78%,transparent 100%);padding-block:8px;margin-block:2px -8px}\n .latest{padding:15px;display:grid;grid-template-columns:auto 1fr auto;grid-template-rows:auto auto;gap:8px 12px;align-items:center}\n .news-copy{display:contents}\n .journal{grid-column:1;grid-row:1 / 3;width:clamp(51px,13vw,77px)}\n .byline,.news-copy h2{grid-column:2}\n .byline{font-size:12px;gap:5px 8px}\n .byline time:not([hidden]){gap:8px}\n .news-copy h2{font-size:clamp(18px,4.3vw,24px);margin:0}\n .excerpt{grid-column:1/-1;font-size:15px}\n .read{grid-row:1/3;grid-column:3;min-height:33px;width:33px;padding:0}\n .read-label{display:none}\n .secondary{margin-top:18px}\n}\n@media(max-width:460px){\n /* Recover space only when a real toolbar takes a slice of the phone screen. */\n .hero{--trim:clamp(0px,calc(var(--hrv-home-top,0px)*.2),9px);padding-top:calc(max(36px,10vw) - var(--trim)*.8);padding-bottom:calc(21px - var(--trim))}\n .latest{padding:14px;gap:6px 9px}\n .journal{width:49px}\n .byline{font-size:11.8px}\n .kicker{letter-spacing:.082em}\n .art{aspect-ratio:1.94}\n .label{padding-block:calc(.58em - var(--trim)*.32) calc(.38em - var(--trim)*.32)}\n .read{width:30px;min-height:30px}\n .excerpt{margin-top:3px;font-size:14.5px}\n}\n@media(max-width:373px){.journal{display:none}.latest{grid-template-columns:1fr auto}.byline,.news-copy h2{grid-column:1}.read{grid-column:2}.byline{font-size:12px}}\n@media(forced-colors:active){.latest,.read{border:2px solid ButtonText}.read{color:ButtonText;background:ButtonFace}.journal{display:none}}\n";
    shadow.innerHTML = "<div class=\"hero\">\n<div class=\"hrv-mat\" aria-hidden=\"true\" hidden><i></i><i></i></div>\n<div id=\"classroom\">\n<header class=\"sky\">\n<div class=\"banner\">\n<svg class=\"skybits\" viewBox=\"0 0 100 92\" aria-hidden=\"true\"><path d=\"M55 2Q57 33 79 37Q57 41 55 72Q52 41 31 37Q52 33 55 2Z\" fill=\"currentColor\"/><path d=\"M20 44Q22 61 34 63Q22 65 20 82Q18 65 6 63Q18 61 20 44\" fill=\"#fff3a2\"/><path d=\"M87 57Q88 70 96 71Q88 72 87 85Q86 72 78 71Q86 70 87 57\" fill=\"currentColor\"/></svg>\n<h1>Hughes Room Views</h1>\n<svg class=\"skybits end\" viewBox=\"0 0 100 92\" aria-hidden=\"true\"><path d=\"M55 2Q57 33 79 37Q57 41 55 72Q52 41 31 37Q52 33 55 2Z\" fill=\"currentColor\"/><path d=\"M20 44Q22 61 34 63Q22 65 20 82Q18 65 6 63Q18 61 20 44\" fill=\"#fff3a2\"/><path d=\"M87 57Q88 70 96 71Q88 72 87 85Q86 72 78 71Q86 70 87 57\" fill=\"currentColor\"/></svg>\n</div>\n<p class=\"motto\">Learn <svg viewBox=\"0 0 18 18\" aria-hidden=\"true\"><path d=\"M9 1Q10 8 17 9Q10 10 9 17Q8 10 1 9Q8 8 9 1Z\"/></svg> Discover <svg viewBox=\"0 0 18 18\" aria-hidden=\"true\"><path d=\"M9 1Q10 8 17 9Q10 10 9 17Q8 10 1 9Q8 8 9 1Z\"/></svg> Explore</p>\n</header>\n<nav aria-label=\"Classroom\">\n<ul class=\"portals\" role=\"list\">\n<li><a class=\"portal\" style=\"--accent:#973709;--tint:#ffe0a0\" href=\"https://rmhughes.edublogs.org/posts/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"335\" data-icon=\"posts\"></span>\n      <span class=\"label\">Classroom News<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n<li><a class=\"portal\" style=\"--accent:#176441;--tint:#d2eec9\" href=\"https://rmhughes.edublogs.org/hub/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"345\" data-icon=\"explorations\"></span>\n      <span class=\"label\">Explorations<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n<li><a class=\"portal\" style=\"--accent:#9b3032;--tint:#ffd9d1\" href=\"https://rmhughes.edublogs.org/photo-album/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"326\" data-icon=\"album\"></span>\n      <span class=\"label\">Photo Album<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n<li><a class=\"portal\" style=\"--accent:#523483;--tint:#e7dafa\" href=\"https://rmhughes.edublogs.org/class-library/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"326\" data-icon=\"library\"></span>\n      <span class=\"label\">Class Library<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n<li><a class=\"portal\" style=\"--accent:#174e8c;--tint:#d1eaff\" href=\"https://rmhughes.edublogs.org/hughes-monthly-calendar/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"335\" data-icon=\"calendar\"></span>\n      <span class=\"label\">Calendar<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n<li><a class=\"portal\" style=\"--accent:#503789;--tint:#e5dbff\" href=\"https://rmhughes.edublogs.org/contact-information/\">\n      <span class=\"art\"><img alt=\"\" width=\"762\" height=\"345\" data-icon=\"contact\"></span>\n      <span class=\"label\">Contact<span class=\"arrow\" aria-hidden=\"true\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span></span>\n    </a></li>\n</ul>\n</nav>\n</div>\n<a class=\"latest\" data-post=\"loading\" href=\"https://rmhughes.edublogs.org/posts/\">\n  <svg class=\"journal\" viewBox=\"0 0 148 118\" aria-hidden=\"true\">\n    <defs>\n      <linearGradient id=\"cover\" x2=\"1\" y2=\"1\"><stop stop-color=\"#5bb7b3\"/><stop offset=\"1\" stop-color=\"#207478\"/></linearGradient>\n      <linearGradient id=\"paper\" x2=\".4\" y2=\"1\"><stop stop-color=\"#fffefa\"/><stop offset=\".8\" stop-color=\"#fff7dd\"/><stop offset=\"1\" stop-color=\"#ffe4af\"/></linearGradient>\n      <radialGradient id=\"apple\" cx=\".24\" cy=\".21\" r=\".76\"><stop stop-color=\"#ffaf75\"/><stop offset=\".48\" stop-color=\"#f45836\"/><stop offset=\".86\" stop-color=\"#d53224\"/><stop offset=\"1\" stop-color=\"#b7281c\"/></radialGradient>\n      <linearGradient id=\"leaf\" x2=\".92\" y2=\"1\"><stop stop-color=\"#b4d856\"/><stop offset=\"1\" stop-color=\"#4e8a36\"/></linearGradient>\n      <path id=\"glint\" d=\"M0-10 Q1-1 8 0 Q1 1 0 10 Q-1 1-8 0 Q-1-1 0-10Z\"/>\n      <path id=\"coil\" d=\"M-3 0q-6-11 4-11q5 0 6 5\" fill=\"none\" stroke=\"#595749\" stroke-width=\"3.6\" stroke-linecap=\"round\"/>\n    </defs>\n    <ellipse cx=\"72\" cy=\"103\" rx=\"55\" ry=\"6\" fill=\"#b47620\" opacity=\".17\"/>\n    <g transform=\"translate(32 20)rotate(-10 32 42)\" stroke-linejoin=\"round\">\n      <rect x=\"0\" y=\"0\" width=\"69\" height=\"84\" rx=\"6\" fill=\"url(#cover)\" stroke=\"#265954\" stroke-width=\"2.4\"/>\n      <rect x=\"4\" y=\"1\" width=\"61\" height=\"78\" rx=\"4\" fill=\"#f7ce8e\" stroke=\"#aa875c\" stroke-width=\"1.5\"/>\n      <path d=\"M5 72h60v3H5z\" fill=\"#fff6d1\"/>\n      <path d=\"M5 1H64V73H5Z\" fill=\"url(#paper)\" stroke=\"#997446\" stroke-width=\"1.25\"/>\n      <g stroke=\"#92bed1\" stroke-width=\"1.35\"><path d=\"M6 19H63M6 28H63M6 37H63M6 46H63M6 55H63M6 64H63\"/></g>\n      <path d=\"M17 2v70\" stroke=\"#f2ad94\" stroke-width=\"1.3\"/>\n      <g fill=\"#614e40\"><circle cx=\"13\" cy=\"6\" r=\"3.2\"/><circle cx=\"27\" cy=\"6\" r=\"3.2\"/><circle cx=\"41\" cy=\"6\" r=\"3.2\"/><circle cx=\"55\" cy=\"6\" r=\"3.2\"/></g>\n      <g transform=\"translate(16 6)\"><use href=\"#coil\"/><use href=\"#coil\" x=\"14\"/><use href=\"#coil\" x=\"28\"/><use href=\"#coil\" x=\"42\"/></g>\n      <path d=\"M23 28q3-4 6 0t7-1l11 1M23 37l9-1q4 0 8 2t13-2M23 46q4-3 8-1l6 1\" stroke=\"#476b7b\" stroke-width=\"2\" fill=\"none\" stroke-linecap=\"round\"/>\n      <path d=\"M24 54l2 3 6-7\" stroke=\"#5d9668\" stroke-width=\"2.6\" fill=\"none\" stroke-linecap=\"round\"/>\n    </g>\n    <g transform=\"translate(109 13) rotate(29)\" stroke-linejoin=\"round\">\n      <rect width=\"14\" height=\"75\" rx=\"3\" fill=\"#ffba38\" stroke=\"#91502e\" stroke-width=\"2\"/>\n      <path d=\"M2 16H6V74H2Z\" fill=\"#fff08b\"/><path d=\"M10 16H14V74H10Z\" fill=\"#ed8229\"/>\n      <path d=\"M0 10V3q0-3 3-3h8q3 0 3 3v7z\" fill=\"#fa8879\" stroke=\"#994237\" stroke-width=\"1.6\"/>\n      <path d=\"M0 10h14v7H0z\" fill=\"#c3dfda\" stroke=\"#446064\" stroke-width=\"1.4\"/>\n      <path d=\"M0 74l7 17 7-17-4-2-3 3-3-3z\" fill=\"#ffdeaa\" stroke=\"#91502e\" stroke-width=\"1.8\"/>\n      <path d=\"M4 84h6l-3 8z\" fill=\"#213141\"/>\n    </g>\n    <g transform=\"rotate(9 105 87)\">\n      <path d=\"M105 71Q103 56 95 54\" fill=\"none\" stroke=\"#683e25\" stroke-width=\"4.3\" stroke-linecap=\"round\"/>\n      <path d=\"M104 64Q104 50 124 50Q121 65 104 64Z\" fill=\"url(#leaf)\" stroke=\"#526e35\" stroke-width=\"1.8\"/>\n      <path d=\"M105 64l12-9\" fill=\"none\" stroke=\"#55823a\" stroke-width=\"1.5\"/>\n      <path d=\"M104 69C86 58 73 78 89 100Q95 108 105 103Q116 108 122 99C139 76 124 58 104 69Z\" fill=\"url(#apple)\" stroke=\"#99382b\" stroke-width=\"2.3\"/>\n      <path d=\"M89 82Q89 76 95 74\" fill=\"none\" stroke=\"#fff5da\" stroke-opacity=\".85\" stroke-linecap=\"round\" stroke-width=\"4\"/>\n      <path d=\"M101 71q4 2 9 0\" stroke=\"#bb3520\" stroke-width=\"2\" fill=\"none\" stroke-linecap=\"round\"/>\n    </g>\n    <g fill=\"#f9b332\" stroke=\"#db8c18\" stroke-width=\".75\"><use href=\"#glint\" x=\"13\" y=\"43\"/><use href=\"#glint\" x=\"134\" y=\"31\"/><use href=\"#glint\" transform=\"translate(19 80)scale(.72)\"/></g>\n  </svg>\n  <div class=\"news-copy\">\n    <div class=\"byline\"><span class=\"kicker\">Latest post</span><time hidden></time></div>\n    <h2>Classroom News</h2><p class=\"excerpt\"></p>\n  </div>\n  <span class=\"read\"><span class=\"read-label\">View posts</span><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 12h15m-7-7 7 7-7 7\"/></svg></span>\n</a>\n<div class=\"secondary\">\n<button type=\"button\" id=\"about\" aria-haspopup=\"dialog\" hidden><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m2 10 10-8 10 8M4 9v12h16V9M9 21v-7h6v7\"/><circle cx=\"12\" cy=\"9\" r=\"1.65\"/></svg><span>About our class</span></button>\n<i class=\"dot\" aria-hidden=\"true\" hidden></i>\n<a href=\"https://www.amazon.com/hz/wishlist/ls/21C6PBNAZSGNO?ref_=wl_share\" rel=\"noopener noreferrer\" target=\"_blank\" aria-label=\"Class wishlist on Amazon (opens in a new tab)\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 20S2 14 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 6-10 12-10 12Z\"/></svg><span>Class wishlist</span><svg viewBox=\"0 0 24 24\" class=\"ext\" aria-hidden=\"true\"><path d=\"M9 5H4v15h15v-5M13 4h7v7M20 4 10 14\"/></svg></a>\n</div>\n</div>\n<dialog aria-labelledby=\"classTitle\" id=\"story\">\n<form method=\"dialog\"><button aria-label=\"Close\" autofocus><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" stroke=\"currentColor\" aria-hidden=\"true\" stroke-width=\"2.5\" stroke-linecap=\"round\"><path d=\"m6 6 12 12M18 6 6 18\"/></svg></button></form>\n<h2 id=\"classTitle\">About our class</h2>\n<p>Hughes Room Views gives families a window into the learning, creativity, celebrations, and discoveries happening in our classroom.</p>\n<p>Here, students are encouraged to wonder, explore, read, create, ask questions, and grow with care. This site helps share the journey with the families who cheer them on.</p>\n<details><summary>Artwork &amp; credits</summary><p>Portal illustrations created for Hughes Room Views with OpenAI image generation. The classroom scenes are imaginary.</p><p>Type by the Fraunces and Nunito project authors. Both families use the SIL Open Font License.</p></details>\n</dialog>\n";
    shadow.prepend(styles);
    for (const image of shadow.querySelectorAll("img")) {
      image.src = new URL("./art/" + image.dataset.icon + ".webp", url).href;
      image.addEventListener("error", () => { image.hidden = true; }, { once: true });
    }
    setupDialog(shadow);
    const hero = shadow.querySelector(".hero");
    if (!hero || shadow.querySelectorAll(".portal").length !== 6) throw Error("Invalid Home");
    document.head.append(sheet);
    mount.replaceChildren(view);
    fitHost(mount, shadow, lifetime.signal);
    fitLowerEdge(mount, lifetime.signal);
    const observer = new MutationObserver(() => {
      if (!mount.isConnected || view.parentNode !== mount) teardown();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    lifetime.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    mount.addEventListener("hrv:home-unmount", teardown, { signal: lifetime.signal });
    followSelection(hero, lifetime.signal);
    watchNews(shadow, lifetime.signal);
    mount.dispatchEvent(new CustomEvent("hrv:home-ready", { bubbles: true, detail: { release } }));
  } catch {
    teardown();
  }
})();
