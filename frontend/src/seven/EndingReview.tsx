import { useEffect, useState } from 'react';
import { EndingFilm, reelDuration } from './EndingFilm';
import { isEndingId, reels, type EndingId } from './EndingArt';
import './seven.css';

const ids = Object.keys(reels) as EndingId[];
export default function EndingReview() {
  const initial = new URLSearchParams(location.search).get('endings') ?? '';
  const [id, select] = useState<EndingId>(isEndingId(initial) ? initial : 'E01');
  const [playing, play] = useState(false);
  const [run, restart] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      const next = ids[ids.indexOf(id) + 1];
      if (next) select(next); else play(false);
    }, reelDuration + 900);
    return () => window.clearTimeout(timer);
  }, [id, playing, run]);
  return <main className="seven ending-review"><article>
    <small>寂钟镇 · 动画样片 / 含结局剧透</small><h1>终局放映簿</h1>
    <nav aria-label="选择结局">{ids.map(code => <button key={code} aria-pressed={code===id} onClick={() => {
      play(false); select(code); restart(n => n + 1);
    }}>{code}</button>)}</nav>
    <h2 aria-live="polite">{id} · {reels[id][0]}</h2>
    <EndingFilm key={`${id}-${run}`} id={id}/>
    <button onClick={() => {
      if (playing) play(false); else { select('E01'); restart(n => n + 1); play(true); }
    }}>{playing ? '停止连播' : '从 E01 连播九幕'}</button>
  </article></main>;
}
