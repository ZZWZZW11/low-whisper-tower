// Tiny hand-drawn cels: the foot anchor is the bottom centre in every frame.
export type Facing = "up" | "right" | "down" | "left";
export type FigurePose = "stand" | "bend" | "seat" | "seatBreath";
const FIGURE_HEIGHT = 24,
  STAFF_CAP_Y = 2;
export const STAFF_HEAD_HEIGHT = FIGURE_HEIGHT - STAFF_CAP_Y;
export function figure(
  facing: Facing = "down",
  step = 0,
  staff = false,
  idle: "still" | "breath" | "blink" = "still",
  watch = false,
  pose: FigurePose = "stand",
) {
  const c = document.createElement("canvas");
  c.width = 18;
  c.height = FIGURE_HEIGHT;
  const g = c.getContext("2d")!;
  const ink = "#303c36",
    hair = staff ? "#72553d" : "#493e30",
    skin = "#dfad77",
    light = "#f3cd93",
    cloth = staff ? "#937247" : watch ? "#424e76" : "#366267",
    shade = staff ? "#6a5139" : watch ? "#2c314b" : "#29494f",
    edge = staff ? "#ba945e" : watch ? "#8386aa" : "#63877c",
    strap = watch ? "#bc995f" : "#e2c38b";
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
  const lowered = pose !== "stand", seated = pose === "seat" || pose === "seatBreath";
  if (lowered) {
    // Draw thighs across the seat, then shins and toe caps, independently of the coat.
    const leg = (hip: number, knee: number, y: number, toe: number) => {
      const top = back ? y - 2 : y;
      r(Math.min(hip, knee), top - 2, Math.abs(knee - hip) + 3, 4, ink);
      r(Math.min(hip, knee) + 1, top - 2, Math.abs(knee - hip) + 1, 2, "#68736a");
      r(knee, top, 3, back ? 2 : 4, "#444d48");
      const sole = back ? top - 1 : top + 3;
      r(Math.min(knee, toe), sole, 3 + Math.abs(toe - knee), 2, "#584c3d");
      r(toe, sole, 2, 1, "#aa9066");
    };
    const reach = seated ? 3 : 1;
    leg(side ? 7 : 5, side ? 8 + reach : 5 - reach + 1, 18, side ? 10 + reach : 4 - reach);
    leg(side ? 8 : 9, side ? 9 + reach : 9 + reach - 1, 19, side ? 11 + reach : 10 + reach);
  } else if (side) {
    boot(7 - step * 2, 22 - (step < 0 ? 1 : 0));
    boot(8 + step * 2, 22 - (step > 0 ? 1 : 0));
  } else {
    boot(5, 22 - (step > 0 ? 2 : 0));
    boot(10, 22 - (step < 0 ? 2 : 0));
  }
  g.save();
  if (lowered) g.translate(side && seated ? -1 : 0, pose === "seat" ? 3 : pose === "seatBreath" ? 2 : 1);
  r(side ? 6 : 4, 11, side ? 7 : 10, lowered ? 6 : 7, ink);
  r(side ? 7 : 5, 11, side ? 5 : 8, lowered ? 5 : 6, cloth);
  r(6, 11, side ? 3 : 6, 1, edge);
  r(6, 16, side ? 5 : 7, 2, shade);
  const arm = (x: number, y: number) => {
    r(x, y, 3, 5, shade);
    r(x, y, 2, 3, cloth);
    r(x, y + 4, 2, 2, skin);
  };
  if (!side && !lowered) {
    arm(3, 11 + step);
    arm(13, 11 - step);
  }
  if (staff) {
    const dy = idle === "breath" ? -1 : 0;
    r(7, 10, 1, 5, "#c8a472");
    r(11, 10, 1, 5, "#c8a472");
    r(6, 13 + dy, 7, 6 - dy, "#b28751");
    r(6, 13 + dy, 7, 1, "#d4ae74");
    r(8, 15, 3, 2, "#927045");
  } else {
    for (let i = 0; i < 6; i++) r(back ? 5 + i : 11 - i, 10 + i, 2, 2, strap);
    r(back ? 10 : 4, 15, 5, 4, "#75583a");
    r(back ? 10 : 4, 15, 5, 2, "#d7b67c");
    r(back ? 12 : 6, 16, 1, 1, "#f5d7a1");
  }
  if (lowered) {
    const sleeve = (x: number, hand: number) => {
      r(x, 12, 3, 4, shade); r(x, 12, 2, 3, cloth);
      r(Math.min(x, hand), 15, Math.abs(x - hand) + 2, 2, edge);
      r(hand, 16, 2, 2, skin);
    };
    if (side) sleeve(7, seated ? 13 : 10);
    else { sleeve(3, 5); sleeve(12, 10); }
  } else if (side) arm(7 - step, 11 + (step < 0 ? 1 : 0));
  r(7, 9, 4, 2, skin);
  r(5, 3, 8, 7, hair);
  r(4, 4, 10, 4, hair);
  if (!back) {
    r(side ? 8 : 6, 5, side ? 5 : 7, 4, skin);
    r(side ? 12 : 8, 7, 2, 1, light);
    if (side) r(13, 6, 1, 2, skin);
    if (idle !== "blink") {
      r(side ? 11 : 7, 6, 1, 1, ink);
      if (!side) r(11, 6, 1, 1, ink);
    } else {
      r(7, 7, 2, 1, "#ad7954");
      r(11, 7, 2, 1, "#ad7954");
    }
    r(5, 4, side ? 4 : 7, 1, hair);
  } else {
    r(5, 7, 8, 2, "#514634");
    r(6, 8, 6, 1, "#68593e");
  }
  if (staff) {
    r(5, STAFF_CAP_Y, 8, 2, "#514a3d");
    r(4, 3, 10, 2, "#796b52");
    r(4, 4, 10, 1, "#ab946c");
  } else {
    r(5, 1, 7, 3, "#405853");
    r(4, 3, 10, 2, "#53756b");
    r(5, 2, 6, 1, "#839584");
    r(side ? 7 : 4, 4, side ? 8 : 10, 1, "#2c4542");
  }
  if (watch) {
    r(5, 1, 8, 3, "#41445c");
    r(4, 3, 10, 2, "#252e45");
    if (!back) r(side ? 11 : 8, 2, 2, 2, "#efc577");
    r(side ? 10 : 4, 13, 3, 4, "#8c7045");
    r(side ? 11 : 5, 14, 1, 2, "#f5ca78");
  }
  g.restore();
  return c;
}
