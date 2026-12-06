export type Rect = {x:number;y:number;width:number;height:number};
/** Break on grapheme boundaries so emoji and combining marks stay intact. */
export function wrapAssembly(text:string, limit=11):string {
  const segments = new Intl.Segmenter("zh", {granularity:"grapheme"}).segment(text);
  let count=0, out="";
  for (const {segment} of segments) {
    if (segment === "\n" || segment === "\r\n") {out+="\n";count=0;continue;}
    if (count === limit) {out+="\n";count=0;}
    out+=segment;count++;
  }
  return out;
}
const intersects = (a:Rect,b:Rect) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
/** Prefer above the speaker, then search nearby; hide if no safe position exists. */
export function placeAssembly(width:number,height:number,anchorX:number,anchorY:number,boxW:number,boxH:number,blocked:Rect[]):Rect | null {
  if(boxW>width || boxH>height || width<=0 || height<=0) return null;
  const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
  const x0=clamp(anchorX-boxW/2,width-boxW), y0=clamp(anchorY-boxH-8,height-boxH);
  const candidates:Rect[]=[{x:x0,y:y0,width:boxW,height:boxH}];
  for(let y=0;y<=height-boxH;y+=12) for(let x=0;x<=width-boxW;x+=12) candidates.push({x,y,width:boxW,height:boxH});
  candidates.sort((a,b)=>Math.abs(a.x-x0)+Math.abs(a.y-y0)-Math.abs(b.x-x0)-Math.abs(b.y-y0));
  return candidates.find(c=>!blocked.some(b=>intersects(c,b))) ?? null;
}
