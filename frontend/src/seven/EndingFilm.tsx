import { useEffect, useState } from 'react';
import { useReducedMotion } from '../ui/useReducedMotion';
import { EndingArt, reels, type EndingId } from './EndingArt';
import './ending-film.css';

export const reelDuration = 3400;

export function EndingFilm({ id }: { id: EndingId }) {
  const reduced = useReducedMotion();
  const [take, replay] = useState(0);
  const [finished, finish] = useState(false);
  useEffect(() => {
    if (reduced || finished) return;
    const timer = window.setTimeout(() => finish(true), reelDuration);
    return () => window.clearTimeout(timer);
  }, [take, finished, reduced]);
  return <figure className="ending-film" data-ending={id} data-still={reduced || finished}>
    <EndingArt key={take} id={id}/>
    <figcaption><span>{reels[id][1]}</span>{!reduced && <button type="button" onClick={() => {
      if (finished) { replay(n => n + 1); finish(false); } else finish(true);
    }}>{finished ? '重播动画' : '跳至定格'}</button>}</figcaption>
  </figure>;
}
