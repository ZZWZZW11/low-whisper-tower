import { lazy, useEffect, useRef, useState } from 'react';
import { titleArt } from '../roam/paint';
import { passHeaders, setPass } from './session';
import './seven.css';
import './town-gate.css';

const Seven = lazy(() => import('./Seven'));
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
  const [fromMenu, setFromMenu] = useState(() => location.hash === '#enter-town');
  useEffect(() => {
    if (fromMenu) history.replaceState(history.state, '', location.pathname + location.search);
  }, [fromMenu]);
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
  if (inside) return <Seven enteringFromMenu={fromMenu}/>;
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
        <footer>{ticket ? <button type="button" onClick={()=>{setPass(ticket.session); issue(null); enter(true);}}>{ticket.started?`继续第 ${ticket.time.day} 天 · ${ticket.time.slotName}`:'开始七日局'}</button>
          : service?.configFilled ? <button type="submit" disabled={testing || !key.trim()}>测试连接</button>
          : <button type="button" onClick={()=>retry(n=>n+1)}>重新读取配置</button>}
          <button type="button" onClick={()=>location.assign(location.pathname)}>返回木牌</button></footer>
      </form>
    </article></main>;
}
