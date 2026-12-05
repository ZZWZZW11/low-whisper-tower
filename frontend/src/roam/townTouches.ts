import { type MapDef, type Point, type Prop } from './world.ts';

const labels = { well: '摇井绳', fire: '拨炉火', shore: '投一颗石子', rack: '轻拨药束', roadpost: '辨认路牌' } as const;
export type Touch = Pick<Prop, 'x' | 'y' | 'w' | 'h'> & { kind: keyof typeof labels; label: string };

export function touches(map: MapDef): Touch[] {
  const spots: Touch[] = [];
  for (const p of map.props) {
    if (p.kind === 'well' || p.kind === 'roadpost' || p.kind === 'fire' || (p.kind === 'rack' && map.id === 'herbs')) {
      spots.push({ ...p, kind: p.kind, label: labels[p.kind] });
    }
  }
  // A pebble beach on the walkable bank below the mill, outside the waterwheel.
  if (map.id === 'town') spots.push({ x: 4, y: 24, w: 1, h: 1, kind: 'shore', label: labels.shore });
  return spots;
}

export function nearTouch(spots: Touch[], at: Point) {
  return spots.find(p => Math.max(p.x - at.x, at.x - (p.x + p.w - 1), 0)
    + Math.max(p.y - at.y, at.y - (p.y + p.h - 1), 0) <= 1);
}
