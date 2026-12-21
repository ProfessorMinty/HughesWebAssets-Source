import "./styles/photo-album-complete.css";
import "./styles/lightbox-themes.css";
import "./styles/loading-states.css";
import "./styles/album-cover-sizing.css";
import "./styles/host-compat.css";
import "./styles/album-motion.css";
import "./styles/production-readiness.css";
import { PhotoAlbumAppV2 } from "./app-v2";
import type { PhotoAlbumOptions } from "./config";
import type { OpeningGrid } from "./opening-grid";

export interface MountedPhotoAlbum {
  destroy: () => void;
  ready: Promise<void>;
}

const mountedApps = new WeakMap<HTMLElement, MountedPhotoAlbum>();

export function mountPhotoAlbum(
  target: Element | null,
  options: PhotoAlbumOptions & { initialFetch?: typeof fetch; openingGrid?: OpeningGrid } = {},
): MountedPhotoAlbum {
  if (!(target instanceof HTMLElement)) {
    throw new TypeError("Photo Album mount target must be an HTMLElement.");
  }

  const existing = mountedApps.get(target);
  if (existing) return existing;

  const app = new PhotoAlbumAppV2(target, options);
  const mounted: MountedPhotoAlbum = {
    ready: app.start(options.initialFetch, options.openingGrid),
    destroy: () => {
      app.destroy();
      mountedApps.delete(target);
    },
  };
  mountedApps.set(target, mounted);
  return mounted;
}

export type { PhotoAlbumOptions } from "./config";
