import { pigment } from "./lightArt";
import type { Daypart } from "./daylight";

// A needle tier bends with height; the trunk, root and lowest branch joint never travel.
// Whole trees (not transparent copies of a static crown) share a seven-cel strip per size/light.
const strips = new Map<string, HTMLCanvasElement>();
const bends = [0, 1, 2, 3, -1, -2, -3];
export function pineStrip(w: number, h: number, part: Daypart) {
  const key = `${part}:${w}x${h}`;
  let sheet = strips.get(key);
  if (!sheet) {
    sheet = document.createElement("canvas");
    sheet.width = bends.length * w;
    sheet.height = h;
    const g = sheet.getContext("2d")!, cx = Math.floor(w / 2);
    const rect = (x: number, y: number, width: number, height: number, c: string) => {
      g.fillStyle = pigment(part, c); g.fillRect(x, y, width, height);
    };
    for (const [i, bend] of bends.entries()) {
      g.save(); g.translate(i * w, 0);
      const trunk = Math.max(3, Math.round(w * .10)), joint = Math.floor(h * .78);
      const left = cx - Math.floor(trunk / 2);
      rect(left, joint - 2, trunk, h - joint + 2, "#594b3f");
      rect(left + 1, joint + 1, 1, h - joint - 2, "#947653");
      for (let k = 2; k >= 0; k--) {
        const top = Math.round(k * h * .16), rows = Math.round(h * .48);
        for (let j = 0; j < rows; j++) {
          const y = top + j, spread = Math.round(w * (.27 + k * .09) * j / (rows - 1));
          const sway = Math.round(bend * Math.max(0, 1 - y / joint) ** 1.25);
          const x = cx + sway - spread;
          rect(x, y, 2 * spread + 1, 1, k === 2 ? "#465b50" : "#526b5b");
          if (spread) {
            const lit = Math.max(1, Math.round(spread * (1 - .31 * j / rows)));
            rect(x, y, lit, 1, k === 2 ? "#637963" : "#74866e");
            if (j === rows - 2) rect(x + 1, y, Math.max(1, Math.floor(lit * .68)), 1, "#8e9b80");
          }
        }
      }
      g.restore();
    }
    strips.set(key, sheet);
  }
  return { sheet, w, h, count: bends.length };
}
