import { mock } from 'node:test';
import type { Game } from '../src/engine/game.ts';

type Request = {task:string; playerSaid:string; resident:{id:string}; sources:Array<{key:string;content:string;channel?:string;speaker?:string}>; history:Array<{player:string;resident:string;day:number}>};
export function useModel(g:Game, reply:(q:Request)=>unknown=()=>({say:'我听你说。',source:null}), verify=true) {
  g.rt.mode='real';
  g.rt.cfg={baseUrl:'http://fixture.invalid/v1',provider:'fixture',model:'fixture',apiKeyEnv:'',apiKey:'test',temperature:0,timeoutMs:300,maxRetries:0};
  return mock.method(globalThis,'fetch',async(_url:Parameters<typeof fetch>[0],init?:RequestInit)=>{
    const q:Request=JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
    const content=q.task==='verify_speech'?{ok:verify}:q.task==='conversation'?reply(q):{};
    return Response.json({choices:[{message:{content:JSON.stringify(content)}}]});
  });
}
