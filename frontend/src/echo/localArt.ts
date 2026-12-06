import type { Figure } from "./actors";
// Team prototype art (AI-generated, licence unconfirmed) is shown only by the dev server, or by a build made with
// `vite build --mode capture` and served with LWT_LOCAL_ART=1 for screen recordings. Normal builds never request it.
export const LOCAL_ART = import.meta.env.DEV || import.meta.env.MODE === "capture";
// Seven-day residents use these figure ids on the map (see seven/map.ts).
const spriteOf: Partial<Record<Figure, string>> = {
  mayor: "N01",
  he: "N02",
  bai: "N03",
  qi: "N04",
  liu: "N05",
  shao: "N06",
};
const sprites = new Map<Figure, HTMLImageElement>();
if (LOCAL_ART && typeof Image !== "undefined")
  for (const [figure, id] of Object.entries(spriteOf) as [Figure, string][]) {
    const img = new Image();
    img.onload = () => sprites.set(figure, img);
    img.src = `/local-art/sprite/${id}.png`;
  }
export const localSprite = (n: Figure) => sprites.get(n);
