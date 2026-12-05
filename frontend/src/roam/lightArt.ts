import { BEAM_Y, daylight, power, type Daypart, type Lamp } from "./daylight";

type G = CanvasRenderingContext2D;
const clamp8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
// Grade the original pigments, not a screenshot. Ink/brick/skin keep their contrast and alpha.
function channels(r: number, g: number, b: number, part: Daypart, lit = 0) {
  const [kr, kg, kb, ar, ag, ab] = daylight[part].grade;
  const warm = Math.max(0, lit) / 6;
  if (lit < 0) {
    const shade = lit === -4 ? 0 : -lit / 3, moon = lit === -4 ? 1 : 0;
    return [clamp8((kr * r + ar) * (1 - .17 * shade) + 5 * moon),
      clamp8((kg * g + ag) * (1 - .12 * shade) + 8 * moon),
      clamp8((kb * b + ab) * (1 - .06 * shade) + 11 * moon)];
  }
  return [clamp8((kr * r + ar) * (1 - warm) + (r * 1.04 + 15) * warm),
    clamp8((kg * g + ag) * (1 - warm) + (g * 0.96 + 9) * warm),
    clamp8((kb * b + ab) * (1 - warm) + (b * 0.78 + 8) * warm)];
}
const palettes: Record<Daypart, Map<string, string>> = { morning: new Map(), afternoon: new Map(), night: new Map() };
export function pigment(part: Daypart, color: string) {
  if (part === "morning" || color[0] !== "#") return color;
  const palette = palettes[part], prev = palette.get(color);
  if (prev) return prev;
  const rgb = parseInt(color.slice(1), 16);
  const [r, g, b] = channels(rgb >> 16, (rgb >> 8) & 255, rgb & 255, part);
  const value = `rgb(${r},${g},${b})`;
  palette.set(color, value);
  return value;
}
// Only for small sprite sheets, once per cached variant, never the live canvas. Preserve transparent pixels.
export function gradeSprite(c: HTMLCanvasElement, part: Daypart, lit = 0) {
  if (part === "morning" && !lit) return c;
  const g = c.getContext("2d")!, pixels = g.getImageData(0, 0, c.width, c.height), d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    [d[i], d[i + 1], d[i + 2]] = channels(d[i], d[i + 1], d[i + 2], part, lit);
  }
  g.putImageData(pixels, 0, 0);
  return c;
}
function rect(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
// Stepped, concentric ellipses on the native pixel grid (no blur filter on the world).
export function falloff(g: G, x: number, y: number, rx: number, ry: number, hot: number, color: string) {
  g.save();
  g.fillStyle = color;
  const opacity = g.globalAlpha;
  for (let band = 7; band >= 1; band--) {
    const r = band / 7, h = Math.max(1, Math.round(ry * r));
    g.globalAlpha = opacity * hot * (0.026 + (8 - band) * 0.019);
    for (let j = -h; j <= h; j++) {
      const d = Math.round(rx * r * Math.sqrt(Math.max(0, 1 - (j / h) ** 2)));
      g.fillRect(Math.round(x) - d, Math.round(y) + j, 2 * d + 1, 1);
    }
  }
  g.restore();
}
export function lightPool(g: G, l: Lamp, part: Daypart) {
  const hot = power(l.kind, part);
  if (!hot) return;
  falloff(g, l.gx, l.gy, l.rx, l.ry, hot, l.kind === "fire" ? "#efa15e" : "#ebbf76");
}
// Attach the core to the existing item plate so the lamp and its halo share its occlusion order.
export function fixture(g: G, l: Lamp, part: Daypart) {
  const { x, y, kind } = l, lit = part === "night";
  if (kind === "fire") return; // Flame and spill have their own shared slow animation.
  if (kind === "street" || kind === "window") {
    if (!lit) return;
    const small = l.rx <= 22;
    const w = kind === "window" ? l.pane!.w : small ? 7 : 12;
    falloff(g, x, y, Math.round(w * 1.15), Math.round(w * 0.8), 0.63, "#f5c36d");
    if (kind === "window") {
      const p = l.pane!;
      // Re-light panes only; even the tiny title windows keep a dark mullion.
      const inset = p.w < 8 ? 1 : 2;
      for (let row = 2; row < p.h - 2; row++) {
        if (Math.abs(row - Math.floor(p.h * 0.55)) < 2) continue;
        for (let col = inset; col < p.w - inset; col++) {
          if (p.w < 9 ? col === Math.floor(p.w / 2) : col >= 3 && (col - 3) % 8 === 0) continue;
          rect(g, p.x + col, p.y + row, 1, 1, row < p.h / 2 ? "#e5ad69" : "#ffdf9c");
        }
      }
    } else {
      const d = small ? 2 : 4;
      rect(g, x - d, y - d + 1, d * 2 + 1, d * 2, "#d59a55");
      rect(g, x - d + 1, y - d + 2, d * 2 - 1, d * 2 - 2, "#ffe5a0");
      rect(g, x, y, 1, small ? 2 : 4, "#fff3c2");
    }
  } else {
    if (lit) falloff(g, x, y + 3, 13, 8, 0.77, "#efb762");
    // A brass oil lamp on a table or an iron bracket just beside the mill door.
    const brass = pigment(part, "#b89660"), metal = pigment(part, "#514b43");
    if (kind === "sconce") rect(g, x - 6, y + 1, 6, 2, metal);
    rect(g, x - 2, y - 4, 5, 1, brass);
    rect(g, x - 3, y - 3, 7, 7, metal);
    rect(g, x - 2, y - 2, 5, 5, lit ? "#e2ab62" : pigment(part, "#b2b0a0"));
    if (lit) { rect(g, x, y - 2, 1, 3, "#fff2b8"); rect(g, x - 1, y, 3, 2, "#ffdf8e"); }
    rect(g, x - 1, y + 4, 3, 2, brass);
    rect(g, x - 4, y + 6, 9, 2, metal);
  }
}
export function cast(g: G, part: Daypart, kind: "tower" | "pine" | "lamp" | "house", x: number, foot: number, width: number, height: number) {
  const { dx, dy } = daylight[part];
  if (!dy) return;
  // Project a simple footprint silhouette in rows; the tower has a narrower belfry and spire.
  const length = Math.max(2, Math.round(height * dy));
  g.fillStyle = part === "morning" ? "rgba(58,79,83,.21)" : "rgba(82,61,67,.28)";
  for (let row = 0; row < length; row++) {
    const t = row / length, cx = x + dx * height * t;
    const k = kind === "tower" ? (t < 0.55 ? 0.82 : t < 0.79 ? 0.60 : 0.60 * (1 - t) / 0.21)
      : kind === "pine" ? (t < 0.13 ? 0.14 : (1 - t) * (0.84 + (Math.floor(t * 10) % 3) * 0.08))
      : kind === "lamp" ? (t < 0.68 ? 0.17 : 0.65 * (1 - (t - 0.68) / 0.40)) : 0.77 - t * 0.27;
    const w = Math.max(1, Math.round(width * k));
    g.fillRect(Math.round(cx - w / 2), Math.round(foot) + row, w, 1);
  }
}
export function windowBeam(g: G, part: Daypart, windowX: number, bars: boolean) {
  const { beamLength: h, beamSlant: dx, beamPower } = daylight[part];
  g.save();
  g.fillStyle = part === "night" ? "#c2d5ec" : part === "morning" ? "#fff0bb" : "#ffce88";
  const alpha = g.globalAlpha * beamPower;
  const panes = bars ? 5 : 3;
  for (let j = 0; j < h; j++) {
    const t = j / h, x = windowX + 2 + Math.round(t * dx), w = 22 + Math.round(4 * t);
    g.globalAlpha = alpha * (1 - 0.64 * t);
    if (Math.abs(t - 0.51) < 0.025) continue; // horizontal rail
    for (let p = 0; p < panes; p++) {
      const a = Math.round(p * w / panes), b = Math.round((p + 1) * w / panes);
      g.fillRect(x + a, BEAM_Y + j, b - a - (bars ? 2 : 1), 1);
    }
  }
  g.restore();
}
