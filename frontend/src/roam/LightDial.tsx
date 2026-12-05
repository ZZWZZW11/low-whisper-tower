import { daylight, dayparts, type Daypart } from "./daylight";

const paths: Record<Daypart, string> = {
  morning: "M2 12h12M4 10a4 4 0 0 1 8 0M8 2v2M2 5l2 2m10-2-2 2M4 14h8",
  afternoon: "M11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8 1v2m0 10v2M1 8h2m10 0h2M3 3l1 1m8 8 1 1M3 13l1-1m8-8 1-1",
  night: "M12.6 10.3A5.5 5.5 0 0 1 5.7 3.4a5.6 5.6 0 1 0 6.9 6.9ZM12 2v3m-1.5-1.5h3",
};
export function LightDial({ part, change, disabled }: { part: Daypart; change: (p: Daypart) => void; disabled: boolean }) {
  return (
    <fieldset className="light-dial" disabled={disabled}>
      <legend>光照与天气预览</legend>
      {dayparts.map(p => (
        <label key={p} title={`预览${daylight[p].label}的光照与天气，不推进调查`}>
          <input type="radio" name="scene-daypart" value={p} checked={p === part} onChange={() => change(p)}
            onPointerUp={e => { if (e.pointerType === "mouse") e.currentTarget.blur(); }} />
          <span><svg viewBox="0 0 16 16" aria-hidden="true"><path d={paths[p]} /></svg>{daylight[p].label}</span>
        </label>
      ))}
    </fieldset>
  );
}
