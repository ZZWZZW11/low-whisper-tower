import {
  TILE,
  maps,
  type Ground,
  type MapDef,
  type Place,
  type Prop,
} from "./world";
import { daylight, facadeLights, facadePanes, lampsOf, postsOf, roomWindows, streetLamp, type Daypart } from "./daylight";
import { fixture, lightPool, pigment } from "./lightArt";
import { CLOUD_H, CLOUD_W, cloudScroll, directLight, skies, windAt, wrap, type WeatherClock } from "./weather";
import { cloudBank, drawCast, luminary, mist, pineLight, PLAZA_X, PLAZA_Y, skyClouds, type Caster } from "./weatherArt";
import { deflectionRotation, dial, handAngles, handMount, STOPPED_MINUTE, type RoamClock } from "./roamClock";
import { fieldNoise as noise, pinePose } from "./ambientModel";
import { pineStrip } from "./pineArt";
// All pigments, building silhouettes and low-resolution textures are drawn locally.
type G = CanvasRenderingContext2D;
const ink = "#323c3b",
  timber = "#594b3f",
  beam = "#806749",
  honey = "#c69d68",
  paper = "#e3d4ad",
  slate = "#415865",
  patina = "#728d89";
const tones = new WeakMap<G, Daypart>();
const color = (g: G, c: string) => pigment(tones.get(g) ?? "morning", c);
function cv(w: number, h: number, part: Daypart = "morning") {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  tones.set(c.getContext("2d")!, part);
  return c;
}
function r(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = color(g, c);
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function poly(g: G, c: string, ...pts: number[]) {
  g.fillStyle = color(g, c);
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fill();
}
function line(
  g: G,
  x: number,
  y: number,
  a: number,
  b: number,
  c: string,
  w = 1,
) {
  const dx = a - x,
    dy = b - y,
    n = Math.max(1, Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= n; i++)
    r(g, x + (dx * i) / n, y + (dy * i) / n, w, w, c);
}
function oval(g: G, x: number, y: number, rx: number, ry: number, c: string) {
  for (let j = -ry; j <= ry; j++) {
    const k = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry))));
    r(g, x - k, y + j, k * 2 + 1, 1, c);
  }
}
function panel(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  c: string,
  light: string,
  dark = ink,
) {
  r(g, x, y, w, h, dark);
  r(g, x + 1, y + 1, w - 2, h - 3, c);
  r(g, x + 1, y + 1, w - 2, 1, light);
}
function wood(g: G, x: number, y: number, w: number, h: number, c = beam) {
  panel(g, x, y, w, h, c, honey);
  for (let j = 5; j < h - 2; j += 5) {
    r(g, x + 2, y + j, w - 4, 1, "#695542");
    r(g, x + 5 + ((j * 7) % Math.max(1, w - 12)), y + j - 2, 5, 1, "#ac8760");
  }
}
function sign(g: G, x: number, y: number, s: string, light = false) {
  g.font = "bold 11px SimSun, serif";
  const w = 12 * s.length + 8;
  panel(
    g,
    x - w / 2,
    y,
    w,
    16,
    light ? "#d9c49a" : "#344946",
    light ? "#f1dcab" : "#9c9b78",
    timber,
  );
  g.fillStyle = color(g, light ? timber : "#f4dda5");
  g.textAlign = "center";
  g.fillText(s, x, y + 12);
}
function windowBox(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  bright = false,
  bars = false,
  sill = 2,
) {
  const inset = w < 8 ? 1 : 3;
  panel(g, x, y, w, h, bright ? "#b98b59" : "#75918b", beam, timber);
  r(g, x + inset, y + 3, w - 2 * inset, h - 7, bright ? "#e5c88c" : "#a6b4a0");
  for (let j = 3; j < w - 2; j += bars ? 4 : 8)
    r(g, x + j, y + 2, bars ? 2 : 1, h - 4, timber);
  r(g, x + 1, y + Math.floor(h * 0.55), w - 2, 2, timber);
  r(g, x - sill, y + h, w + 2 * sill, 2, beam);
}
function roof(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: string[],
) {
  const [shadow, body, lit] = colors;
  poly(
    g,
    shadow,
    x + 8,
    y,
    x + w - 8,
    y,
    x + w,
    y + h,
    x + w + 2,
    y + h + 3,
    x - 2,
    y + h + 3,
    x,
    y + h,
  );
  for (let j = 0; j < h; j++) {
    const d = Math.round(8 * (1 - j / h));
    r(g, x + d, y + j, w - 2 * d, 1, body);
  }
  for (let row = 1; row < h; row += 5) {
    const inset = Math.ceil(8 * (1 - row / h));
    r(g, x + inset, y + row, w - 2 * inset, 1, lit);
    for (let col = inset + 3 + (row % 2) * 4; col < w - inset - 7; col += 10) {
      r(g, x + col, y + row + 1, 1, 3, shadow);
      r(g, x + col + 2, y + row + 1, 4, 1, lit);
    }
  }
  r(g, x + 7, y - 2, w - 14, 3, shadow);
  r(g, x + 8, y - 2, w - 16, 1, lit);
  r(g, x - 3, y + h, w + 6, 3, shadow);
  r(g, x - 2, y + h, w + 4, 1, lit);
}
const blueRoof = ["#354950", "#506876", "#79908e"],
  redRoof = ["#513e39", "#825942", "#ab7955"],
  greenRoof = ["#364b48", "#526b60", "#7d9080"];
function clockFace(g: G, x: number, y: number, rad: number) {
  oval(g, x, y, rad + 2, rad + 2, ink);
  oval(g, x, y, rad, rad, "#b9955f");
  oval(g, x, y, rad - 2, rad - 2, "#e6d6a7");
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    r(
      g,
      x + Math.sin(a) * (rad - 4),
      y - Math.cos(a) * (rad - 4),
      i % 3 === 0 ? 2 : 1,
      2,
      "#6a6556",
    );
  }
}
// Kept independent of the stonework: the investigation can explicitly display the stopped dial.
export function hands(g: G, x: number, y: number, rad: number, minute = STOPPED_MINUTE) {
  const angles = handAngles(minute);
  for (const [angle, length, thick, color] of [
    [angles.hour, rad * .49, 2, ink], [angles.minute, rad * .78, 1, "#4f493a"],
  ] as const) {
    line(g, x, y, Math.round(x + Math.sin(angle) * length), Math.round(y - Math.cos(angle) * length), color, thick);
  }
  r(g, x - 1, y - 1, 3, 3, "#87643f");
  r(g, x, y, 1, 1, "#e2c28d");
}
// One small mutable map texture; advancing a minute never creates or rebuilds a map plate.
export function paintHands(g: G, part: Daypart, minute: number, deflection?: number) {
  tones.set(g, part);
  g.clearRect(0, 0, 2 * dial.r, 2 * dial.r);
  hands(g, dial.r, dial.r, dial.r, minute);
  if (deflection !== undefined) {
    const angle = deflectionRotation(deflection) * Math.PI / 180;
    const x = Math.round(dial.r - Math.sin(angle) * (dial.r - 3));
    const y = Math.round(dial.r + Math.cos(angle) * (dial.r - 3));
    line(g, dial.r, dial.r, x, y, '#95502e');
    oval(g, x, y, 2, 2, '#71432e');
    r(g, x - 1, y - 1, 2, 2, '#d39a59');
    r(g, dial.r, dial.r, 1, 1, paper);
  }
}
function tower(g: G, x: number, y: number, w: number, h: number) {
  g.save();
  g.translate(x, y);
  g.scale(w / dial.towerW, h / dial.towerH);
  r(g, 17, 130, 81, 12, "#676b63");
  r(g, 11, 137, 91, 6, "#a29b82");
  r(g, 7, 141, 99, 3, "#686d64");
  panel(g, 22, 62, 68, 75, "#b9b199", "#dad1ac");
  r(g, 79, 66, 10, 69, "#8b9283");
  for (let j = 71; j < 136; j += 9) {
    r(g, 24, j, 54, 1, "#a49f88");
    for (let k = 0; k < 3; k++)
      r(g, 29 + k * 18 + (j % 2) * 7, j - 5, 1, 5, "#a5a18c");
  }
  panel(g, 43, 111, 25, 27, "#564e41", "#c3b388");
  oval(g, 55, 112, 12, 8, timber);
  r(g, 45, 111, 21, 25, "#554f42");
  r(g, 55, 111, 1, 25, ink);
  r(g, 59, 124, 2, 2, honey);
  panel(g, 25, 40, 62, 36, "#a19779", "#e0c99e");
  for (const xx of [30, 52, 75]) {
    r(g, xx, 43, 8, 20, "#364445");
    r(g, xx + 2, 43, 2, 18, "#586961");
  }
  roof(g, 16, 61, 80, 8, blueRoof);
  clockFace(g, dial.x, dial.y, dial.r);
  roof(g, 9, 32, 94, 13, blueRoof);
  poly(g, "#40565a", 17, 32, 55, 7, 95, 32);
  poly(g, "#6b807b", 17, 32, 55, 7, 48, 32);
  line(g, 13, 34, 55, 7, "#a0aa93", 2);
  line(g, 55, 7, 99, 34, ink, 2);
  r(g, 29, 103, 9, 2, "#879387");
  r(g, 70, 101, 9, 2, "#879387");
  for (const xx of [24, 80]) {
    r(g, xx, 72, 3, 64, "#9d9b87");
    r(g, xx + 1, 75, 1, 57, "#d3c6a5");
  }
  for (const xx of [22, 40, 65, 85]) {
    r(g, xx, 44, 3, 16, beam);
    r(g, xx + 1, 44, 1, 14, "#d0bd95");
  }
  for (const xx of [21, 32, 72, 84]) {
    r(g, xx, 42, 3, 5, timber);
    r(g, xx, 45, 6, 2, timber);
  }
  line(g, 27, 31, 55, 9, "#a2ab93");
  line(g, 55, 10, 82, 31, "#81958a");
  r(g, 54, 0, 3, 10, timber);
  r(g, 51, 1, 8, 2, "#bb985e");
  g.restore();
}
function house(
  g: G,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  doorX: number,
  label?: string,
) {
  const ry = h * 0.36,
    wy = y + ry + 8,
    yy = y + h;
  r(g, x + 3, yy - 6, w - 3, 7, "#777965");
  panel(
    g,
    x + 4,
    wy,
    w - 8,
    yy - wy - 3,
    id === "watch" ? "#9a9f91" : id === "herbs" ? "#d2c6a1" : "#baaa89",
    paper,
  );
  r(g, x + w - 15, wy + 3, 10, yy - wy - 7, "#99957c");
  r(g, x + 5, yy - 11, w - 10, 5, "#7d8173");
  if (id === "herbs") {
    // Keep the herb boxes against the facade rather than below a distant house.
    const boxY = Math.min(wy + 33, yy - 6);
    for (let k = 0; k < 5; k++)
      r(g, x + 7 + k * 5, boxY, 4, 6, k % 2 ? patina : "#bdc2a3");
  }
  const postW = 3;
  const posts = postsOf(x, w);
  const postH = yy - Math.round(wy); // Reach the foundation, including on short title silhouettes.
  for (const xx of posts) {
    r(g, xx, wy, postW, postH, beam);
    r(g, xx, wy, 1, postH, honey);
  }
  // Use the two outer bays; leave the middle bays for the entrance.
  for (const pane of facadePanes(x, y, w, h)) {
    windowBox(g, pane.x, pane.y, pane.w, pane.h, id === "inn", id === "watch", pane.sill);
  }
  const roofColors =
    id === "inn" || id === "mill"
      ? redRoof
      : id === "herbs"
        ? greenRoof
        : blueRoof;
  if (id === "inn" || id === "mill") {
    panel(g, x + w * 0.76, y + 3, 10, 20, "#8e8370", "#bbb5a0");
    r(g, x + w * 0.76 - 2, y + 2, 14, 3, ink);
  }
  roof(g, x, y + 5, w, ry + 2, roofColors);
  const dh = Math.min(30, Math.round(h * 0.35));
  panel(g, doorX - 10, yy - dh - 4, 21, dh, ink, beam);
  r(g, doorX - 7, yy - dh, 14, dh - 4, "#353c35");
  r(g, doorX - 7, yy - dh, 3, dh - 4, "#65533e");
  r(g, doorX - 11, yy - 5, 23, 3, "#d0bc95");
  r(g, doorX - 13, yy - 2, 27, 2, "#9d967d");
  // A polished middle tread, with darker stone and moss at the sheltered ends.
  r(g, doorX - 5, yy - 4, 11, 2, '#ded0ae');
  r(g, x + 5, yy - 2, Math.max(2, doorX - x - 20), 2, '#5e695a');
  r(g, x + 8, yy - 3, 6, 1, '#82906f');
  if (label) sign(g, doorX, yy - dh - 21, label, id === "herbs");
  if (id === "inn") {
    const sx = x + w - 8;
    r(g, sx, wy - 2, 18, 3, timber);
    r(g, sx + 3, wy + 1, 1, 5, ink);
    r(g, sx + 13, wy + 1, 1, 5, ink);
    // Split lip, bowl, and short foot: a cup even without its lettering.
    r(g, sx, wy + 6, 10, 3, honey);
    r(g, sx + 13, wy + 6, 4, 3, honey);
    r(g, sx + 1, wy + 9, 15, 4, '#956744');
    r(g, sx + 3, wy + 13, 11, 3, beam);
    r(g, sx + 7, wy + 16, 3, 2, timber);
    r(g, sx + 4, wy + 18, 9, 2, honey);
  } else if (id === 'herbs') {
    r(g, x + 3, wy - 1, 21, 2, timber);
    for (const [offset, length] of [[5, 7], [12, 4], [19, 9]]) {
      r(g, x + offset, wy + 1, 1, length, honey);
      r(g, x + offset - 2, wy + length, 5, 5, '#55664b');
      r(g, x + offset, wy + length + 2, 3, 5, '#899265');
    }
  } else if (id === 'watch') {
    r(g, doorX + 13, yy - dh - 5, 11, 2, ink);
    r(g, doorX + 21, yy - dh - 3, 1, 4, ink);
    panel(g, doorX + 17, yy - dh + 1, 9, 11, '#bba67b', '#90978a');
    r(g, doorX + 21, yy - dh + 3, 1, 7, slate);
    r(g, doorX - 14, yy, 29, 2, '#767a70');
  }
}
function titlePine(g: G, x: number, y: number, w: number, h: number, part: Daypart, frame: number) {
  const { sheet } = pineStrip(w, h, part);
  g.drawImage(sheet, frame * w, 0, w, h, Math.round(x), Math.round(y), w, h);
}
function wheel(g: G, x: number, y: number, rad: number, angle: number) {
  oval(g, x, y, rad, rad, "#493f36");
  oval(g, x, y, rad - 2, rad - 2, "#ae8b5c");
  oval(g, x, y, rad - 5, rad - 5, "#546b66");
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + angle,
      xx = Math.round(x + Math.cos(a) * (rad - 2)),
      yy = Math.round(y + Math.sin(a) * (rad - 2));
    line(g, x, y, xx, yy, "#6f573f", 3);
    line(g, x, y, xx, yy, "#c8a26e");
    r(g, xx - 3, yy - 2, 6, 4, beam);
  }
  oval(g, x, y, 4, 4, timber);
  r(g, x - 1, y - 1, 2, 2, honey);
}
const floors: Record<Ground, string> = {
  forest: "#73846c",
  river: "#72928f",
  shore: "#8f9982",
  grass: "#a6ab86",
  road: "#b5ab8c",
  square: "#a4aba0",
  deck: "#a58b66",
  wood: "#aa8b68",
  flag: "#a7a394",
  court: "#a0a684",
  wall: "#5c655d",
  sill: "#cfbc94",
};
function ground(g: G, m: MapDef) {
  for (let j = 0; j < m.h; j++)
    for (let i = 0; i < m.w; i++) {
      const n = noise(i, j),
        t = m.ground[j * m.w + i],
        x = i * TILE,
        y = j * TILE;
      const wornLane = m.id === 'town' && ((i >= 20 && i <= 44 && Math.abs(j - 23) <= (n > .58 ? 1 : 0)) || (Math.abs(i - 20) < 1 && j >= 20 && j <= 23));
      r(g, x, y, 16, 16, floors[t]);
      if (t === "square" || t === "flag") {
        const base =
          t === "square"
            ? ["#b1b7a9", "#aab2a6", "#aeb2a4"]
            : ["#b6af9c", "#b4ab97", "#afa995"];
        for (let k = 0; k < 2; k++) {
          const off = (i + j + k) % 2 ? 8 : 0;
          for (let z = -1; z < 2; z++) {
            const a = Math.max(0, 16 * z + off),
              b = Math.min(16, 16 * z + off + 15);
            if (b > a) {
              r(
                g,
                x + a,
                y + k * 8 + 1,
                b - a,
                6,
                base[Math.floor(noise(i * 3 + z, j + k) * 3)],
              );
              if (n > 0.77) r(g, x + a, y + k * 8 + 1, b - a, 1, "#c0c2af");
              if (wornLane && b - a > 5) r(g, x + a + 2, y + k * 8 + 2, b - a - 4, 3, '#bcc0af');
            }
          }
        }
      } else if (t === "wood" || t === "deck") {
        for (let k = 0; k < 2; k++) {
          r(g, x, y + k * 8, 16, 1, "#877457");
          r(g, x + ((k + j) % 2) * 8, y + k * 8, 1, 8, "#947e60");
          r(g, x + 2 + n * 5, y + k * 8 + 3, n * 8 + 2, 1, "#b99c77");
        }
        // Per-plank tone drift so the floor does not read as one repeated tile.
        const tone = noise(i * 5 + 1, j * 3 + 2);
        if (tone > 0.72 || tone < 0.26) {
          g.save();
          g.globalAlpha = 0.16;
          r(g, x, y + (i % 2) * 8 + 1, 16, 7, tone > 0.5 ? "#caa97a" : "#5f4a36");
          g.restore();
        }
      } else if (t === "grass" || t === "forest" || t === "court") {
        for (let k = 0; k < 4; k++) {
          const a = noise(i * 7 + k, j) * 13,
            b = noise(i, j * 3 + k) * 13;
          r(
            g,
            x + a,
            y + b,
            2 + (k % 2),
            1,
            t === "forest" ? "#697e69" : "#97a17d",
          );
          if (k === 1 && n > 0.6) {
            r(g, x + a + 1, y + b - 2, 1, 3, "#849575");
            r(g, x + a + 2, y + b - 1, 2, 1, "#b6ba91");
          }
        }
        if (n > 0.945) {
          r(g, x + 9, y + 5, 2, 2, "#d6c596");
          r(g, x + 6, y + 8, 1, 1, paper);
        }
      } else if (t === "river" || t === "shore") {
        r(
          g,
          x + n * 5,
          y + 3,
          6 + n * 5,
          1,
          t === "river" ? "#a6b8a7" : "#bac0a0",
        );
        r(g, x + 5, y + 12, n * 8, 1, "#627f7b");
      } else if (t === "road") {
        if (wornLane) {
          r(g, x + 1 + n * 3, y + n * 4, 9 + n * 3, 4, '#cbbb99');
          r(g, x + 4, y + 3 + n * 4, 7, 1, '#d0c3a3');
        }
        r(g, x + 2 + n * 8, y + 4 + n * 5, 4, 1, "#c5ba99");
        r(g, x + 8, y + 12, n * 6, 1, "#a2997e");
      } else if (t === "wall") {
        r(g, x, y + 1, 16, 2, "#999b88");
        r(g, x, y + 5, 16, 1, "#757a6b");
        r(g, x + 4 + (j % 2) * 7, y + 6, 1, 8, "#525e55");
      }
    }
}
// Each room hangs something on the back wall between its windows so the four interiors read differently.
function wallDecor(g: G, id: Place, m: MapDef) {
  for (const wx of roomWindows(m)) {
    const cx = wx + 69;
    if (cx > m.w * 16 - 24) continue;
    const seed = wx / 16;
    if (id === "herbs") {
      r(g, cx - 9, 6, 18, 1, timber);
      r(g, cx - 9, 7, 18, 1, beam);
      [-6, 0, 6].forEach((dx, k) => {
        const leaf = ["#7f9c6e", "#a3a867", "#8d6f8f"][(k + seed) % 3];
        r(g, cx + dx, 8, 1, 4, "#6b5a3e");
        r(g, cx + dx - 2, 12, 5, 7, leaf);
        r(g, cx + dx - 1, 13, 2, 3, "#c9cf9f");
        r(g, cx + dx - 1, 19, 3, 2, leaf);
      });
    } else if (id === "watch") {
      panel(g, cx - 10, 5, 20, 17, "#9a7c55", "#b8996e", timber);
      r(g, cx - 8, 8, 7, 9, paper);
      r(g, cx + 1, 7, 7, 10, "#d9c8a0");
      for (let y = 10; y < 16; y += 2) {
        r(g, cx - 7, y, 5, 1, "#8a7a5c");
        r(g, cx + 2, y - 1, 5, 1, "#8a7a5c");
      }
      r(g, cx - 5, 8, 1, 1, "#a4443c");
      r(g, cx + 4, 7, 1, 1, "#a4443c");
    } else if (id === "hall") {
      r(g, cx - 8, 5, 16, 1, beam);
      r(g, cx - 7, 6, 14, 17, "#6c4f5a");
      r(g, cx - 7, 6, 14, 1, "#8a6573");
      r(g, cx - 4, 23, 3, 2, "#6c4f5a");
      r(g, cx + 1, 23, 3, 2, "#6c4f5a");
      r(g, cx - 2, 10, 4, 5, "#d4b574");
      r(g, cx - 3, 14, 6, 2, "#d4b574");
      r(g, cx, 16, 1, 1, "#d4b574");
    } else if (id === "inn") {
      r(g, cx - 1, 3, 2, 3, timber);
      panel(g, cx - 9, 6, 18, 12, "#8a6540", "#a98557", timber);
      r(g, cx - 4, 9, 6, 6, "#d9c9a0");
      r(g, cx - 4, 8, 6, 1, "#f0e8d0");
      r(g, cx + 2, 10, 2, 3, "#d9c9a0");
      r(g, cx - 3, 12, 4, 1, "#a89873");
    } else if (id === "mill") {
      for (let y = 6; y < 20; y += 3)
        for (let x = cx - 8; x < cx + 8; x += 3)
          r(g, x + (y % 2), y, 1, 1, "#8d7a58");
      r(g, cx - 8, 5, 17, 1, timber);
    }
  }
}
function item(g: G, p: Prop, m: MapDef) {
  const x = p.x * 16,
    y = p.y * 16,
    w = p.w * 16,
    h = p.h * 16;
  const k = p.kind;
  if (["herbs", "inn", "watch", "hall", "mill"].includes(k)) {
    house(g, k, x, y, w, h, x + (Math.floor(p.w / 2) + 0.5) * 16, p.label);
    return;
  }
  if (k === "tower") {
    tower(g, x, y, w, h);
    return;
  }
  // Furniture shadows are part of the object sprite; its foot rectangle remains the collision source.
  if (k === 'barrels') {
    for (let i = 0; i < w; i += 16) oval(g, x + i + 8, y + h - 1, 6, 2, '#615f4f');
  } else if (k === 'bench' || k === 'stool') {
    for (const foot of [3, w - 6]) r(g, x + foot - 1, y + h, 6, 2, '#625f50');
  } else r(g, x + 2, y + h - 4, w - 2, 5, "#777663");
  if (
    k === "bench" ||
    k === "stool" ||
    k === "rack" ||
    k === "dining" ||
    k === "desk" ||
    k === "bar" ||
    k === "counter"
  ) {
    r(g, x + 3, y + 5, 3, h - 4, timber);
    r(g, x + w - 6, y + 5, 3, h - 4, timber);
    wood(g, x + 1, y + 1, w - 2, h - 5, k === "desk" ? "#967451" : beam);
    if (k === "bench") {
      r(g, x + 1, y, w - 2, 3, "#c3a075");
      r(g, x + 1, y + 4, w - 2, 2, timber);
      r(g, x + 7, y + 2, Math.floor(w / 3), 1, '#d4ad7d');
    }
    if (k === "rack") {
      for (let a = 4; a < w - 4; a += 6) {
        r(g, x + a, y + 1, 3, 8, "#79835a");
        r(g, x + a + 2, y + 2, 2, 5, "#a99b5d");
      }
    }
    if (k === "bar") {
      for (let a = 3; a < w - 5; a += 13) {
        r(g, x + a, y + h - 14, 9, 8, "#735e47");
        r(g, x + a + 1, y + h - 14, 8, 1, honey);
      }
      for (let a = 4; a < 24; a += 6) {
        r(g, x + a, y + 4, 4, 6, "#647965");
        r(g, x + a + 1, y + 1, 2, 4, "#91a187");
      }
    }
    if (k === "dining") {
      r(g, x + w * 0.4, y + 1, w * 0.17, h - 6, "#bfa582");
      r(g, x + w * 0.4 + 2, y + 2, 1, h - 8, "#9d7b5e");
      for (const xx of [0.18, 0.79]) {
        oval(g, (x + w * xx) | 0, (y + h * 0.52) | 0, 5, 3, "#e1d1ad");
        oval(g, (x + w * xx) | 0, (y + h * 0.52) | 0, 3, 1, "#a88d65");
      }
    }
    if (["desk", "dining", "bar", "counter"].includes(k)) {
      if (m.id !== "watch" || k !== "desk") {
        r(g, x + w * 0.24, y + 4, 9, 5, paper);
        r(g, x + w * 0.24 + 2, y + 5, 4, 1, "#8c8a75");
      }
      oval(g, x + w * 0.7, y + 6, 3, 2, k === "bar" ? "#ac8961" : "#c7b99b");
      r(g, x + w * 0.7 - 2, y + 2, 4, 4, "#80715d");
      if (k === "bar") {
        const cupX = x + Math.floor(w * 0.7);
        r(g, cupX - 3, y + 2, 6, 5, "#b6b9a1");
        r(g, cupX - 2, y + 2, 4, 1, "#6d5843");
        r(g, cupX + 3, y + 3, 2, 2, "#d2c9a6");
      }
    }
    return;
  }
  if (k === "shelf") {
    wood(g, x, y, w, h);
    for (let j = 2; j < h - 7; j += 12) {
      r(g, x + 2, y + j, w - 4, 9, "#595343");
      for (let a = 4; a < w - 5; a += 7) {
        const c = ["#a49a72", "#768c7b", "#ad8260", "#90988a"][
          Math.floor(noise(a, j) * 4)
        ];
        r(g, x + a + 1, y + j + 1, 2, 3, c);
        r(g, x + a, y + j + 4, 5, 5, c);
        r(g, x + a + 1, y + j + 5, 2, 3, "#c0b79b");
      }
    }
    return;
  }
  if (k === "drawers" || k === "archive") {
    wood(g, x, y, w, h, beam);
    for (let j = 3; j < h - 7; j += 9)
      for (let i = 3; i < w - 11; i += 14) {
        if (k === "drawers") {
          panel(g, x + i, y + j, 13, 9, "#b0916a", "#ccac80", timber);
          r(g, x + i + 5, y + j + 4, 3, 2, paper);
        } else {
          r(g, x + i, y + j, 12, 8, "#504c40");
          for (let a = 1; a < 10; a += 3)
            r(
              g,
              x + i + a,
              y + j + 1,
              2,
              6,
              ["#929d88", "#bb9972", "#cbb895"][(a + j) % 3],
            );
        }
      }
    return;
  }
  if (k === "partition" || k === "bars") {
    panel(
      g,
      x,
      y + 1,
      w,
      h - 3,
      k === "bars" ? "#7d847b" : "#958871",
      "#c1b49a",
    );
    if (k === "bars") {
      for (let a = 2; a < w; a += 6) r(g, x + a, y + 1, 2, h - 3, ink);
      for (let b = 8; b < h; b += 12) r(g, x, y + b, w, 2, ink);
    } else {
      for (let a = 2; a < w; a += 16) r(g, x + a, y + 2, 2, h - 4, beam);
      r(g, x, y + 1, w, 3, timber);
    }
    return;
  }
  if (k === "barrels" || k === "sacks" || k === "boxes" || k === "cart") {
    for (let j = 0; j < h; j += 16)
      for (let i = 0; i < w; i += 16) {
        if (k === "boxes" || k === "cart") {
          wood(g, x + i, y + j, 15, 15);
          line(g, x + i + 3, y + j + 3, x + i + 12, y + j + 11, honey);
        } else {
          oval(
            g,
            x + i + 8,
            y + j + 9,
            7,
            7,
            k === "sacks" ? "#c2ab7f" : timber,
          );
          oval(
            g,
            x + i + 8,
            y + j + 5,
            6,
            3,
            k === "sacks" ? "#a99571" : honey,
          );
          r(
            g,
            x + i + 2,
            y + j + 10,
            12,
            2,
            k === "sacks" ? "#ab936c" : "#657269",
          );
        }
      }
    return;
  }
  if (k === "wheel" || k === "millstone") {
    const rad = (Math.min(w, h) * 0.42) | 0;
    if (k === "wheel") return;
    oval(g, x + w / 2, y + h / 2 + 3, rad + 7, rad - 2, "#60675e");
    oval(g, x + w / 2, y + h / 2, rad + 7, rad - 2, "#adae96");
    oval(g, x + w / 2, y + h / 2, rad - 3, rad - 9, "#949783");
    r(g, x + w / 2 - 2, y + h / 2 - 4, 5, 7, timber);
    r(g, x + w / 2, y + h / 2 - 3, w * 0.39, 3, honey);
    return;
  }
  if (k === "planter") {
    panel(g, x, y + 5, w, h - 5, "#938f79", "#c9c2a2");
    return;
  }
  if (k === "bunting") {
    r(g, x + 7, y - 21, 3, 36, timber);
    r(g, x + 3, y - 20, 12, 2, honey);
    return;
  }
  if (k === "well") {
    oval(g, x + 16, y + 21, 15, 8, "#797c6d");
    r(g, x + 1, y + 13, 31, 8, "#9d9d86");
    oval(g, x + 16, y + 13, 15, 8, "#cac5a6");
    oval(g, x + 16, y + 13, 11, 5, "#556d69");
    r(g, x + 2, y - 2, 3, 19, beam);
    r(g, x + 26, y - 2, 3, 19, beam);
    roof(g, x - 1, y - 12, 34, 11, blueRoof);
    return;
  }
  if (k === "flowers" || k === "reed") {
    r(g, x + 2, y + h - 5, w - 4, 4, beam);
    return;
  }
  if (k === "fire") {
    panel(g, x + 3, y, w - 6, h - 3, "#786858", "#ada288");
    r(g, x + 8, y + 6, w - 16, h - 12, ink);
    return;
  }
  if (k === "notice" || k === "roadpost") {
    r(g, x + w * 0.45, y - 5, 4, h + 4, timber);
    wood(g, x, y - 9, w, 16);
    if (k === "notice") {
      r(g, x + 3, y - 6, 10, 9, paper);
      r(g, x + 16, y - 5, 8, 7, "#d3c49f");
      r(g, x + 5, y - 3, 6, 1, beam);
    } else {
      r(g, x + 3, y - 5, 10, 2, paper);
      r(g, x + 8, y + 2, 5, 1, honey);
    }
    return;
  }
  if (k === "lamp" || k === "bell") {
    r(g, x + 7, y - 12, 3, h + 11, timber);
    if (k === "lamp") {
      panel(g, x + 2, y - 17, 13, 12, "#d5bd86", paper);
      poly(g, ink, x, y - 16, x + 9, y - 23, x + 17, y - 16);
    } else {
      r(g, x + 1, y - 13, 14, 3, beam);
      oval(g, x + 4, y - 4, 4, 5, "#a58c53");
      r(g, x - 1, y, 10, 2, honey);
    }
    return;
  }
  if (k === "cot") {
    wood(g, x, y, w, h);
    panel(g, x + 3, y + 4, w - 6, h - 9, "#90978b", "#c1c0a8");
    r(g, x + 6, y + 7, w - 12, 6, paper);
    return;
  }
}
export type Plate = {
  image: HTMLCanvasElement;
  x: number;
  y: number;
  depth: number;
};
export function layers(id: Place, part: Daypart, lamps = lampsOf(maps[id])) {
  const m = maps[id],
    base = cv(m.w * 16, m.h * 16, part),
    g = base.getContext("2d")!;
  ground(g, m);
  if (id === "town") {
    // Only permanent paving and stage steps go in the cached terrain.
    for (let j = 15; j < 29; j++) {
      r(g, 34 * 16, j * 16, 2, 16, "#909e91");
      r(g, 56 * 16 - 2, j * 16, 2, 16, "#909e91");
    }
    for (let i = 34; i < 56; i++) {
      for (const yy of [15, 29]) {
        r(g, i * 16, yy * 16 - 1, 15, 2, "#c3c4af");
        r(g, i * 16, yy * 16 + 1, 15, 1, "#8e9b90");
      }
    }
    for (let k = 0; k < 3; k++) {
      r(
        g,
        52 * 16 - 3,
        22 * 16 - 3 + k * 2,
        4 * 16 + 6,
        1,
        k % 2 ? beam : "#c2b48e",
      );
    }
    // scored circular paving and four compass insets mark the square without UI
    const cx = 44 * 16 + 8,
      cy = 22 * 16 + 8;
    for (let i = 0; i < 128; i++) {
      const a = (i * Math.PI) / 64;
      r(g, cx + Math.cos(a) * 48, cy + Math.sin(a) * 26, 2, 1, "#8b998e");
    }
    for (let i = -2; i <= 2; i++) {
      r(g, cx - 3 + Math.abs(i), cy + i, 6 - Math.abs(i) * 2, 1, "#839488");
    }
  } else {
    const ww = m.w * 16,
      hh = m.h * 16;
    // Insets, woven runners and ward-specific details live on the floor (not invisible obstacles).
    const mat = (
      x: number,
      y: number,
      w: number,
      h: number,
      c: string,
      trim: string,
    ) => {
      r(g, x + 1, y + 2, w, h, "#776752");
      r(g, x, y, w, h, c);
      for (const k of [2, 5]) {
        r(g, x + k, y + k, w - k * 2, 1, trim);
        r(g, x + k, y + h - k - 1, w - k * 2, 1, trim);
        r(g, x + k, y + k, 1, h - k * 2, trim);
        r(g, x + w - k - 1, y + k, 1, h - k * 2, trim);
      }
      for (let a = 9; a < w - 7; a += 8) {
        r(g, x + a, y + 8, 2, 2, trim);
        r(g, x + a, y + h - 10, 2, 2, trim);
      }
      for (let a = 3; a < w - 2; a += 4) {
        r(g, x + a, y - 2, 1, 2, trim);
        r(g, x + a, y + h, 1, 2, trim);
      }
    };
    if (id === "hall")
      mat(11 * TILE - 17, 9 * TILE, 34, 7 * TILE, "#7c7970", "#b4a382");
    // Anchor each rug to its own table; the inn’s two dining sets are staggered.
    for (const p of m.props) {
      if (id === "inn" && p.kind === "dining")
        mat(
          (p.x - 1) * TILE,
          (p.y - 1) * TILE - 6,
          (p.w + 2) * TILE,
          (p.h + 2) * TILE + 12,
          "#8c6653",
          "#bb9971",
        );
      if (id === "watch" && p.kind === "desk")
        mat(
          (p.x - 1) * TILE,
          (p.y - 1) * TILE,
          (p.w + 2) * TILE,
          (p.h + 2) * TILE,
          "#737e77",
          "#a1a291",
        );
    }
    if (id === "herbs")
      mat(9 * 16, 10 * 16, 4 * 16, 2 * 16, "#82907a", "#b3b398");
    if (id === "mill") {
      for (let n = 0; n < 190; n++) {
        const a = noise(n, 8) * Math.PI * 2,
          rad = 25 + noise(n, 53) * 48;
        r(
          g,
          175 + Math.cos(a) * rad,
          149 + Math.sin(a) * rad * 0.6,
          1 + noise(n, 11) * 2,
          1,
          "#c5ae86",
        );
      }
    }
    for (const x of roomWindows(m))
      windowBox(g, x, 7, 26, 14, id === "inn", id === "watch");
    wallDecor(g, id, m);
    for (let y = 32; y < hh - 16; y++) {
      const dark = y < 38 ? 0.16 * (1 - (y - 32) / 6) : 0;
      if (dark) {
        g.fillStyle = `rgba(52,56,48,${dark})`;
        g.fillRect(16, y, ww - 32, 1);
      }
    }
    for (let y = 35; y < hh - 20; y += 24) {
      r(g, 4, y, 7, 3, "#a39b83");
      r(g, ww - 11, y, 7, 3, "#a39b83");
    }
    const cx = Math.floor(m.w / 2) * 16;
    r(g, cx - 3, hh - 18, 22, 4, "#b3a380");
    r(g, cx, hh - 16, 16, 16, "#ccb38a");
    for (let k = 0; k < 3; k++) {
      r(g, cx + 1, hh - 13 + k * 4, 14, 1, "#9f896c");
    }
  }
  for (const d of m.doors) {
    r(g, d.x * 16, d.y * 16 + 13, 16, 2, "#bcaa80");
  }
  for (const lamp of lamps) {
    if (lamp.kind !== "fire") {
      g.save();
      if (id !== "town") { // Clip light to the room floor, not the surrounding walls.
        g.beginPath(); g.rect(TILE, 2 * TILE, (m.w - 2) * TILE, (m.h - 3) * TILE); g.clip();
      }
      lightPool(g, lamp, part);
      g.restore();
    }
    if (!lamp.owner) fixture(g, lamp, part); // The mill door bracket belongs to the wall.
  }
  const plates: Plate[] = m.props.filter(p => p.kind !== "pine").map((p) => {
    const x = p.x * 16 - 12,
      y = p.y * 16 - 32,
      c = cv(p.w * 16 + 24, p.h * 16 + 40, part),
      ctx = c.getContext("2d")!;
    ctx.translate(-x, -y);
    item(ctx, p, m);
    for (const lamp of lamps) if (lamp.owner === p) fixture(ctx, lamp, part);
    return { image: c, x, y, depth: (p.y + p.h) * 16 - 2 };
  });
  return { base, plates };
}
export function wheelFrame(n: number, part: Daypart) {
  const c = cv(41, 41, part);
  wheel(c.getContext("2d")!, 20, 20, 19, (n * Math.PI) / 32);
  return c;
}
const roadTop = 161,
  roadBottom = 270;
const roadEdges = (y: number) => {
  const depth = (y - roadTop) / (roadBottom - roadTop);
  return [300 + (230 - 300) * depth, 357 + (461 - 357) * depth] as const;
};
type Backdrop = { sky: HTMLCanvasElement; ridges: HTMLCanvasElement[]; valley: HTMLCanvasElement; buildings: HTMLCanvasElement };
const titleCache = new Map<Daypart, Backdrop>();
const titleHouses = [
  ["herbs", 227, 124, 64, 44, 261], ["hall", 382, 117, 83, 53, 421],
  ["inn", 140, 143, 98, 70, 189], ["herbs", 398, 148, 96, 70, 445],
] as const;
const titleTrees: [number, number, number, number][] = [
  ...Array.from({length: 9}, (_, k): [number, number, number, number] => [k * 29 - 32, 157 + (k % 3) * 6, 49, 81]),
  [442, 174, 66, 104], [-31, 125, 98, 155],
];
const titleFootY = 193;
const [leftEdge, rightEdge] = roadEdges(titleFootY);
const titleLamps = [Math.round(leftEdge) - 6, Math.round(rightEdge) + 6].map(cx => streetLamp(cx, titleFootY - 18, titleFootY, true));
const titleCasts: Caster[] = [
  { kind: "tower", x: 337, foot: 163, w: 93, h: 100 },
  ...titleTrees.map(([x, y, w, h]): Caster => ({ kind: "pine", x: x + w / 2, foot: y + h, w, h })),
  ...titleLamps.map((l): Caster => ({ kind: "lamp", x: l.x, foot: titleFootY, w: 9, h: 25 })),
  ...titleHouses.map(([, x, y, w, h]): Caster => ({ kind: "house", x: x + w / 2, foot: y + h, w, h: h * .5 })),
];
const landscapeX = (x: number) => PLAZA_X + (x - 337) * 2;
const landscapeY = (y: number) => PLAZA_Y + (y - 163) * 2;
function titleLandscape(part: Daypart) {
  const cached = titleCache.get(part);
  if (cached) return cached;
  const c = cv(480, 270, part), ridges: HTMLCanvasElement[] = [];
  let g = c.getContext("2d")!;
  const sky = daylight[part].sky;
  // Sky and luminous bodies have their own colors, not the terrain's pigment grade.
  const wash = g.createLinearGradient(0, 0, 0, 100);
  wash.addColorStop(0, sky[0]);
  wash.addColorStop(.58, sky[1]);
  wash.addColorStop(1, sky[2]);
  g.fillStyle = wash;
  g.fillRect(0, 0, c.width, c.height);
  if (part === "night") {
    for (let i = 0; i < 47; i++) {
      g.fillStyle = i % 5 ? "#8096a6" : "#c6d2cf";
      g.fillRect(Math.round(noise(i, 11) * 478), Math.round(noise(i, 56) * 82), i % 7 ? 1 : 2, 1);
    }
    g.fillStyle = "#d6dfd2";
    for (let j = -10; j <= 10; j++) {
      const half = Math.round(Math.sqrt(100 - j * j));
      g.fillRect(390 - half, 32 + j, 2 * half + 1, 1);
    }
    g.fillStyle = "#b8c9c6"; g.fillRect(386, 28, 4, 2); g.fillRect(392, 36, 3, 2);
  } else {
    const [sx, sy] = luminary[part];
    oval(g, sx, sy, 19, 19, "rgba(255,232,179,.27)");
    oval(g, sx, sy, 15, 15, "#f5e7c0");
  }
  for (let layer = 0; layer < 3; layer++) {
    const ridge = cv(480, 145, part); ridges.push(ridge); g = ridge.getContext("2d")!;
    const col = ["#afc1b3", "#9eafa1", "#81978b"][layer];
    for (let x = 0; x < 480; x += 3) {
      const y =
        79 +
        layer * 11 +
        Math.sin(x * 0.019 + layer) * 12 +
        Math.sin(x * 0.033 + layer * 2) * 8 +
        noise(x, layer) * 2;
      r(g, x, y, 3, 144 - y, col);
    }
  }
  const valley = cv(480, 270, part); g = valley.getContext("2d")!;
  r(g, 0, 138, 480, 132, "#93a18b");
  for (let i = 0; i < 19; i++) {
    const x = i * 29 - 9,
      y = 117 + noise(i, 8) * 14;
    r(g, x + 2, y + 8, 25, 11, "#a9ad98");
    poly(
      g,
      i % 3 ? "#768a82" : "#938c73",
      x - 1,
      y + 8,
      x + 5,
      y + 1,
      x + 22,
      y + 1,
      x + 31,
      y + 8,
    );
    r(g, x + 8, y + 11, 3, 4, "#83968a");
    r(g, x + 19, y + 11, 3, 4, "#83968a");
  }
  poly(g, "#a9bcac", 0, 170, 265, 148, 480, 159, 480, 166, 279, 156, 0, 200);
  for (let i = 0; i < 56; i++)
    r(g, i * 11, 166 + Math.sin(i) * 6, 8, 1, "#ced0b6");
  const [nearL, nearR] = roadEdges(roadBottom),
    [farL, farR] = roadEdges(roadTop);
  poly(
    g,
    "#aea68b",
    nearL,
    roadBottom,
    farL,
    roadTop,
    farR,
    roadTop,
    nearR,
    roadBottom,
  );
  for (let k = 0; k < 11; k++) {
    const y = 167 + k * k * 0.94;
    const [l, rr] = roadEdges(y);
    r(g, l, y, rr - l, 1, "#989781");
    for (let a = 0; a < 4; a++)
      r(
        g,
        l + ((rr - l) * (a + (k % 2) * 0.5)) / 4,
        y,
        1,
        Math.max(1, k),
        "#a19c84",
      );
  }
  for (const lamp of titleLamps) lightPool(g, lamp, part);
  for (const [id, x, y, w, h] of titleHouses) {
    for (const l of facadeLights(id, x, y, w, h)) lightPool(g, l, part);
  }
  const buildings = cv(480, 270, part); g = buildings.getContext("2d")!;
  tower(g, 291, 35, 93, 128);
  for (const [id, x, y, w, h, door] of titleHouses) {
    house(g, id, x, y, w, h, door);
    for (const l of facadeLights(id, x, y, w, h)) fixture(g, l, part);
  }
  // The roadside fixtures do not overlap the foreground trees; keep their halos in the cached landscape.
  const footY = titleFootY;
  for (const lamp of titleLamps) {
    const cx = lamp.x;
    r(g, cx - 1, footY - 16, 3, 16, timber);
    panel(g, cx - 4, footY - 21, 8, 8, "#d7be89", paper);
    poly(g, ink, cx - 6, footY - 20, cx, footY - 25, cx + 6, footY - 20);
    fixture(g, lamp, part);
  }
  const plates = { sky: c, ridges, valley, buildings };
  titleCache.set(part, plates);
  return plates;
}
function titleBirds(g: G, t: number, part: Daypart) {
  tones.set(g, part);
  const flock = t % 17;
  if (part !== "night" && flock < 6) {
    for (let i = 0; i < 3; i++) {
      const bx = 258 + flock * 5 + i * 5,
        by = 58 - flock * 2 - (i % 2) * 3;
      const wing = Math.floor(t * 4 + i) % 3 === 1 ? 1 : -1;
      r(g, bx, by + wing, 2, 1, "#859990");
      r(g, bx + 2, by, 2, 1, "#7e9389");
      r(g, bx + 4, by + wing, 2, 1, "#859990");
    }
  }
}
function titleDetails(g: G, t: number, part: Daypart, still: boolean) {
  // Thin wisps start at the inn chimney, underneath the foreground treetops.
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.22 + i / 3) % 1;
    const sx = 220 + phase * 7 + Math.sin(phase * 8) * 2,
      sy = 145 - phase * 26;
    g.globalAlpha = 0.46 * Math.sin(Math.PI * phase);
    r(g, sx, sy, 3 + phase * 5, 2, "#ede7cb");
    r(g, sx + 2, sy - 1, 3, 1, "#ebdfc3");
  }
  g.globalAlpha = 1;
  for (const [x, y, w, h] of titleTrees) {
    const wx = landscapeX(x + w / 2), wy = landscapeY(y + h), breeze = windAt(part, t, wx, wy);
    titlePine(g, x, y, w, h, part, still ? 0 : pinePose(t, wx, breeze));
    if (part === "morning") {
      g.globalAlpha = directLight(part, t, wx, wy) * (.51 + .49 * breeze);
      g.drawImage(pineLight(), Math.round(x + w * .33), Math.round(y + .24 * h), Math.round(w * .84), Math.round(h * .62));
      g.globalAlpha = 1;
    }
  }
}
const titleDial = handMount(291, 35, 93, 128);
function drawTitle(g: G, plates: Backdrop, part: Daypart, t: number, still: boolean, minute: number) {
  tones.set(g, part);
  g.imageSmoothingEnabled = false;
  g.drawImage(plates.sky, 0, 0);
  skyClouds(g, part, t);
  titleBirds(g, t, part);
  plates.ridges.forEach((ridge, i) => {
    g.drawImage(ridge, 0, 0);
    if (i > 1 || part === "afternoon") return;
    const wisp = mist(part, i), step = i ? 170 : 141, slide = wrap(t * (i ? 3.4 : 1.2) + i * 80, step);
    g.globalAlpha = part === "night" ? .22 : i ? .62 : .49;
    for (let x = Math.round(slide) - step; x < 480; x += step) {
      const y = Math.round(79 + i * 15 + 4 * Math.sin(x * .016 + i));
      g.drawImage(wisp, x, y, wisp.width + 52, wisp.height);
    }
    g.globalAlpha = 1;
  });
  // Behind the cottages but in front of the ridges, never over the roofs.
  for (let i = 0; i * 13 - 8 < 480; i++) {
    const x = i * 13 - 8, y = 98 + noise(i, 20) * 13, wx = landscapeX(x);
    titlePine(g, x, y, 17, 25, part, still ? 0 : pinePose(t, wx, windAt(part, t, wx, landscapeY(y)), 1));
  }
  g.drawImage(plates.valley, 0, 0);
  if (part !== "night") {
    for (const p of titleCasts) drawCast(g, part, p, directLight(part, t, landscapeX(p.x), landscapeY(p.foot)));
  }
  {
    // The valley floor begins at the far bank. Don't create a screen-wide rectangular shadow edge.
    g.save(); g.beginPath(); g.moveTo(0, 191); g.lineTo(265, 151); g.lineTo(480, 163);
    g.lineTo(480, 270); g.lineTo(0, 270); g.closePath(); g.clip();
    g.globalAlpha = skies[part].shade * .75;
    const bw = CLOUD_W / 2, bh = CLOUD_H / 2, dx = wrap(337 + (cloudScroll(part, t) - PLAZA_X) / 2, bw);
    const dy = Math.round(163 - PLAZA_Y / 2);
    for (let x = Math.round(dx) - bw; x < 480; x += bw) for (let y = dy; y < 270; y += bh)
      g.drawImage(cloudBank(part === 'night'), x, y, bw, bh);
    g.restore();
  }
  g.drawImage(plates.buildings, 0, 0);
  g.save(); g.translate(titleDial.x, titleDial.y); g.scale(titleDial.sx, titleDial.sy);
  hands(g, dial.r, dial.r, dial.r, minute);
  g.restore();
  titleDetails(g, t, part, still);
}
export function titleArt(part: Daypart, t: number, still: boolean, minute = STOPPED_MINUTE) {
  const c = cv(480, 270, part);
  drawTitle(c.getContext("2d")!, titleLandscape(part), part, t, still, minute);
  return c;
}
export function animateTitle(c: HTMLCanvasElement, part: Daypart, weather: WeatherClock, clock: RoamClock, still: boolean) {
  const terrain = titleLandscape(part), g = c.getContext("2d")!;
  let last = -1, priorMinute = -1, raf = 0, timer = 0;
  function draw() {
    if (document.hidden) return;
    const t = weather.read(part, still), minute = clock.minute();
    if (t !== last || minute !== priorMinute) {
      drawTitle(g, terrain, part, t, still, minute);
      last = t; priorMinute = minute;
    }
    if (!still) raf = requestAnimationFrame(draw);
    else {
      const ms = clock.nextChangeMs();
      if (ms !== null) timer = window.setTimeout(draw, ms);
    }
  }
  function cancel() { cancelAnimationFrame(raf); clearTimeout(timer); }
  function visibility() {
    cancel();
    // Schedule after the session clock's visibility listener has run.
    if (!document.hidden) raf = requestAnimationFrame(draw);
  }
  visibility();
  document.addEventListener("visibilitychange", visibility);
  return () => { cancel(); document.removeEventListener("visibilitychange", visibility); };
}
