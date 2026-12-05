import { lazy, useEffect, useRef, useState } from 'react';
import { titleArt } from '../roam/paint';
import { passHeaders, setPass } from './session';
import { cloudBank } from '../roam/weatherArt';
import './seven.css';
import './town-gate.css';

const Seven = lazy(() => import('./Seven'));
const Intro = lazy(() => import('./Intro'));
type Service = { verified: boolean; configFilled: boolean; provider: string; model: string };
type Ticket = { session: string; started: boolean; time: { day: number; slotName: string } };

export default function TownGate() {
  const [inside, enter] = useState(false);
  const [attempt, retry] = useState(0);
  const [service, configure] = useState<Service | null>(null);
  const [key, edit] = useState(''), [shown, reveal] = useState(false);
  const [testing, wait] = useState(false), [message, report] = useState('');
  const [ticket, issue] = useState<Ticket | null>(null);
  const lock = useRef(false), canvas = useRef<HTMLCanvasElement>(null);
  const [sweep, setSweep] = useState<null | 'in' | 'out'>(null);
  const sweepCanvas = useRef<HTMLCanvasElement>(null);
  const sweepTimers = useRef<number[]>([]);
  useEffect(() => () => { sweepTimers.current.forEach((t) => window.clearTimeout(t)); }, []);
  // 云层横扫：用标题屏同一张云图铺满整屏，盖住前导与游戏之间的切换。
  useEffect(() => {
    if (!sweep || !sweepCanvas.current) return;
    const cv = sweepCanvas.current;
    const g = cv.getContext('2d');
    if (!g) return;
    const W = cv.width, H = cv.height;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#31434c');
    grad.addColorStop(.55, '#26363f');
    grad.addColorStop(1, '#1b2830');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const bank = cloudBank(false);
    const spots: Array<[number, number, number, number]> = [
      [-120, -60, 620, .55], [380, -90, 700, .7], [900, -40, 640, .85], [1180, 30, 560, .95],
      [-60, 300, 560, .45], [430, 260, 660, .6], [980, 300, 620, .8],
      [120, 560, 680, .5], [760, 540, 720, .65], [1240, 500, 520, .8],
      [200, 120, 480, .35], [1020, 130, 520, .55],
    ];
    for (const [x, y, w, a] of spots) {
      g.globalAlpha = a;
      g.drawImage(bank, x, y, w, (w * 160) / 224);
    }
    g.globalAlpha = 1;
  }, [sweep]);
  const commitIntro = () => {
    try { localStorage.setItem('lwt-intro-done-v2', '1'); } catch { /* private mode: still enter */ }
    setIntroSeen(true); setIntroOpen(false); setForceIntro(false);
  };
  const handleIntroDone = () => {
    if (sweep) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { commitIntro(); return; }
    setSweep('in');
    sweepTimers.current.push(window.setTimeout(() => {
      commitIntro();
      setSweep('out');
      sweepTimers.current.push(window.setTimeout(() => setSweep(null), 800));
    }, 660));
  };
  const [fromMenu, setFromMenu] = useState(() => location.hash === '#enter-town');
  const [introReplay] = useState(() => location.hash === '#intro');
  const [introSeen, setIntroSeen] = useState(() => {
    try { return localStorage.getItem('lwt-intro-done-v2') === '1'; } catch { return true; }
  });
  const [introOpen, setIntroOpen] = useState(true);
  const [forceIntro, setForceIntro] = useState(false);
  useEffect(() => {
    if (fromMenu || introReplay) history.replaceState(history.state, '', location.pathname + location.search);
  }, [fromMenu, introReplay]);
  useEffect(() => {
    if (!inside && canvas.current) canvas.current.getContext('2d')?.drawImage(titleArt('morning', 0, true), 0, 0);
  }, [inside]);
  useEffect(() => {
    const reset = () => { setFromMenu(false); enter(false); issue(null); configure(null); retry(n => n + 1); };
    window.addEventListener('seven-pass-expired', reset);
    return () => window.removeEventListener('seven-pass-expired', reset);
  }, []);
  useEffect(() => {
    let live = true;
    async function status() {
      try {
        const response = await fetch('/seven-api/agent', { headers: passHeaders(), cache:'no-store', signal:AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error();
        const data: Service = await response.json();
        if (!live) return;
        if (data.verified) enter(true);
        else setPass('');
        configure(data); report('');
      } catch { if (live) report('联系不上钟楼服务。请确认后端已启动，再试一次。'); }
    }
    void status();
    return () => { live = false; };
  }, [attempt]);
  async function test() {
    if (lock.current || !key.trim() || !service?.configFilled) return;
    lock.current = true; wait(true); report(''); issue(null);
    try {
      const response = await fetch('/seven-api/agent/key', { method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({key:key.trim()}), signal:AbortSignal.timeout(90000) });
      if (!response.ok) {
        report(response.status === 404
          ? '未找到密钥验证接口（HTTP 404）。请检查前端代理配置并重启前端服务。'
          : `密钥验证接口返回 HTTP ${response.status}，请检查七日局服务。`);
        return;
      }
      const data = await response.json();
      if (data.ok && data.session) { issue(data); edit(''); reveal(false); }
      else report(data.msg || '验证未通过，请检查密钥后重试。');
    } catch { report('没有收到模型回执，请检查连接后重试。'); }
    finally { lock.current = false; wait(false); }
  }
  if (inside) {
    const sweepEl = sweep ? (
      <div className={`intro-sweep intro-sweep-${sweep}`} aria-hidden="true">
        <canvas ref={sweepCanvas} width={1440} height={810} />
      </div>
    ) : null;
    if (introOpen && (introReplay || forceIntro || !introSeen))
      return <><Intro onDone={handleIntroDone} />{sweepEl}</>;
    return <><Seven enteringFromMenu={fromMenu} />{sweepEl}</>;
  };
  return <main className="seven town-gate" data-state={testing ? 'testing' : ticket ? 'ready' : 'idle'}>
    <canvas ref={canvas} width="480" height="270" aria-hidden="true"/>
    <article className="calibration">
      <header><span>寂钟镇　／　钟楼值守簿</span><span aria-hidden="true">Ⅶ</span></header>
      <form onSubmit={e => {e.preventDefault(); void test();}}>
        <small>入镇工单　·　校声</small><h1>校准钟声</h1>
        <p>接通镇民的声音，再开镇门。</p>
        {service?.configFilled && <p><small>请求网关：{service.provider}<br/>请求模型：{service.model}</small></p>}
        <label htmlFor="model-key">模型 API Key</label>
        <div className="key-line"><input id="model-key" type={shown?'text':'password'} value={key} autoComplete="off" spellCheck={false} disabled={testing}
           placeholder={ticket?'已验证 · 重新填写将需要再测试':'填写上述网关的 API Key'} onChange={e=>{edit(e.target.value); issue(null); report('');}}/>
          <button type="button" disabled={testing} onClick={()=>reveal(!shown)}>{shown?'隐藏':'显示'}</button></div>
        <small>密钥只交给后端连接上述模型，不写入存档。</small>
        <p className="gate-reading" role="status"><i aria-hidden="true"/>{testing?'正在连接模型…':ticket?'连接成功 · 铜灯已亮':message || (service ? service.configFilled?'铜灯未亮 · 等待测试':'服务端尚未配置模型，请填写 backend-temp/agent/config.json 的 baseUrl 和 model。':'正在读取钟楼工单…')}</p>
        <footer>{ticket ? <button type="button" onClick={()=>{setPass(ticket.session); issue(null); if (!ticket.started) { setIntroOpen(true); setForceIntro(true); } enter(true);}}>{ticket.started?`继续第 ${ticket.time.day} 天 · ${ticket.time.slotName}`:'开始七日局'}</button>
          : service?.configFilled ? <button type="submit" disabled={testing || !key.trim()}>测试连接</button>
          : <button type="button" onClick={()=>retry(n=>n+1)}>重新读取配置</button>}
          <button type="button" onClick={()=>location.assign(location.pathname)}>返回木牌</button></footer>
      </form>
    </article></main>;
}
