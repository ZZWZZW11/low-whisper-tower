import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";
type Trip = { game: boolean; phase: "cover" | "wait" | "reveal" };
// The middle frame stays fully covered until the destination has painted.
export function useScreenTrip() {
  const reduced = useReducedMotion();
  const [trip, setTrip] = useState<Trip | null>(null),
    [playing, play] = useState(false);
  const [arrived, setArrived] = useState(false);
  const guard = useRef(false);
  function begin(game: boolean) {
    if (guard.current) return false;
    guard.current = true;
    setArrived(false);
    setTrip({ game, phase: "cover" });
    return true;
  }
  useLayoutEffect(() => {
    if (!trip) {
      guard.current = false;
      return;
    }
    const swap = () => {
      play(trip.game);
      setTrip({ ...trip, phase: "wait" });
    };
    if (trip.phase === "cover") {
      if (reduced) {
        swap();
        return;
      }
      const t = setTimeout(swap, 200);
      return () => clearTimeout(t);
    }
    if (trip.phase === "wait") {
      if (!arrived) return;
      if (reduced) {
        setTrip(null);
        return;
      }
      let id = requestAnimationFrame(() => {
        id = requestAnimationFrame(() => setTrip({ ...trip, phase: "reveal" }));
      });
      return () => cancelAnimationFrame(id);
    }
    if (reduced) {
      setTrip(null);
      return;
    }
    const t = setTimeout(() => setTrip(null), 220);
    return () => clearTimeout(t);
  }, [trip, reduced, arrived]);
  return {
    trip,
    playing,
    begin,
    ready: useCallback(() => setArrived(true), []),
    reduced,
  };
}
export function ScreenMist({ trip }: { trip: Trip }) {
  // Both edges have terraces, so a thinner, darker layer leads in either direction.
  const terraces = [
    0, 1, 1, 3, 5, 4, 4, 2, 0, -2, -2, 0, 1, 3, 4, 4, 2, 1, 0, 0, 2, 3, 5, 4, 3,
    3, 1, 0,
  ];
  const edge =
    "M-17 0" +
    terraces
      .map((n, i) => `H${111 + n}V${((i + 1) * 100) / terraces.length}`)
      .join("") +
    terraces
      .slice()
      .reverse()
      .map((n, i) => `H${-19 + n}V${100 - ((i + 1) * 100) / terraces.length}`)
      .join("") +
    "Z";
  return (
    <div
      className="screen-mist"
      aria-hidden="true"
      data-phase={trip.phase}
      data-direction={trip.game ? "game" : "home"}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <g data-bank="">
          <path d={edge} fill="#91a995" transform="translate(1)" />
          <path d={edge} fill="#afbfaa" transform="translate(-1)" />
          <path d={edge} fill="#cbd6bd" transform="scale(.973 1)" />
        </g>
      </svg>
    </div>
  );
}
