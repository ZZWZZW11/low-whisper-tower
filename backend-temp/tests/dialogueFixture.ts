import { mock } from 'node:test';
import type { Game } from '../src/engine/game.ts';

type Request = {task:string; playerSaid:string; resident:{id:string}; action?:{purchase?:{available:boolean};recruit?:string}; sources:Array<{key:string;content:string;channel?:string;speaker?:string}>; history:Array<{player:string;resident:string;day:number}>};
export function fixtureReply(q:Request) {
  if(q.action?.purchase?.available) return {say:'这笔交易我接。',source:null,social:{kind:'trade',target:'N05'}};
  if(q.action?.recruit) return {say:'我收下，愿意合作。',source:null,social:{kind:'recruit',target:q.resident.id}};
  return {say:'我听你说。',source:null};
}
export function useModel(g:Game, reply:(q:Request)=>unknown=fixtureReply, verify=true, deflection?:string) {
  g.rt.mode='real';
  g.rt.cfg={baseUrl:'http://fixture.invalid/v1',provider:'fixture',model:'fixture',apiKeyEnv:'',apiKey:'test',temperature:0,timeoutMs:300,maxRetries:0};
  return mock.method(globalThis,'fetch',async(_url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const q:Request=JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
    const content=q.task==='verify_speech'?{ok:verify}:q.task==='verify_deflection'?{ok:!!deflection}:q.task==='conversation'?reply(q):{};
    return Response.json({choices:[{message:{content:q.task==='deflect'?(deflection??''):JSON.stringify(content)}}]});
  });
}
