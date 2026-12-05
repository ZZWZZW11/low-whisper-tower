import type { Npc } from "./shared.ts";
import { localSprite } from "./localArt.ts";
// Original 18×25 figures: each coat has a different silhouette and trade tool.
export type Figure = Npc | 'qi' | 'mayor' | 'shao';
export function residentArt(n: Figure) {
  const local = localSprite(n);
  if (local) {
    const s = document.createElement("canvas");
    s.width = local.naturalWidth;
    s.height = local.naturalHeight;
    s.getContext("2d")!.drawImage(local, 0, 0);
    return s;
  }
  const c = document.createElement("canvas");
  c.width = 18;
  c.height = 25;
  const g = c.getContext("2d")!;
  const r = (color: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const ink = "#263334",
    hair = "#343234",
    skin = "#dab18a",
    coat =
      n === "liu"
        ? "#935c49"
        : n === "bai"
          ? "#648383"
          : n === "qi"
            ? "#665946"
             : n === 'mayor' ? '#58465c' : n === 'shao' ? '#82774e' : "#526475",
    edge = n === "liu" ? "#c38e66" : n === "bai" ? "#c6c3a3" : "#a1a89b";
  r("#35483c66", 2, 22, 14, 2);
  r(ink, 4, 20, 4, 4);
  r(ink, 10, 20, 4, 4);
  r(ink, 4, 10, 10, 12);
  r(coat, 5, 11, 8, 9);
  r(coat, 3, 12, 3, 6);
  r(coat, 12, 12, 3, 6);
  r(skin, 3, 17, 2, 2);
  r(skin, 13, 17, 2, 2);
  r(ink, 5, 2, 8, 8);
  r(hair, 4, 4, 10, 4);
  r(skin, 6, 5, 7, 5);
  r("#755d53", 7, 7, 1, 1);
  r("#554846", 11, 7, 1, 1);
  r(edge, 7, 10, 4, 2);
  if (n === "bai") {
    r(hair, 3, 2, 4, 4);
    r("#a4b79a", 2, 3, 4, 1);
    r(edge, 6, 13, 6, 6);
    r("#8e9d87", 7, 16, 3, 1);
    r("#374b52", 12, 17, 3, 1);
  } else if (n === "liu") {
    r(hair, 10, 1, 5, 4);
    r("#dfb779", 10, 2, 6, 1);
    r(edge, 3, 14, 3, 2);
    r(edge, 12, 14, 3, 2);
    r(ink, 6, 16, 6, 2);
    r("#d7ae68", 10, 17, 1, 4);
    r("#d7ae68", 12, 17, 1, 3);
  } else if (n === "qi") {
    r("#836b43", 3, 3, 12, 3);
    r("#b39b65", 1, 5, 16, 2);
    r("#554831", 5, 2, 8, 1);
    r("#51483d", 3, 11, 12, 4);
    r("#bd8c42", 13, 18, 4, 4);
    r("#efd48c", 14, 19, 2, 2);
  } else if (n === 'mayor') {
    r(ink, 4, 1, 10, 3); r('#98764a', 4, 3, 10, 1);
    r(edge, 8, 12, 1, 7); r('#b3a080', 11, 15, 3, 5);
  } else if (n === 'shao') {
    r(hair, 3, 3, 3, 6); r(edge, 5, 12, 8, 2);
    r('#534639', 4, 18, 8, 2); r('#927856', 5, 15, 3, 4);
  } else {
    r("#354657", 4, 1, 9, 4);
    r(edge, 3, 4, 12, 1);
    r(ink, 10, 13, 6, 6);
    r(edge, 11, 14, 4, 4);
    r("#56615e", 12, 15, 2, 1);
  }
  return c;
}
export function portraitUrl(n: Npc) {
  return residentArt(n).toDataURL();
}
