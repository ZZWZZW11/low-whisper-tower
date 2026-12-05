import {
  TILE,
  maps,
  type Ground,
  type MapDef,
  type Place,
  type Prop,
} from "./world";
// All pigments, building silhouettes and low-resolution textures are drawn locally.
type G = CanvasRenderingContext2D;
const ink = "#323c3b",
  timber = "#594b3f",
  beam = "#806749",
  honey = "#c69d68",
  paper = "#e3d4ad",
  slate = "#415865",
  patina = "#728d89";
function cv(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function r(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function poly(g: G, c: string, ...pts: number[]) {
  g.fillStyle = c;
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
function noise(x: number, y: number) {
  let n = Math.imul(x + 871, 374761393) + Math.imul(y + 231, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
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
  g.fillStyle = light ? timber : "#f4dda5";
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
export function hands(g: G, x: number, y: number, rad: number) {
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
  for (const [ang, l] of [
    [96, rad * 0.49],
    [72, rad * 0.76],
  ]) {
    const t = (ang * Math.PI) / 180;
    line(
      g,
      x,
      y,
      Math.round(x + Math.sin(t) * l),
      Math.round(y - Math.cos(t) * l),
      ink,
      2,
    );
  }
  r(g, x - 1, y - 1, 4, 3, "#956843");
}
function tower(g: G, x: number, y: number, w: number, h: number) {
  g.save();
  g.translate(x, y);
  g.scale(w / 112, h / 144);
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
  hands(g, 55, 86, 16);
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
  const posts = Array.from({ length: 5 }, (_, i) =>
    Math.round(x + 8 + ((w - 16 - postW) * i) / 4),
  );
  const postH = yy - Math.round(wy); // Reach the foundation, including on short title silhouettes.
  for (const xx of posts) {
    r(g, xx, wy, postW, postH, beam);
    r(g, xx, wy, 1, postH, honey);
  }
  // Use the two outer bays; leave the middle bays for the entrance.
  for (const i of [0, 3]) {
    const left = posts[i] + postW,
      gap = posts[i + 1] - left,
      sill = gap < 13 ? 1 : 2,
      // Leave a pixel of wall between each sill end and the adjacent post.
      frameW = Math.min(24, Math.round(w * 0.16), gap - 2 * (sill + 1));
    windowBox(
      g,
      left + Math.round((gap - frameW) / 2),
      wy + Math.min(13, h * 0.12),
      frameW,
      Math.min(17, Math.round(h * 0.2)),
      id === "inn",
      id === "watch",
      sill,
    );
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
  if (label) sign(g, doorX, yy - dh - 21, label, id === "herbs");
  if (id === "inn") {
    r(g, x + w - 8, wy - 2, 16, 3, timber);
    r(g, x + w + 3, wy, 1, 5, timber);
    r(g, x + w - 1, wy + 4, 9, 16, "#9b6045");
    r(g, x + w + 2, wy + 7, 2, 8, "#e3c989");
  }
}
function pine(g: G, x: number, y: number, w: number, h: number, breeze = 0) {
  const cx = x + w / 2,
    trunkW = Math.max(3, Math.round(w * 0.1)),
    // The lowest bough ends at 80% of the height. Start behind it, not below it.
    trunkTop = Math.floor(y + h * 0.8) - 2;
  r(g, cx - trunkW / 2, trunkTop, trunkW, Math.round(y + h) - trunkTop, timber);
  for (let k = 2; k >= 0; k--) {
    const top = y + k * h * 0.16,
      half = w * (0.28 + k * 0.09),
      tip = cx + Math.round(breeze * (1 - k / 3));
    poly(
      g,
      k === 2 ? "#465b50" : "#526b5b",
      tip,
      top,
      cx + half,
      top + h * 0.48,
      cx - half,
      top + h * 0.48,
    );
    poly(
      g,
      k === 2 ? "#637963" : "#74866e",
      tip,
      top,
      cx - 2,
      top + h * 0.34,
      cx - half,
      top + h * 0.48,
    );
    r(g, cx - half, top + h * 0.48, half * 0.55, 2, "#87937a");
  }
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
function treeProp(p: Prop) {
  return p.kind === "pine";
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
            }
          }
        }
      } else if (t === "wood" || t === "deck") {
        for (let k = 0; k < 2; k++) {
          r(g, x, y + k * 8, 16, 1, "#877457");
          r(g, x + ((k + j) % 2) * 8, y + k * 8, 1, 8, "#947e60");
          r(g, x + 2 + n * 5, y + k * 8 + 3, n * 8 + 2, 1, "#b99c77");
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
        r(g, x + 2 + n * 8, y + 4 + n * 5, 4, 1, "#c5ba99");
        r(g, x + 8, y + 12, n * 6, 1, "#a2997e");
      } else if (t === "wall") {
        r(g, x, y + 1, 16, 2, "#999b88");
        r(g, x, y + 5, 16, 1, "#757a6b");
        r(g, x + 4 + (j % 2) * 7, y + 6, 1, 8, "#525e55");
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
  if (treeProp(p)) {
    pine(g, x - 7, y - 25, w + 14, h + 25);
    return;
  }
  // Furniture shadows are part of the object sprite; its foot rectangle remains the collision source.
  r(g, x + 2, y + h - 4, w - 2, 5, "#777663");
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
export function layers(id: Place) {
  const m = maps[id],
    base = cv(m.w * 16, m.h * 16),
    g = base.getContext("2d")!;
  ground(g, m);
  if (id === "town") {
    // A worn paving border, the tower's morning shadow and shallow stage steps belong to the ground plane.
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
    g.save();
    g.globalAlpha = 0.16;
    poly(
      g,
      slate,
      41 * 16 + 7,
      17 * 16,
      48 * 16,
      17 * 16,
      47 * 16,
      18 * 16 + 4,
      40 * 16 + 8,
      18 * 16 + 4,
    );
    g.restore();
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
    for (let y = 1; y < m.h; y += 2)
      for (let x = 0; x < m.w - 1; x += 2)
        if (m.ground[y * m.w + x] === "forest" && noise(x, y) > 0.23)
          pine(g, x * 16, y * 16 - 10, 28, 34);
    // Rushes on the riverbank and low bands of mist on the water, not over the road.
    for (let j = 0; j < m.h; j++)
      for (let i = 0; i < 15; i++) {
        const t = m.ground[j * m.w + i];
        if (t === "river" && noise(i, j) > 0.78) {
          g.save();
          g.globalAlpha = 0.25;
          r(g, i * 16 + 1, j * 16 + 3, 21, 2, "#c8d8c8");
          r(g, i * 16 + 6, j * 16 + 2, 9, 4, "#c8d8c8");
          g.restore();
        }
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
    for (let x = 3; x < m.w - 3; x += 7) {
      windowBox(g, x * 16, 7, 26, 14, id === "inn", id === "watch");
      if (id === "hall" || id === "watch") continue; // Local cloud shadow is drawn by Scenery.
      g.save();
      g.globalAlpha = 0.12;
      poly(
        g,
        "#f0dfa9",
        x * 16 + 1,
        32,
        x * 16 + 22,
        32,
        x * 16 + 45,
        66,
        x * 16 + 23,
        66,
      );
      g.restore();
    }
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
  const plates: Plate[] = m.props.map((p) => {
    const x = p.x * 16 - 12,
      y = p.y * 16 - 32,
      c = cv(p.w * 16 + 24, p.h * 16 + 40),
      ctx = c.getContext("2d")!;
    ctx.translate(-x, -y);
    item(ctx, p, m);
    return { image: c, x, y, depth: (p.y + p.h) * 16 - 2 };
  });
  return { base, plates };
}
export function wheelFrame(n: number) {
  const c = cv(41, 41);
  wheel(c.getContext("2d")!, 20, 20, 19, (n * Math.PI) / 32);
  return c;
}
const roadTop = 161,
  roadBottom = 270;
const roadEdges = (y: number) => {
  const depth = (y - roadTop) / (roadBottom - roadTop);
  return [300 + (230 - 300) * depth, 357 + (461 - 357) * depth] as const;
};
function titleLandscape() {
  const c = cv(480, 270),
    g = c.getContext("2d")!;
  r(g, 0, 0, 480, 270, "#c8d4c5");
  r(g, 0, 37, 480, 48, "#d7d9bd");
  r(g, 0, 75, 480, 55, "#e3d8b5");
  oval(g, 381, 49, 15, 15, "#f5e7c0");
  for (let layer = 0; layer < 3; layer++) {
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
  for (let i = 0; i < 45; i++) {
    let x = i * 13 - 8,
      y = 114 + noise(i, 20) * 13;
    pine(g, x, y - 16, 17, 25);
  }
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
  // Clouds, contrails of mist and a few birds are held in the distant valley, away from the sign.
  for (let i = 0; i < 32; i++) {
    const x = noise(i, 29) * 480,
      y = 11 + noise(i, 42) * 88;
    r(g, x, y, 6 + noise(i, 33) * 32, 1, "#d8dfcc");
  }
  tower(g, 291, 35, 93, 128);
  house(g, "herbs", 227, 124, 64, 44, 261);
  house(g, "hall", 382, 117, 83, 53, 421);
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
  house(g, "inn", 140, 143, 98, 70, 189);
  house(g, "herbs", 398, 148, 96, 70, 445);
  return c;
}
function titleDetails(g: G, t: number) {
  const flock = t % 17;
  if (flock < 6) {
    for (let i = 0; i < 3; i++) {
      const bx = 258 + flock * 5 + i * 5,
        by = 58 - flock * 2 - (i % 2) * 3;
      const wing = Math.floor(t * 4 + i) % 3 === 1 ? 1 : -1;
      r(g, bx, by + wing, 2, 1, "#859990");
      r(g, bx + 2, by, 2, 1, "#7e9389");
      r(g, bx + 4, by + wing, 2, 1, "#859990");
    }
  }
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
  const sway = (x: number) =>
    2 *
    Math.sin(t * 0.75 - x * 0.008) *
    Math.sin((Math.PI * (t % 11)) / 11) ** 2;
  for (let k = 0; k < 9; k++)
    pine(g, k * 29 - 32, 157 + (k % 3) * 6, 49, 81, sway(k * 29));
  pine(g, 442, 174, 66, 104, sway(442));
  pine(g, -31, 125, 98, 155, sway(-31));
  // Mirror the feet about the road at their depth, not about the screen center.
  const footY = 193,
    [left, right] = roadEdges(footY);
  for (const cx of [Math.round(left) - 6, Math.round(right) + 6]) {
    r(g, cx - 1, footY - 16, 3, 16, timber);
    panel(g, cx - 4, footY - 21, 8, 8, "#d7be89", paper);
    poly(g, ink, cx - 6, footY - 20, cx, footY - 25, cx + 6, footY - 20);
  }
}
export function titleArt() {
  const c = titleLandscape();
  titleDetails(c.getContext("2d")!, 0);
  return c;
}
export function animateTitle(c: HTMLCanvasElement) {
  const terrain = titleLandscape(),
    g = c.getContext("2d")!;
  let elapsed = 0,
    last = 0,
    lastFrame = -1,
    id = 0;
  function draw(now: number) {
    elapsed += last ? Math.min(now - last, 160) : 0;
    last = now;
    const frame = Math.floor(elapsed / 160);
    if (frame !== lastFrame) {
      g.drawImage(terrain, 0, 0);
      titleDetails(g, frame * 0.16);
      lastFrame = frame;
    }
    id = requestAnimationFrame(draw);
  }
  function visibility() {
    cancelAnimationFrame(id);
    last = 0;
    if (!document.hidden) id = requestAnimationFrame(draw);
  }
  visibility();
  document.addEventListener("visibilitychange", visibility);
  return () => {
    cancelAnimationFrame(id);
    document.removeEventListener("visibilitychange", visibility);
    g.drawImage(terrain, 0, 0);
    titleDetails(g, 0);
  };
}
