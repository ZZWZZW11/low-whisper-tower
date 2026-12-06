import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { INTRO_NPCS, INTRO_PLAYER_ART, introPortrait } from './introScript';
import { titleArt } from '../roam/paint';
import { WeatherClock } from '../roam/weather';
import './intro.css';

const STEPS = 6;
// 前四页文字逐行演完的时刻（ms）：最后一行的 animationDelay + 0.9s 动画时长
const AUTO_END_MS = [3150, 3150, 4100, 6950];
const RULES: Array<{ term: string; lines: string[] }> = [
  { term: '行动点', lines: ['每个时段三点，', '用完就只能走动、看人。'] },
  { term: '余音', lines: ['倾听和施展能力的本钱。', '耳朵太勤快，会被察觉。'] },
  { term: '钟摆偏角', lines: ['镇子越乱，它偏得越厉害。', '它是你的力量，', '也是你的绞索。'] },
  { term: '心声气泡', lines: ['镇民头顶漏出的半句心里话。', '是线索，', '也是下手的缝隙。'] },
];

/** 竖排分行：lines 自右向左成栏，逐句自动浮现。 */
function Cols({ lines, className = '', base = 0.35, bigFirst = false }: {
  lines: string[];
  className?: string;
  base?: number;
  bigFirst?: boolean;
}) {
  return (
    <div className={`intro-cols ${className}`}>
      {lines.map((line, i) => (
        <p
          key={i}
          className={`intro-line intro-cracked${bigFirst && i === 0 ? ' intro-col-big' : ''}`}
          style={{ animationDelay: `${base + i * 0.95}s` }}
        >
          {line}
        </p>
      ))}
    </div>
  );
}

export default function Intro({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const done = useRef(false);
  const wheelLock = useRef(0);
  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onDone();
  }, [onDone]);
  const next = useCallback(() => {
    if (step >= STEPS - 1) finish();
    else setStep(step + 1);
  }, [step, finish]);
  const prev = useCallback(() => {
    setStep((s) => Math.max(0, s - 1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { finish(); return; }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, finish]);

  // 叙事四页：文字演完后 2 秒没有翻页操作，自动翻到下一页；任何翻页都会重置计时
  useEffect(() => {
    if (step > 3) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = (reduced ? 400 : AUTO_END_MS[step]) + 2000;
    const t = window.setTimeout(() => next(), wait);
    return () => window.clearTimeout(t);
  }, [step, next]);

  // 左半屏回上页，右半屏去下页；点在按钮上时不翻页。
  const onStageClick = (e: React.MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 2) prev();
    else next();
  };
  // 滚轮翻页，带节流，避免触控板一次滑过好几页。
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 24) return;
    const now = performance.now();
    if (now - wheelLock.current < 500) return;
    wheelLock.current = now;
    if (e.deltaY > 0) next();
    else prev();
  };

  const chosen = INTRO_NPCS.find((n) => n.id === picked) ?? null;
  const bgRef = useRef<HTMLCanvasElement>(null);
  const rainRef = useRef<HTMLCanvasElement>(null);

  // 背景与木牌标题屏共用同一套云层动画（titleArt + WeatherClock），钟面固定停在 03:12。
  useLayoutEffect(() => {
    const cv = bgRef.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    const weather = new WeatherClock();
    const disconnect = weather.connect();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let lastT = -1;
    const draw = () => {
      const t = weather.read('morning', reduced);
      if (t !== lastT) {
        lastT = t;
        g.drawImage(titleArt('morning', t, reduced), 0, 0);
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); disconnect(); };
  }, []);

  // 雨层：斜落的雨丝，压在云层之上、文字之下。
  useEffect(() => {
    const cv = rainRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    let w = 0;
    let h = 0;
    let raf = 0;
    const resize = () => {
      w = cv.width = Math.min(window.innerWidth, 1600);
      h = cv.height = Math.min(window.innerHeight, 1000);
    };
    resize();
    window.addEventListener('resize', resize);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    type Drop = { x: number; y: number; l: number; s: number };
    const drops: Drop[] = Array.from({ length: 150 }, () => ({
      x: Math.random() * 2000, y: Math.random() * 1000,
      l: 12 + Math.random() * 16, s: 380 + Math.random() * 300,
    }));
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(198,216,226,.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of drops) {
        const x = ((d.x % (w + 40)) + w + 40) % (w + 40) - 20;
        const y = ((d.y % (h + 30)) + h + 30) % (h + 30);
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.l * .18, y + d.l);
        if (!reduced) {
          d.y += d.s * dt;
          d.x -= d.s * dt * .18;
          if (d.y > h + 30) { d.y = -30; d.x = Math.random() * (w + 200); }
        }
      }
      ctx.stroke();
      if (!reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  return (
    <main className="seven intro" aria-label="开场导入" onWheel={onWheel}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id="intro-crack" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.7" />
        </filter>
      </svg>
      <canvas ref={bgRef} className="intro-bg" width={480} height={270} aria-hidden="true" />
      <div className="intro-shade" aria-hidden="true" />
      <div className="intro-fog" aria-hidden="true" />
      <div className="intro-flash" aria-hidden="true" />
      <canvas ref={rainRef} className="intro-rain" aria-hidden="true" />
      <button type="button" className="intro-skip" onClick={finish}>跳过</button>
      <section className="intro-stage" onClick={onStageClick} aria-live="polite">
        <div className="intro-page" key={step} data-step={step}>
          {step === 0 && (
            <div className="intro-layout">
              <div className="intro-rail intro-line" style={{ animationDelay: '0s' }}>
                <span className="intro-bigtown intro-cracked">寂钟镇</span>
                <span className="intro-clock intro-cracked" aria-label="钟停在三点十二分">03:12</span>
              </div>
              <Cols className="intro-cols-lg" lines={[
                '寂钟镇靠一口钟过日子。',
                '晨钟起，午钟歇，暮钟收',
                '——钟响三次，一天就过完了。',
              ]} />
            </div>
          )}
          {step === 1 && (
            <div className="intro-layout">
              <div className="intro-rail intro-line" style={{ animationDelay: '0s' }}>
                <span className="intro-railtext intro-cracked">三天前</span>
              </div>
              <div className="intro-notice intro-line" style={{ animationDelay: '.3s' }}>
                <h2 className="intro-lishu">告示</h2>
                <Cols className="intro-cols-notice" lines={[
                  '钟楼钥匙失踪。',
                  '悬赏缉拿。',
                  '知情不报者，同罪。',
                ]} />
              </div>
              <Cols className="intro-cols-lg" lines={[
                '三天前，钟楼的钥匙不见了。',
                '钟，停在午后三点十二分。',
                '镇上开始用猜疑对表。',
              ]} />
            </div>
          )}
          {step === 2 && (
            <div className="intro-layout">
              <div className="intro-rail intro-line" style={{ animationDelay: '0s' }}>
                <span className="intro-railtext intro-cracked">你是谁</span>
              </div>
              <figure className="intro-portrait intro-line" style={{ animationDelay: '.25s' }}>
                <img src={INTRO_PLAYER_ART} alt="修钟匠零" />
              </figure>
              <Cols lines={[
                '镇长沈砚庭出钱，',
                '请来一位外乡修钟匠——零。',
                '镇上没人知道：你不是修钟匠。',
                '你是靠别人的怀疑活着的东西。',
              ]} />
            </div>
          )}
          {step === 3 && (
            <div className="intro-layout intro-layout-center">
              <Cols className="intro-cols-md" lines={[
                '你没有刀。',
                '你有一张嘴，',
                '和一对能听见人心的耳朵。',
                '同一句话，说给不同的人听，',
                '会长成不同的样子。',
                '你要让他们自己动手',
                '——同时，不被他们动手。',
              ]} />
            </div>
          )}
          {step === 4 && (
            <div className="intro-layout">
              <div className="intro-rail intro-line" style={{ animationDelay: '0s' }}>
                <span className="intro-railtext intro-cracked">镇上的人</span>
              </div>
              <div className="intro-center">
                <p className="intro-whisper" role="status">
                  {chosen ? `${chosen.name}：${chosen.whisper}` : '点一张名牌，听听他的心声。'}
                </p>
                <div className="intro-roster">
                  {INTRO_NPCS.map((n, i) => (
                    <button
                      type="button"
                      key={n.id}
                      className="intro-card intro-line"
                      style={{ animationDelay: `${0.2 + i * 0.12}s` }}
                      data-picked={picked === n.id || undefined}
                      onClick={() => setPicked(n.id)}
                    >
                      <span className="intro-aged"><img src={introPortrait(n.id)} alt="" /></span>
                      <strong className="intro-cracked">{n.name}<small> · {n.role}</small></strong>
                      <span>{n.note}</span>
                    </button>
                  ))}
                </div>
                <button type="button" className="intro-next" onClick={next}>继续</button>
              </div>
              <Cols base={0.6} lines={[
                '他们头顶的气泡会漏出半句心声。',
                '可能有误——',
                '人连自己都会骗。',
              ]} />
            </div>
          )}
          {step === 5 && (
            <>
              <div className="intro-layout">
                <div className="intro-rail intro-line" style={{ animationDelay: '0s' }}>
                  <span className="intro-railtext intro-cracked">记住『四个词』</span>
                </div>
                <div className="intro-rulecards">
                  {RULES.map((r, i) => (
                    <div key={r.term} className="intro-rule-v intro-line" style={{ animationDelay: `${0.25 + i * 0.3}s` }}>
                      <h3>{r.term}</h3>
                      <Cols className="intro-cols-rule" base={0.55 + i * 0.3} lines={r.lines} />
                    </div>
                  ))}
                </div>
                <Cols base={1.7} bigFirst lines={[
                  '七天。',
                  '让他们互相猜疑、自己动手，',
                  '等镇上只剩最后一个人',
                  '——而你，',
                  '还站在钟楼底下。',
                ]} />
              </div>
              <button type="button" className="intro-next" onClick={finish}>走进钟楼广场</button>
            </>
          )}
        </div>
      </section>
      <footer className="intro-foot">
        <div className="intro-dots" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            <i key={i} data-on={i === step || undefined} />
          ))}
        </div>
      </footer>
    </main>
  );
}
