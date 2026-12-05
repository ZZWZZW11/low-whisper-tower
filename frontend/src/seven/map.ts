import {
  fresh,
  maps,
  pass,
  portal,
  type Place,
  type Point,
  type Save,
} from "../roam/world.ts";
import type { MapAnchor } from "../echo/marks";
import type { Figure } from "../echo/actors";
import type { Loc, Resident, View } from "./client.ts";

const places: Record<Loc, Place> = {
  L1: "town",
  L2: "herbs",
  L3: "inn",
  L4: "watch",
  L5: "hall",
  L6: "mill",
};
const costumes: Record<Resident, Figure> = {
  N01: "mayor",
  N02: "he",
  N03: "bai",
  N04: "qi",
  N05: "liu",
  N06: "shao",
};
type Site = [id: string, label: string, x: number, y: number];
const sites: Record<Place, Site[]> = {
  town: [["O02", "西侧公告栏", 36, 18]],
  herbs: [
    ["O03", "药柜", 13, 4],
    ["O04", "药材清点册", 18, 5],
  ],
  inn: [["O05", "吧台酒牌", 6, 8]],
  watch: [["O06", "值班簿", 8, 9]],
  hall: [
    ["O07", "书房账本", 7, 6],
    ["agenda", "门前议程", 12, 15],
  ],
  mill: [["O08", "水车暗格", 4, 7]],
};
const furnishings:Record<string,string> = {O02:'notice',O03:'drawers',O04:'desk',O05:'bar',O06:'desk',O07:'desk',O08:'wheel'};
export function entryPose(v: View): Save {
  const place =
    v.phase === "choose_location" || !v.player.location
      ? "town"
      : places[v.player.location];
  if (place === "town") return fresh();
  return {
    ...fresh(),
    place,
    ...maps.town.doors.find((d) => d.to === place)!.land,
  };
}
export function stageMarks(v: View): MapAnchor[] {
  if (v.phase === "choose_location")
    return v.choices.map((c) => {
      const door = maps.town.doors.find((d) => d.to === places[c.loc]);
      return {
        place: "town",
        id: c.loc,
        caption: c.name,
        x: door?.x ?? 44,
        y: door ? door.y + 1 : 18,
        hit: maps.town.props.find(p=>p.kind===(door?.to ?? 'tower')),
      };
    });
  if (v.phase !== "act") return [];
  const start = entryPose(v),
    place = start.place;
  const result: MapAnchor[] = sites[place].map(([id, caption, x, y]) => ({
    id,
    caption,
    place,
    x,
    y,
    hit: maps[place].props.find(p=>p.kind===furnishings[id]),
  }));
  // Slots are scenery, not simulated NPC distances. Keep each person's feet clear of other prompts.
  const floor: Point[] = [];
  const origin =
    place === "town" ? { x: 44, y: 21 } : { x: start.x, y: start.y - 4 };
  for (let radius = 0; radius < 10 && floor.length < v.here.length; radius++) {
    for (let y = origin.y - radius; y <= origin.y + radius; y++)
      for (let x = origin.x - radius; x <= origin.x + radius; x++) {
        if (
          Math.abs(x - origin.x) + Math.abs(y - origin.y) !== radius ||
          !pass(maps[place], x, y) ||
          portal(maps[place], { x, y })
        )
          continue;
        if (
          [...result, ...floor, start].every(
            (p) => Math.abs(p.x - x) + Math.abs(p.y - y) >= 3,
          )
        )
          floor.push({ x, y });
      }
  }
  v.here.forEach((person, i) =>
    result.push({
      id: person.id,
      caption: person.name,
      figure: costumes[person.id],
      place,
      ...(floor[i] ?? start),
      hit: {x:(floor[i] ?? start).x,y:(floor[i] ?? start).y-1,w:1,h:2},
    }),
  );
  return result;
}
