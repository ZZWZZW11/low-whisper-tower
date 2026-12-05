import type * as Phaser from 'phaser';
import { TILE } from './world';
import type { Touch } from './townTouches';

// One transient pixel layer, in world coordinates, below any character standing in front.
export function paintTouch(g: Phaser.GameObjects.Graphics, spot: Touch, progress: number, night: boolean) {
  const x = spot.x * TILE, y = spot.y * TILE;
  const pulse = Math.sin(Math.PI * progress);
  const rect = (dx: number, dy: number, w: number, h: number, color: number, alpha = 1) =>
    g.fillStyle(color, alpha).fillRect(x + Math.round(dx), y + Math.round(dy), w, h);
  g.clear();
  switch (spot.kind) {
    case 'well': {
      const lift = Math.round(9 * pulse);
      const crank = progress * Math.PI * 4;
      rect(15, 1, 1, 13 - lift, 0xbfa175);
      rect(12, 13 - lift, 8, 5, 0x705741);
      rect(11, 12 - lift, 10, 2, 0xd4b78a);
      rect(27 + 3 * Math.cos(crank), 4 + 3 * Math.sin(crank), 3, 2, 0xcba875);
      if (lift > 4) rect(16, 17 - lift + progress * 5, 1, 2, 0xc0ded9);
      break;
    }
    case 'fire': {
      g.fillStyle(0xffb050, .20 * pulse).fillEllipse(x + 24, y + 31, 62, 22);
      rect(14, 18, 19, 3, 0xff8d43, pulse);
      for (let i = 0; i < 5; i++) {
        const u = (progress * 2 + i / 5) % 1;
        rect(12 + i * 5 + 3 * Math.sin(i + u * 5), 18 - u * 23, 2, 2, 0xffda87, pulse * (1 - u));
      }
      break;
    }
    case 'shore': {
      if (progress < .23) {
        const u = progress / .23;
        rect(5 - u * 31, 9 - Math.sin(u * Math.PI) * 13, 3, 2, 0x777a70);
      } else {
        const u = (progress - .23) / .77;
        for (const lag of [0, .26]) {
          const radius = Math.round((u - lag) * 14);
          if (radius < 1) continue;
          for (let i = 0; i < 24; i++) {
            const a = i * Math.PI / 12;
            rect(-26 + Math.cos(a) * radius, 9 + Math.sin(a) * radius * .4, 2, 1, night ? 0xd1e2ec : 0xd0d8be, 1 - u);
          }
        }
      }
      break;
    }
    case 'rack': {
      for (let i = 0; i < 3; i++) {
        const u = Math.max(0, progress - .11 * i);
        const shift = Math.round(4 * Math.sin(u * 18) * (1 - u) ** 2);
        rect(7 + 10 * i, 2, 1, 5, 0xd2b68a);
        rect(6 + 10 * i + shift, 6, 4, 6, 0x607348);
        rect(8 + 10 * i + shift, 9, 3, 4, 0xa7a069);
      }
      break;
    }
    case 'roadpost':
      rect(2, -8, 12, 1, 0xe5c58d, pulse);
      break;
  }
}
