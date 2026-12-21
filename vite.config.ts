import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const appRoot = fileURLToPath(new URL("./apps/photo-album", import.meta.url));

export default defineConfig({
  root: appRoot,
  base: "./",
  publicDir: "public",
  build: {
    outDir: fileURLToPath(new URL("./dist/photo-album", import.meta.url)),
    emptyOutDir: true,
    sourcemap: true,
    target: "es2022",
    rollupOptions: {
      // The Edublogs bootstrap imports the runtime; the standalone page mounts it.
      // Keeping both entries prevents the HTML build from tree-shaking the public mount.
      input: {
        standalone: fileURLToPath(new URL("./apps/photo-album/index.html", import.meta.url)),
        runtime: fileURLToPath(new URL("./apps/photo-album/src/entry.ts", import.meta.url)),
      },
      // Let standalone import the public runtime directly. Strict signatures
      // introduce a re-export stub and an extra round trip on every cold visit.
      preserveEntrySignatures: "allow-extension",
      output: {
        entryFileNames: (entry) => entry.name === "runtime" ? "assets/photo-album.js" : "assets/standalone.js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: (assetInfo) =>
          assetInfo.names.some((name) => name.endsWith(".css"))
            ? "assets/photo-album.css"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4174,
    strictPort: true,
  },
});
