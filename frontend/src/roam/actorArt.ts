import type * as Phaser from "phaser";
import { figure, type Facing, type FigurePose } from "./walkerArt";
import type { Daypart } from "./daylight";
import { gradeSprite } from "./lightArt";

// Actor IDs own seats; outfit and pose (not ID) own reusable cels. There is only one drawable per actor.
export type Outfit = "traveller" | "staff" | "watch";
export function actorTexture(scene: Phaser.Scene, outfit: Outfit, face: Facing, stride: number, pose: FigurePose, part: Daypart, light: number) {
  const key = `walker-${outfit}-${part}-${face}-${stride}-${pose}-${light}`;
  if (!scene.textures.exists(key)) {
    const cel = figure(face, stride, outfit === "staff", "still", outfit === "watch", pose);
    const g = cel.getContext("2d")!;
    g.resetTransform(); g.globalCompositeOperation = "destination-over";
    g.fillStyle = "rgba(61,69,60,.4)";
    const seat = pose === "seat" || pose === "seatBreath";
    const y = cel.height - (seat && face === "up" ? 6 : 3);
    g.fillRect(cel.width / 2 - 6, y, 12, 2);
    g.fillRect(cel.width / 2 - 4, y + 2, 8, 1);
    scene.textures.addCanvas(key, gradeSprite(cel, part, light));
  }
  return key;
}
