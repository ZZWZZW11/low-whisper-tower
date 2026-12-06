import { useEffect, useState } from 'react';
import { EndingFilm, reelDuration } from './EndingFilm';
import { isEndingId, reels, type EndingId } from './EndingArt';
import { hasEnding } from './endingShelf';
import './seven.css';

const ids = Object.keys(reels) as EndingId[];
const readShelf = () => ids.filter(hasEnding);

function SealedReel({id}: {id: EndingId}) {
  return <section className="sealed-reel" aria-labelledby="seal-title">
    <svg viewBox="0 0 100 50" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#141d22" d="M7 15h86v32H7z"/>
      <path fill="#865f45" d="M8 10h84v32H8z"/><path fill="#574537" d="M8 19h84v4H8zm2 13h20v1H10zm57-5h19v1H67z"/>
      <path fill="#be955c" d="M12 10h6v32h-6zm70 0h6v32h-6zM9 9h82v2H9z"/>
      <path fill="#252d2d" d="M40 16v-6h3V6h14v4h3v6h4v20h-3v2H39v-2h-3V16z"/>
      <path fill="#dcc594" d="M43 16v-6h3V8h8v2h3v6h-3v-5h-8v5z"/>
      <path fill="#b38850" d="M39 17h22v16h-3v2H42v-2h-3z"/><path fill="#ffda93" d="M40 18h19v2H40z"/>
      <path fill="#342e2c" d="M48 23h4v4h-1v4h-2v-4h-1z"/>
    </svg>
    <h2 id="seal-title">片匣 {id} · 未解锁</h2>
    <p>在七日局中达成这个结局，即可开匣放映。</p>
  </section>;
}

export default function EndingReview() {
  const [shelf, setShelf] = useState(readShelf);
  const [id, select] = useState<EndingId>(() => {
    const target = new URLSearchParams(location.search).get('endings') ?? '';
    return isEndingId(target) ? target : shelf[0] ?? 'E01';
  });
  const [playing, play] = useState(false);
  const [run, restart] = useState(0);
  const unlocked = shelf.includes(id);
  useEffect(() => {
    const refresh = () => setShelf(readShelf());
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (!unlocked) { play(false); return; }
    const timer = window.setTimeout(() => {
      const next = shelf[shelf.indexOf(id) + 1];
      if (next) select(next); else play(false);
    }, reelDuration + 900);
    return () => window.clearTimeout(timer);
  }, [id, playing, run, shelf, unlocked]);
  return <main className="seven ending-review"><article>
    <header><div><small>寂钟镇 · 胶片收藏簿</small><h1>结局放映室</h1></div>
      <span className="reel-tally">已入藏 {shelf.length} / {ids.length}</span></header>
    <nav aria-label="选择结局">{ids.map(code => {
      const status = shelf.includes(code) ? '已解锁' : '未解锁';
      return <button key={code} aria-label={`${code} ${status}`} aria-pressed={code===id} onClick={() => {
        play(false); select(code); restart(n => n + 1);
      }}>{code}<span>{status}</span></button>;
    })}</nav>
    {unlocked ? <><h2>{id} · {reels[id][0]}</h2><EndingFilm key={`${id}-${run}`} id={id}/></> : <SealedReel id={id}/>}
    <footer><button onClick={() => location.assign(location.pathname)}>返回主菜单</button>
      {unlocked && shelf.length > 1 && <button onClick={() => {
        if (playing) play(false); else { select(shelf[0]); restart(n => n + 1); play(true); }
      }}>{playing ? '停止连播' : '连播已解锁结局'}</button>}
    </footer>
  </article></main>;
}
