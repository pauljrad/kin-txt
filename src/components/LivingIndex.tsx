import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
type Tab = 'my-texts' | 'library' | 'news';
export function LivingIndex({tab,onSelect,onMenu}:{tab:Tab;onSelect:(t:Tab)=>void;onMenu:()=>void}) {
 const canvas=useRef<HTMLCanvasElement>(null);
 const target=useRef({x:0,y:0});
 const [tilt,setTilt]=useState(false);
 const [study,setStudy]=useState(0);
 const seed=Math.floor(Date.now()/86400000)+study;
 useEffect(()=>{
  const c=canvas.current;const g=c?.getContext('2d');if(!c||!g)return;
  let id=0,x=0,y=0;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw=(t:number)=>{
   x+=(target.current.x-x)*.08;y+=(target.current.y-y)*.08;
   const a=reduced?0:t*.00015;g.fillStyle='#000';g.fillRect(0,0,720,480);
   g.save();g.translate(360+x*35,240+y*25);g.rotate(x*.12);g.strokeStyle='#fff';g.fillStyle='#fff';g.lineWidth=1.5;
   if(tab==='my-texts'){
    for(let i=0;i<23;i++){g.beginPath();g.arc(0,0,18+i*8,a+i*.14,a+i*.14+Math.PI*(1.1+seed%7*.09));g.stroke();}
    g.beginPath();g.arc(Math.cos(a*3)*135,Math.sin(a*3)*135,8,0,Math.PI*2);g.fill();
   }else if(tab==='library'){
    for(let i=0;i<15;i++){g.save();g.rotate((i-7)*(.08+x*.035)+Math.sin(a+i*.2)*.08);g.strokeRect(-95,-155,190,310);g.restore();}
   }else{
    g.beginPath();g.arc(0,0,175,0,Math.PI*2);g.stroke();
    for(let i=-4;i<=4;i++){g.beginPath();g.ellipse(0,i*35,Math.sqrt(30625-i*i*1225),12+Math.abs(y)*15,0,0,Math.PI*2);g.stroke();}
    for(let i=0;i<10;i++){g.beginPath();g.ellipse(0,0,Math.max(1,Math.abs(Math.sin(i*Math.PI/10+a+x))*175),175,0,0,Math.PI*2);g.stroke();}
   }g.restore();if(!reduced)id=requestAnimationFrame(draw);
  };id=requestAnimationFrame(draw);return()=>cancelAnimationFrame(id);
 },[tab,seed]);
 useEffect(()=>{if(!tilt)return;const f=(e:DeviceOrientationEvent)=>{target.current={x:Math.max(-1,Math.min(1,(e.gamma||0)/30)),y:Math.max(-1,Math.min(1,((e.beta||0)-40)/40))}};window.addEventListener('deviceorientation',f);return()=>window.removeEventListener('deviceorientation',f)},[tilt]);
 async function enableTilt(){try{const D=window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {requestPermission?:()=>Promise<string>};if(!D)return;if(D.requestPermission&&await D.requestPermission()!=='granted')return;setTilt(v=>!v)}catch{}}
 return <section className="w-full bg-black text-white px-2 pb-5">
 <div className="flex justify-between items-center"><motion.button whileTap={{scale:.92,letterSpacing:8}} onClick={onMenu} className="font-display text-4xl tracking-tight" aria-label="KiN-TXT menu">KiN-TXT<span className="text-xs align-top ml-1">●</span></motion.button><button onClick={enableTilt} aria-pressed={tilt} className="border border-white/40 rounded-full w-10 h-10" aria-label="Toggle tilt interaction">◉</button></div>
 <canvas ref={canvas} width={720} height={480} className="w-full max-h-[30vh] object-contain touch-pan-y" onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();target.current={x:(e.clientX-r.left)/r.width*2-1,y:(e.clientY-r.top)/r.height*2-1}}} onPointerLeave={()=>{target.current={x:0,y:0}}} onPointerDown={()=>setStudy(v=>v+1)} aria-label="Interactive daily geometric artwork"/>
 <div className="flex justify-between text-[9px] font-mono tracking-widest text-white/60 pb-4"><span>STUDY {seed%1000} / {tab==='library'?'FORM':tab==='news'?'PERSPECTIVE':'RHYTHM'}</span><button onClick={()=>setStudy(v=>v+1)}>NEW COMPOSITION ↻</button></div>
 {([['my-texts','Read.','01 / MY TXTs'],['library','Literature.','02 / DISCOVER'],['news','Global Voices.','03 / EXPLORE']] as const).map(([key,label,n])=><motion.button key={key} whileTap={{scale:.97}} onClick={()=>onSelect(key)} className={'w-full border-t border-white/30 py-3 flex items-center justify-between text-left '+(tab===key?'bg-white text-black px-3':'text-white')}><motion.span layout className="font-display text-4xl sm:text-5xl">{label}</motion.span><span className="text-[9px] font-mono tracking-widest">{n} ↗</span></motion.button>)}
 <div className="border-t border-white/30 pt-3 text-[9px] tracking-[.22em] text-white/60">READING. RHYTHM. FOCUS.</div>
 </section>
}