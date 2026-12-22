import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const script = readFileSync("docs/edublogs-integration/JAVASCRIPT-BOX.js", "utf8");
function host(readyState: "loading" | "complete" = "loading") {
  const doc = document.implementation.createHTMLDocument("Album");
  Object.defineProperty(doc, "readyState", { value: readyState });
  const tasks: (() => void)[] = [];
  return {
    inject: () => runInNewContext(script, { document: doc, setTimeout: (fn: () => void) => tasks.push(fn) }),
    mount() {
      const root = doc.createElement("div");
      root.id = "hrv-photo-album";
      doc.body.append(root);
    },
    parse: () => tasks.forEach(fn => fn()),
    ready: () => doc.dispatchEvent(new Event("DOMContentLoaded")),
    head: doc.head,
  };
}

it("starts the immutable download before the mount and executes it once before footer completion", () => {
  const page = host();
  page.inject();
  const hint = page.head.querySelector('link[rel="preload"]') as HTMLLinkElement;
  expect(hint).toMatchObject({ rel: "preload", as: "script", crossOrigin: "anonymous", fetchPriority: "high" });
  expect(hint.href).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/gh\/ProfessorMinty\/HughesWebAssets-Source@[0-9a-f]{40}\/releases\/photo-album\/\d{4}\.\d\d\.\d\d\.\d+\/bootstrap\.js$/);
  expect(page.head.querySelector("script")).toBeNull();
  page.mount();
  page.parse();
  const loader = page.head.querySelector("script")!;
  expect(loader).toMatchObject({ src: hint.href, crossOrigin: hint.crossOrigin, fetchPriority: "high" });
  expect(loader.dataset.mount).toBe("hrv-photo-album");
  expect(loader.dataset.manifest).toBe("https://hrv-photo-album.drminty17.workers.dev/manifest.json");
  expect(page.head.querySelector('link[rel="preconnect"]')).toMatchObject({
    href: new URL(loader.dataset.manifest!).origin + "/", crossOrigin: "anonymous",
  });
  expect(page.head.querySelectorAll("link")).toHaveLength(2);
  page.ready();
  page.inject();
  expect(page.head.querySelectorAll("script")).toHaveLength(1);
});

it("keeps the ready fallback when the parser has not reached the album", () => {
  const page = host();
  page.inject();
  page.parse();
  expect(page.head.querySelector("script")).toBeNull();
  page.mount();
  page.ready();
  expect(page.head.querySelectorAll("script")).toHaveLength(1);
});

it.each(["loading", "complete"] as const)("starts immediately with an existing mount (%s)", state => {
  const page = host(state);
  page.mount();
  page.inject();
  page.inject();
  expect(page.head.querySelector("link")).toBeNull();
  expect(page.head.querySelectorAll("script")).toHaveLength(1);
});
