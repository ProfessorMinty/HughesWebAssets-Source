import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { actorNames, families } from "../apps/photo-album/src/album-motion-plan";

const styles = "apps/photo-album/src/styles/";

it("loads individual lossless motifs with the same fractional viewport as the original sheet", () => {
  const motion = readFileSync(styles + "album-motion.css", "utf8");
  const css = readFileSync(styles + "album-actors.css", "utf8");
  expect(motion).toContain('@import "./album-actors.css"');
  expect(motion + css).not.toContain("album-actors.webp");
  expect(css.match(/url\(/g)).toHaveLength(actorNames.length);
  expect(families.autumn[1]).toBe("maple");
  const cell = 313.5;
  for (const [i, name] of actorNames.entries()) {
    const rule = css.split(`[data-actor="${name}"]`)[1]!.split("}")[0]!;
    const path = `./album-actors/album-actors-${name}.webp`;
    expect(rule).toContain(`url(${path})`);
    const asset = readFileSync(styles + path);
    expect(asset.toString("ascii", 8, 16)).toBe("WEBPVP8L");
    expect(asset[20]).toBe(0x2f);
    const bits = asset.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    const percentages = [...rule.matchAll(/([\d.]+)%/g)].map(match => Number(match[1]) / 100);
    expect(percentages).toHaveLength(4);
    for (const [axis, size] of [width, height].entries()) {
      const start = (axis === 0 ? i % 4 : Math.floor(i / 4)) * cell;
      const inset = start - Math.max(0, Math.floor(start) - 8);
      expect(percentages[axis]! * cell).toBeCloseTo(size, 7);
      expect(percentages[axis + 2]! * (size - cell)).toBeCloseTo(inset, 7);
    }
  }
});
