import { forestPineSize, streetPineSize, type Motif } from "./ambientModel";
import { pineStrip } from "./pineArt";
import { daylight, BEAM_PAD, BEAM_Y, HEARTH_RX, HEARTH_RY, type Daypart } from "./daylight";
import { falloff, gradeSprite, windowBeam } from "./lightArt";
const beamSize: [number, number] = [BEAM_PAD + daylight.afternoon.beamSlant + 29, daylight.afternoon.beamLength];
const sizes: Record<Exclude<Motif, "pine" | "forestPine">, [number, number]> = {
  flag: [19, 17],
  flower: [32, 14],
  fronds: [32, 16],
  reed: [15, 15],
  grass: [12, 10],
  current: [16, 12],
  foam: [16, 10],
  ring: [21, 9],
  fire: [32, 20],
  glow: [2 * HEARTH_RX + 1, 2 * HEARTH_RY + 1],
  steam: [10, 19],
  herbs: [22, 22],
  paper: [10, 8],
  sun: beamSize,
  barsLight: beamSize,
  mote: [46, 35],
  flour: [46, 35],
  wet: [24, 12],
  butterfly: [9, 8],
  bird: [10, 8],
  flight: [12, 10],
  dust: [12, 10],
  bent: [12, 10],
};
// Each strip is painted once. No filter, vector stroke, or fractional translation at runtime.
export function filmstrip(kind: Motif, part: Daypart) {
  if (kind === "pine" || kind === "forestPine") {
    const { w, h } = kind === "pine" ? streetPineSize : forestPineSize;
    return pineStrip(w, h, part);
  }
  const [w, h] = sizes[kind], count = kind === "sun" || kind === "barsLight" ? 1 : 8,
    sheet = document.createElement("canvas");
  sheet.width = count * w;
  sheet.height = h;
  const g = sheet.getContext("2d")!;
  const dot = (x: number, y: number, ww: number, hh: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), ww, hh);
  };
  const stitch = (x: number, y: number, u: number, v: number, c: string) => {
    const n = Math.max(1, Math.abs(u - x), Math.abs(v - y));
    for (let k = 0; k <= n; k++)
      dot(x + ((u - x) * k) / n, y + ((v - y) * k) / n, 1, 1, c);
  };
  for (let f = 0; f < count; f++) {
    g.save();
    g.translate(f * w, 0);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    const wave = Math.sin((f * Math.PI) / 4),
      sway = f / 7;
    switch (kind) {
      case "flag": // Every weft stays sewn to the same horizontal crossbar.
        for (let j = 0; j < 15; j++) {
          const dx = Math.round((j / 14) ** 1.5 * f),
            width = 11 - Math.max(0, j - 11);
          dot(dx, j, width, 1, j % 6 === 3 ? "#987661" : "#906c58");
          dot(dx, j, 2, 1, "#785d50");
          if (j < 11) dot(dx + width - 2, j, 1, 1, "#ac8666");
          if (j >= 3 && j <= 8) dot(dx + 4, j, j === 5 ? 4 : 2, 1, "#dac190");
          if (j > 10) dot(dx + 9, j, 2, 1, "#826353");
        }
        break;
      case "flower":
        // A continuous bank of foliage, with individual flowers cresting in the wind.
        for (let i = 0; i < 9; i++) {
          const root = 2 + i * 3,
            y = 4 + ((i * 5) % 4),
            x = root + Math.round(sway * (1 + (i % 3)));
          stitch(root, 11, x, y + 2, "#667d5c");
          dot(x - 1, y, 4, 4, "#788b65");
          dot(x - 2, y + 2, 4, 3, "#788b65");
          dot(x, y - 1, 2, 2, i % 3 === 1 ? "#d3b271" : "#b8bd90");
        }
        break;
      case "grass":
      case "bent":
      case "reed":
      case "fronds": {
        const reeds = kind === "reed",
          blooming = kind === "fronds",
          n = blooming ? 9 : reeds ? 5 : 4;
        for (let i = 0; i < n; i++) {
          const x = 1 + i * (blooming ? 3 : 2),
            base = h - (blooming ? 4 : 2),
            height = 2 + ((i * 7) % 5) + (blooming || reeds ? 4 : 0);
          const bend =
            kind === "bent"
              ? Math.round(4 * (1 - sway))
              : Math.round(sway * (2 + (i % 3)));
          const tipX = x + bend + (i % 2),
            tipY =
              base -
              height +
              (kind === "bent" ? Math.round(3 * (1 - sway)) : 0);
          stitch(x, base, x + 1, base - 2, "#687959");
          stitch(
            x + 1,
            base - 2,
            tipX,
            tipY,
            blooming ? "#617652" : reeds ? "#82916f" : "#929d77",
          );
          if (blooming) {
            dot(tipX - 2, tipY + 2, 3, 2, "#7c9069");
            dot(tipX, tipY, 3, 2, i % 3 ? "#b7b983" : "#d0b173");
            dot(tipX, tipY - 1, 2, 1, "#d6c88c");
          }
          if (reeds) dot(tipX - 1, tipY - 1, 2, 3, "#a79572");
        }
        break;
      }
      case "current":
      case "foam": {
        const foam = kind === "foam";
        for (let i = 0; i < 3; i++) {
          const y = (i * 4 + f) % h,
            x = (i * 7 + Math.floor(f / 2)) % 12;
          dot(x, y, foam ? 4 : 3 + i, 1, foam ? "#c7d0bc" : "#a6bbad");
          if (foam) dot(x - 2, y + 1, 2, 1, "#97aea0");
        }
        break;
      }
      case "ring":
        if (f < 7) {
          for (const k of [f, f - 3])
            if (k > 0) {
              const rx = 1 + k * 1.35,
                ry = k * 0.45;
              for (let j = 0; j < 28; j++) {
                const a = (j * Math.PI) / 14;
                if (j % 9 !== 1)
                  dot(
                    10 + Math.cos(a) * rx,
                    4 + Math.sin(a) * ry,
                    1,
                    1,
                    k === f ? "#93aea1" : "#849d90",
                  );
              }
            }
        }
        break;
      case "fire":
        dot(1, 16, 29, 3, "#694a3e");
        dot(3, 16, 10, 1, "#b6784d");
        dot(17, 17, 11, 1, "#cd8b56");
        for (let i = 0; i < 5; i++) {
          const x = 2 + i * 6,
            height =
              7 +
              Math.round((5 * (1 + Math.sin(f * 0.785 + i * 2.4))) / 2) +
              (i % 2) * 3;
          for (let j = 0; j < height; j++) {
            const a = j / height,
              dx = Math.round(a * a * 2 * Math.sin(i + f * 0.785));
            dot(
              x + dx + Math.floor(a * 2),
              15 - j,
              Math.max(1, 6 - Math.floor(a * 6)),
              1,
              j < height * 0.5 ? "#d99250" : "#b97349",
            );
          }
          dot(x + 2, 12 + (i % 2), 2, 4, "#f0ca83");
        }
        break;
      case "glow":
        falloff(g, HEARTH_RX, HEARTH_RY, HEARTH_RX, HEARTH_RY, daylight[part].fire * (0.94 + 0.06 * wave), "#efa15e");
        break;
      case "steam":
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 6; j++) {
            const y = 17 - ((f * 2 + i * 9 + j) % 18);
            dot(
              4 + i + 2 * Math.sin((y + f) * 0.48),
              y,
              2,
              1,
              `rgba(236,223,193,${0.12 + 0.34 * (y / 18)})`,
            );
          }
        break;
      case "herbs":
        dot(5, 0, 8, 2, "#a28a61");
        dot(8, 2, 3, 3, "#826c4d");
        for (let i = 0; i < 5; i++) {
          const x = 3 + i * 3 + Math.round(sway * ((i % 3) + 1)),
            y = 14 + ((i * 3) % 7);
          stitch(9, 4, x, y, "#61765b");
          dot(x - 2, y - 4, 3, 4, "#7b9068");
          dot(x, y - 2, 2, 4, i % 2 ? "#a1a177" : "#89946a");
        }
        break;
      case "paper":
        dot(0, 3, 10, 4, "#dfcfa8");
        dot(2, 4, 4, 1, "#978e73");
        if (f > 1) {
          const n = Math.ceil(f / 2);
          dot(10 - n, 5, n, 2, "#aca083");
          for (let j = 0; j < n; j++) dot(9 - j, 3 - j, j + 1, 1, "#eee0bf");
        }
        break;
      case "sun":
      case "barsLight":
        g.translate(0, -BEAM_Y);
        windowBeam(g, part, BEAM_PAD, kind === "barsLight");
        break;
      case "mote":
      case "flour":
        for (let i = 0; i < (kind === "mote" ? 2 : 5); i++) {
          const y = (i * 11 + f * 2) % 32;
          dot(
            3 + y * 0.65 + ((i * 7) % 16) + Math.sin(i + f * 0.785) * 1.5,
            y + 1,
            (i % 2) + 1,
            1,
            "rgba(237,222,186,.57)",
          );
        }
        break;
      case "wet": {
        const x = 3 + f * 2;
        dot(x, 9 - Math.floor(Math.abs(f - 4) * 0.6), 3, 1, "#b0b7a0");
        dot(x + 3, 8, 2, 1, "#899c8d");
        break;
      }
      case "butterfly": {
        const a = f % 4 === 1 || f % 4 === 2 ? 1 : 3;
        dot(4 - a, 2, a, 3, "#e3cb85");
        dot(5, 1, a, 3, "#d4ae71");
        dot(3, 5, 2, 1, "#a39267");
        dot(4, 3, 1, 3, "#716b53");
        break;
      }
      case "bird": {
        const y = f === 5 ? 1 : 2,
          peck = f < 2 ? 2 : 0;
        dot(1, y + 3, 2, 1, "#5f6355");
        dot(2, y + 1, 5, 3, "#706f5c");
        dot(3, y + 1, 3, 1, "#aa9b7d");
        dot(6, y - 1 + peck, 3, 3, "#646757");
        dot(8, y + peck, 2, 1, "#bda67a");
        dot(7, y - 1 + peck, 1, 1, "#384943");
        dot(4, y + 4, 1, 1, "#695a49");
        break;
      }
      case "flight": {
        const wing = [0, 1, 3, 5, 6, 4, 2, 1][f];
        dot(4, 4, 5, 2, "#677366");
        stitch(5, 4, 1, wing, "#526158");
        stitch(7, 4, 10, wing - 1, "#59675c");
        dot(8, 3, 2, 1, "#7e8270");
        break;
      }
      case "dust":
        for (let i = 0; i < 3; i++) {
          dot(
            5 + (i - 1) * (1 + sway * 4),
            7 - sway * (2 + i) + (i % 2) * 2,
            f < 4 ? 2 : 1,
            1,
            `rgba(212,197,156,${0.82 * (1 - sway)})`,
          );
        }
        break;
    }
    g.restore();
  }
  if (kind !== "fire" && kind !== "glow" && kind !== "sun" && kind !== "barsLight")
    gradeSprite(sheet, part);
  return { sheet, w, h, count };
}
