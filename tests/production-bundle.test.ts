import { build } from "vite";
import { expect, it } from "vitest";

it("ships a self-contained Edublogs runtime shared by the standalone viewer", async () => {
  const result = await build({ build: { write: false }, logLevel: "silent" });
  if (Array.isArray(result) || !("output" in result)) throw new Error("Expected a single viewer build.");
  const asset = (name: string) => result.output.find(item => item.fileName === name);
  expect(asset("assets/photo-album.js")).toMatchObject({
    type: "chunk",
    exports: ["mountPhotoAlbum"],
    imports: [],
  });
  expect(asset("assets/standalone.js")).toMatchObject({ imports: ["assets/photo-album.js"] });
  expect(asset("assets/photo-album.css")).toBeDefined();
}, 15_000);
