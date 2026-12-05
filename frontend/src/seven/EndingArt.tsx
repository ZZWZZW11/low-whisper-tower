import type { ReactNode } from 'react';

export const reels = {
  E01: ['无人应钟', '账页翻到末行，钟下无人应声。'],
  E02: ['消息的买主', '铜钱越过柜台，一张字条推了回来。'],
  E03: ['通用胜利', '灯火依次隐去，长街只余一盏。'],
  E04: ['绞钟', '票纸落入匣中，裁决的朱印压下。'],
  E05: ['出镇', '脚印越过镇界，身后的栅门合拢。'],
  E06: ['钟停之日', '第七页日历飘落，钟针仍指着三点十二分。'],
  E07: ['新的低语者', '手铃轻晃，暗紫色的回声绕过阿朔的影子。'],
  E08: ['熄灯', '灯焰缩成一点，最后一缕烟离开灯罩。'],
  E09: ['空镇', '最后一扇窗暗下，风穿过空无一人的钟楼广场。'],
} as const;
export type EndingId = keyof typeof reels;
export const isEndingId = (value:string): value is EndingId => Object.hasOwn(reels,value);

const ink = '#192630', brass = '#bb9256', gold = '#ffe3a1', paper = '#ded0ab';
function Dial({x,y,scale=1}:{x:number;y:number;scale?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path fill={ink} d="M-7-10H7V-8H10V8H7V10H-7V8H-10V-8H-7Z"/>
    <path fill={brass} d="M-6-8H6V-6H8V6H6V8H-6V6H-8V-6H-6Z"/>
    <path fill={paper} d="M-5-7H5V-5H7V5H5V7H-5V5H-7V-5H-5Z"/>
    <path stroke={ink} fill="none" d="M0-7v2M6 0H4M0 7V5M-6 0h2M4 1L0 0 6-2"/><rect width="2" height="2" x="-1" y="-1" fill={ink}/>
  </g>;
}
const palettes:Record<EndingId,readonly [string,string,string]> = {
  E01:['#485763','#9a9682','#67716b'], E02:['#554455','#ba866b','#856e67'],
  E03:['#3a4659','#c29e79','#7e7974'], E04:['#4d424b','#a27b71','#796469'],
  E05:['#526576','#c9aa89','#8d9790'], E06:['#576379','#dbb489','#9b9490'],
  E07:['#34354c','#867898','#59536a'], E08:['#1f2939','#526375','#384651'],
  E09:['#435762','#abb8ac','#788d88'],
};
function Town({id}:{id:EndingId}) {
  const [top,horizon,hill]=palettes[id];
  return <>
    <defs><linearGradient id="reel-sky" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor={top}/><stop offset="100%" stopColor={horizon}/></linearGradient></defs>
    <rect width="240" height="100" fill="url(#reel-sky)"/>
    <path d="M0 44h12v-4h13v-4h17v3h12v4h19v-6h15v-4h21v4h18v5h22v-3h14v-5h18v-4h14v4h14v6h16v3h15v57H0Z" fill={hill}/>
    {[0,30,62,95,137,168,201,228].map((x,i)=><g key={x} transform={`translate(${x} ${i%2?50:54})`}>
      <path fill="#38454a" d="M0 0h4v-3h4v-3h11v3h4v3h4v20H0Z"/>
      <path fill="#52605c" d="M2 2h22v18H2z"/><path fill={ink} d="M4 6h5v6H4zm11 0h5v6h-5z"/>
    </g>)}
    <path fill="#334047" d="M148 75V37h-3v-4h4v-4h4v-5h4v-7h2v7h4v5h4v4h4v4h-3v38z"/>
    <Dial x={158} y={42} scale={.65}/>
    <path fill="#485554" d="M0 70h240v30H0z"/><path fill="#677169" d="M111 70h15l41 30H53z"/>
    <path fill="#38474a" d="M2 76h23v1H2zm33 8h13v1H35zm146-6h29v1h-29zm22 14h17v1h-17z"/>
  </>;
}
function Table({children}:{children:ReactNode}) {
  return <><path fill="#302c30" d="M0 73h240v27H0z"/><path fill="#755c49" d="M0 74h240v3H0zm6 12h50v1H6zm151 6h67v1h-67z"/>{children}</>;
}
function Paper({x,y}:{x:number;y:number}) {
  return <g transform={`translate(${x} ${y})`}><path fill="#89765e" d="M1 2h37v24H1z"/><path fill={paper} d="M0 0h36v24H0z"/><path fill="#80715d" d="M5 5h20v2H5zm0 5h26v1H5zm0 4h18v1H5zm0 4h23v1H5z"/></g>;
}
function Bell(){return <><path fill={ink} d="M-3-15h6v8h5v3h3v13h3v4h-28V9h3V-4h3v-3h5z"/><path fill={brass} d="M-6-5H6v3h3v11h3v2h-24V9h3V-2h3z"/><path fill={gold} d="M-6-2h2v10h-2z"/><path fill="#977446" d="M-2 13h4v3h-4z"/></>;}
function subject(id:EndingId) {
  switch(id){
    case 'E01': return <Table><path fill="#674e3c" d="M55 53h61v4h59v31h-59v-3H55z"/><Paper x={68} y={54}/><Paper x={106} y={56}/><g className="reel-page"><Paper x={106} y={55}/></g><path fill={gold} d="M105 56h2v24h-2z"/></Table>;
    case 'E02': return <Table><path fill="#463633" d="M37 64h5v-9h20v23H36V64z"/><path fill={brass} d="M39 57h21v3H39z"/><g className="reel-note"><Paper x={143} y={65}/></g><g className="reel-coin"><path fill={brass} d="M55 64h6v2h2v7h-2v2h-6v-2h-2v-7h2z"/><path fill={gold} d="M56 66h3v6h-3z"/></g></Table>;
    case 'E03': return <>{[23,56,89,122,180,215].map((x,i)=><g key={x} transform={`translate(${x} 69)`}><path fill={ink} d="M-2-10h4V9h-4zM-6-18H6v10H-6z"/><rect className={i<5?'reel-last-light':''} style={{animationDelay:`${i*.4}s`}} x="-4" y="-16" width="8" height="6" fill={gold}/></g>)}</>;
    case 'E04': return <Table><g className="reel-ballot"><Paper x={83} y={27}/></g><path fill="#5d443c" d="M66 64h74v23H66z"/><path fill={brass} d="M63 61h80v6H63z"/><path fill={ink} d="M77 62h50v2H77z"/><Paper x={145} y={64}/><g className="reel-stamp"><path fill="#683c39" d="M155 44h11v14h6v7h-23v-7h6z"/><path fill="#c17b65" d="M150 63h21v3h-21z"/></g><rect className="reel-seal" x="153" y="73" width="16" height="7" fill="#a15242"/></Table>;
    case 'E05': return <><path fill="#504842" d="M47 38h7v46h-7zm51 0h7v45h-7zM43 34h66v7H43z"/><g className="reel-gate"><path fill="#776652" d="M54 45h5v31h-5zm8 0h5v31h-5zm8 0h5v31h-5zm8 0h5v31h-5zm8 0h5v31h-5zm8 0h4v31h-4zM53 50h45v4H53zm0 17h45v4H53z"/></g>{[0,1,2,3,4,5].map(i=><rect className="reel-step" style={{animationDelay:`${i*.27}s`}} key={i} x={146-i*12} y={92-i*4+(i%2)*2} width={5-i*.4} height="2" fill={ink}/>)}</>;
    case 'E06': return <Table><g className="reel-calendar"><path fill={paper} d="M55 30h27v31H55z"/><path fill="#944f46" d="M55 30h27v6H55z"/><path fill={ink} d="M62 41h13v4h-3v4h-3v6h-4v-7h3v-4h-6z"/></g><Dial x={126} y={49} scale={2.7}/></Table>;
    case 'E07': return <><path fill={ink} d="M86 89V68h5V54h7v-7h13v3h5v14h-4v4h9v7h12v5h-17v9z"/><g transform="translate(135 69)"><g className="reel-swing"><Bell/></g></g>{[0,1,2].map(i=><path className="reel-whisper" style={{animationDelay:`${i*.43}s`}} key={i} fill="none" stroke="#d9acca" strokeWidth="2" d="M143 60h7v-4h8v-4h11v-3h9"/>)}</>;
    case 'E08': return <Table><g transform="translate(120 46)"><path fill={ink} d="M-8-13h3v-7H5v7h3v3h8v5h-3v26h4v5h-34v-5h4V-5h-3v-5h8zm5-1h6v-4h-6z"/><path fill="#66564a" d="M-10-5h20v25h-20z"/><g className="reel-flame"><path fill="#d99255" d="M-6 17V7h3V3h3v-5h2v8h3v4h2v7z"/><path fill={gold} d="M-2 17v-6h2V7h2v10z"/></g><path className="reel-smoke" d="M0 13V6h3V0H0v-6h4v-5" fill="none" stroke="#b3b5ab"/></g></Table>;
    case 'E09': return <><rect className="reel-empty-light" x="17" y="60" width="5" height="5" fill={gold}/><g className="reel-wind" fill="none" stroke="#c1c7b3"><path d="M0 77h18v-2h8m8 4h12M-17 81h9"/></g><g className="reel-leaf"><path fill={paper} d="M0 0h8v2h4v2H1z"/></g></>;
  }
}
export function EndingArt({id}:{id:EndingId}) {
  return <svg className="ending-art" viewBox="0 0 240 100" shapeRendering="crispEdges" aria-label={reels[id][1]} role="img"><Town id={id}/>{subject(id)}</svg>;
}
