import {useState} from 'react';
import {people,type Resident} from './client';
import {LOCAL_ART} from '../echo/localArt';

// Original vector busts for distributable builds. Local development can display the team's source portraits.
const coats:Record<Resident,string>={N01:'#574957',N02:'#424f62',N03:'#657f77',N04:'#695d46',N05:'#884f42',N06:'#827858'};
function Engraving({id}:{id:Resident}) {
  const long=id==='N03'||id==='N05';
  return <svg viewBox="0 0 240 280" preserveAspectRatio="xMidYMax meet" role="img" aria-label={`${people[id]}半身立绘`}>
    <g stroke="#303638" strokeWidth="2.4" strokeLinejoin="round">
      {long && <path fill="#393734" d="M81 72Q57 91 70 139T56 211Q90 225 117 191L164 205Q184 178 162 135L151 78Z"/>}
      <path fill="#ae8168" d="M103 132L101 166 79 181 122 214 160 180 139 160 138 123Z"/>
      <path fill={coats[id]} d="M8 283L17 221Q19 201 38 192L87 171 99 157 119 183 140 155 153 170 201 189Q222 196 227 220L239 283Z"/>
      <path fill="#d5c6a6" d="M100 157L119 179 140 155 146 166 119 203 90 169Z"/>
      <path fill="#d6ab87" d="M79 87Q77 43 119 42 163 40 162 84L155 115 147 137 127 152Q119 157 111 151L88 133 82 112Q70 108 73 94Z"/>
      <path stroke="none" fill="#bc9075" d="M149 76L161 79 154 113 146 135 126 150 116 150 134 138 146 115Z"/>
      <path fill="#363636" d={long?'M75 99Q61 58 88 37 115 15 147 38 175 59 158 98L149 72Q131 69 119 48 109 75 81 87L81 105Z':'M77 96Q64 60 88 40 106 20 132 31 169 31 165 77L154 97 149 70 123 61 96 73 84 75 82 100Z'}/>
      <path fill="none" d="M91 88Q99 84 107 87M128 87Q138 82 147 86M92 95Q100 91 106 95M128 94Q137 90 145 94M117 97L113 114 120 116M108 129Q121 131 131 126"/>
      <path fill="#343839" d="M99 94h3v4h-3zM136 93h3v4h-3z"/>
      <path fill="none" opacity=".45" d="M38 205l13 32-6 44m156-76-14 35 5 41M91 175l17 35-9 71m48-104-22 39 5 65"/>
      {id==='N02' && <g><path fill="#394652" d="M75 68L80 37 102 29 143 32 159 44 161 68 148 73 93 68Z"/><path fill="#897d64" d="M75 61L159 60 161 66 77 69Z"/><path fill="#373e42" d="M59 182l15-5 103 104h-24Z"/><path fill="#d0ad75" d="M86 204l10-10 13 14-10 10Z"/></g>}
      {id==='N01' && <g><path fill="#45404a" d="M78 64L83 30 96 19 146 22 157 36 159 66Z"/><path fill="#a88b61" d="M79 57h80v7H79z"/><path fill="#504744" d="M109 140q13 8 24-3l-5 21-10 9Z"/></g>}
      {id==='N03' && <g><circle fill="#393936" cx="77" cy="54" r="18"/><path stroke="#a8ad87" strokeWidth="5" d="M60 60l44-26"/><path fill="#c6c2a2" d="M78 179l8 3v29l59 1 6-35 9 4-4 100H80Z"/></g>}
      {id==='N04' && <g><path fill="#80714f" d="M52 68L89 48 108 28 136 28 151 48 182 69 174 76 65 77Z"/><path fill="#4d4a3e" d="M46 189l50-29 24 28 24-26 49 25-18 20-55-7-49 13Z"/></g>}
      {id==='N05' && <g><circle fill="#393734" cx="151" cy="42" r="20"/><path stroke="#c49e64" strokeWidth="4" d="M129 54l45-24"/><circle fill="#d9b477" cx="153" cy="110" r="4"/><path fill="#c19564" d="M92 168l27 24 25-29 7 7-31 39-35-34Z"/></g>}
      {id==='N06' && <g><path fill="#3e3d39" d="M76 81l1-29 16-20 23-9 18 6-16 17-9 29-6-13-14 25Z"/><path fill="#9b8968" d="M82 172l18-7 21 22 19-24 16 9-13 33-33 10-2-17Z"/><path fill="#a88b5c" d="M152 212h25l-2 26-22 1Z"/></g>}
    </g></svg>;
}
export default function Portrait({id}:{id:Resident}) {
  const [missing,setMissing]=useState(false);
  return <figure className="seven-portrait">{LOCAL_ART && !missing
    ? <img src={`/local-art/seven/${id}.png`} alt={`${people[id]}半身立绘`} onError={()=>setMissing(true)}/>
    : <Engraving id={id}/>}</figure>;
}
