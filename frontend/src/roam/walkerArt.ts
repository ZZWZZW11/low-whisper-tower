import type { Face } from "./world";

// Hand-drawn player cels share the same bottom-centre foot anchor.
export function figure(facing: Face, step: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 18;
  canvas.height = 24;
  const g = canvas.getContext("2d")!;
  const ink = "#303c36",
    hair = "#493e30",
    skin = "#dfad77",
    light = "#f3cd93",
    cloth = "#366267",
    shade = "#29494f",
    edge = "#63877c",
    strap = "#e2c38b";
  const r = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const side = facing === "left" || facing === "right",
    back = facing === "up";
  if (facing === "left") {
    g.translate(18, 0);
    g.scale(-1, 1);
  }
  const boot = (x: number, y: number) => {
    r(x, y - 4, 3, 4, ink);
    r(x, y - 4, 2, 2, "#56605a");
    r(x - (side ? 0 : 1), y - 1, 4, 2, "#584c3d");
    r(x + (side ? 2 : -1), y - 1, 2, 1, "#a48c63");
  };
  if (side) {
    boot(7 - step * 2, 22 - (step < 0 ? 1 : 0));
    boot(8 + step * 2, 22 - (step > 0 ? 1 : 0));
  } else {
    boot(5, 22 - (step > 0 ? 2 : 0));
    boot(10, 22 - (step < 0 ? 2 : 0));
  }
  r(side ? 6 : 4, 11, side ? 7 : 10, 7, ink);
  r(side ? 7 : 5, 11, side ? 5 : 8, 6, cloth);
  r(6, 11, side ? 3 : 6, 1, edge);
  r(6, 16, side ? 5 : 7, 2, shade);
  const arm = (x: number, y: number) => {
    r(x, y, 3, 5, shade);
    r(x, y, 2, 3, cloth);
    r(x, y + 4, 2, 2, skin);
  };
  if (!side) {
    arm(3, 11 + step);
    arm(13, 11 - step);
  }
  for (let i = 0; i < 6; i++) r(back ? 5 + i : 11 - i, 10 + i, 2, 2, strap);
  r(back ? 10 : 4, 15, 5, 4, "#75583a");
  r(back ? 10 : 4, 15, 5, 2, "#d7b67c");
  r(back ? 12 : 6, 16, 1, 1, "#f5d7a1");
  if (side) arm(7 - step, 11 + (step < 0 ? 1 : 0));
  r(7, 9, 4, 2, skin);
  r(5, 3, 8, 7, hair);
  r(4, 4, 10, 4, hair);
  if (!back) {
    r(side ? 8 : 6, 5, side ? 5 : 7, 4, skin);
    r(side ? 12 : 8, 7, 2, 1, light);
    if (side) r(13, 6, 1, 2, skin);
    r(side ? 11 : 7, 6, 1, 1, ink);
    if (!side) r(11, 6, 1, 1, ink);
    r(5, 4, side ? 4 : 7, 1, hair);
  } else {
    r(5, 7, 8, 2, "#514634");
    r(6, 8, 6, 1, "#68593e");
  }
  r(5, 1, 7, 3, "#405853");
  r(4, 3, 10, 2, "#53756b");
  r(5, 2, 6, 1, "#839584");
  r(side ? 7 : 4, 4, side ? 8 : 10, 1, "#2c4542");
  return canvas;
}
