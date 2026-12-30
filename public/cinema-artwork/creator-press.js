// CREATE / Wet ink. A vertical black canvas catches actual simulated
// impinging droplets, irregular spreading stains, satellites and viscous runs.
// Nothing is drawn from a texture or looped video.
export function createCreatorPress(root,reduced){
  const TAU=Math.PI*2,INK='#f0efe9',clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
  const out=x=>1-Math.pow(1-clamp(x),3);
  let entered=false,start=0,gesture=null,seed=4619;
  let stains=[],flecks=[],incoming=[],intro=0;
  let unit=1,left=0,H=844;
  // Composite ink once so overlapping opaque paint never reveals seams during tab transitions.
  const print=document.createElement('canvas'),paint=print.getContext('2d');
  function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
  const rand=(a,b)=>a+(b-a)*random();
  const bounds=()=>({top:56,bottom:H*.57});
  function layout(){
    const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);
    unit=Math.min(w,h*.67)/390;left=(w-390*unit)/2;H=h/unit;
  }
  function enter(){
    layout();entered=true;start=performance.now();gesture=null;seed=4619;stains=[];flecks=[];incoming=[];intro=0;
    // A large diagonal gesture of ink, with two counterweights. This is
    // composed, not a random field of identical dots.
    const mid=H*.255;
    incoming=[
      {x:231,y:mid,r:58,a:-.59,e:1.1,at:430,fromX:315,fromY:35,flight:365},
      {x:135,y:mid+91,r:27,a:2.15,e:.84,at:840,fromX:58,fromY:67,flight:310},
      {x:299,y:mid-105,r:17,a:-1.08,e:.77,at:1120,fromX:237,fromY:28,flight:265},
      {x:182,y:mid-68,r:8,a:-.8,e:.65,at:1250,fromX:116,fromY:22,flight:190}
    ];
  }
  function leave(){entered=false;gesture=null;}
  function inkAt(x,y,r,angle,energy,at){
    const {top,bottom}=bounds();
    if(y<top||y>bottom-8||x<-15||x>405)return;
    const phase=rand(0,TAU),nodes=88;
    const spikes=Array.from({length:Math.round(rand(9,16))},()=>{
      const a=rand(0,TAU),bias=.35+.65*Math.pow(.5+.5*Math.cos(a-angle),1.5);
      return {a,h:rand(.12,.95)*bias*energy,width:rand(.034,.104)}
    });
    const points=[];
    for(let i=0;i<nodes;i++){
      const a=i/nodes*TAU;
      let m=.84+.10*Math.sin(3*a+phase)+.062*Math.sin(7*a+1.3*phase)+.039*Math.sin(13*a+phase);
      for(const s of spikes){const d=Math.atan2(Math.sin(a-s.a),Math.cos(a-s.a));m+=s.h*Math.exp(-.5*(d/s.width)**2);}
      // Directional impact: physically long in the direction of the throw,
      // not a symmetrical star or a cartoon explosion.
      m*=1+.26*energy*Math.cos(a-angle);
      points.push([Math.cos(a)*m,Math.sin(a)*m]);
    }
    const arms=[];
    for(let i=0;i<Math.round(7+energy*4);i++){
      const a=angle+rand(-2.4,2.4),len=rand(1.04,1.95)*r*energy;
      arms.push({a,len,w:r*rand(.025,.105),bend:rand(-.26,.26),delay:rand(4,65)});
    }
    const runs=[];
    for(let i=0;i<Math.max(1,Math.round(r/12));i++){
      const dx=rand(-.55,.55)*r;
      const dy=Math.sqrt(Math.max(0,r*r-dx*dx))*.51;
      const sx=x+dx,sy=y+dy;
      const length=Math.max(0,Math.min(rand(.65,2)*r+rand(5,40),bottom-sy-6));
      if(length>5)runs.push({x:sx,y:sy,r:clamp(r*rand(.035,.09),.85,4.4),len:length,wait:rand(90,750),time:rand(1800,4800),bend:rand(-3,3)});
    }
    stains.push({x,y,r,angle,energy,points,arms,runs,at});
    // Each fragment has an independent in-plane trajectory and an
    // impact time. Speed influences size, reach and aspect ratio.
    const count=Math.round(clamp(r*.65*energy,9,53));
    for(let i=0;i<count;i++){
      const a=angle+rand(-2.85,2.85),distance=r*rand(.95,2.65)*energy;
      const sx=x+Math.cos(a)*r*.52,sy=y+Math.sin(a)*r*.52;
      const ex=x+Math.cos(a)*distance,ey=y+Math.sin(a)*distance+rand(0,17);
      if(ey<top+5||ey>bottom-5||ex<-4||ex>394)continue;
      const size=clamp(Math.pow(random(),2.35)*r*.11+.5,.55,5.7);
      flecks.push({sx,sy,ex,ey,r:size,aspect:rand(1.05,2.75),a,at:at+rand(0,70),duration:rand(145,375),curve:rand(0,16)});
    }
    // A finite print, not a growing unbounded particle emitter.
    if(stains.length>32){const old=stains.splice(0,stains.length-32);const before=old[old.length-1].at;flecks=flecks.filter(f=>f.at>before);}
    if(flecks.length>580)flecks.splice(0,flecks.length-580);
  }
  function current(){return performance.now()-start;}
  function local(e){layout();return {x:(e.clientX-left)/unit,y:e.clientY/unit};}
  function valid(e){
    return entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&
      e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  }
  function begin(e){
    if(!valid(e)||gesture)return false;
    const {x,y}=local(e),at=current();
    gesture={id:e.pointerId,x,y,ox:x,oy:y,moved:0,last:at,lastInk:at,holdInk:at,holding:false,dx:0,dy:0};
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||e.pointerId!==gesture.id)return false;
    const {x,y}=local(e),at=current(),dx=x-gesture.x,dy=y-gesture.y,delta=Math.hypot(dx,dy);
    gesture.moved+=delta;
    if(delta>1){gesture.dx=dx;gesture.dy=dy;}
    const travel=Math.hypot(x-gesture.ox,y-gesture.oy);
    if(travel>17&&at-gesture.lastInk>65){
      const speed=delta/Math.max(10,at-gesture.last)*1000,energy=clamp(.53+speed/940,.55,1.65),r=clamp(7+speed/43,8,27);
      inkAt(x,y,r,Math.atan2(dy,dx),energy,at);gesture.ox=x;gesture.oy=y;gesture.lastInk=at;
    }
    gesture.x=x;gesture.y=y;gesture.last=at;return true;
  }
  function end(e,cancelled=false){
    if(!gesture||gesture.id!==e.pointerId)return false;
    const at=current();
    if(!cancelled&&!gesture.holding){
      const a=gesture.moved<8?rand(-Math.PI,Math.PI):Math.atan2(gesture.dy,gesture.dx);
      inkAt(gesture.x,gesture.y,gesture.moved<8?rand(16,25):rand(9,17),a,gesture.moved<8?1.05:1.3,at);
    }
    gesture=null;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;
  }
  function ellipse(ctx,x,y,rx,ry,a){ctx.beginPath();ctx.ellipse(x,y,rx,ry,a,0,TAU);ctx.fill();}
  function ribbon(ctx,x,y,angle,len,width,bend){
    const c=Math.cos(angle),s=Math.sin(angle);
    const dx=c*len,dy=s*len,nx=-s,ny=c;
    ctx.beginPath();ctx.moveTo(x+nx*width,y+ny*width);
    ctx.quadraticCurveTo(x+dx*.55+nx*(width*.37+bend),y+dy*.55+ny*(width*.37+bend),x+dx,y+dy);
    ctx.quadraticCurveTo(x+dx*.48+nx*(-width*.28+bend),y+dy*.48+ny*(-width*.28+bend),x-nx*width,y-ny*width);
    ctx.closePath();ctx.fill();
  }
  function paintStain(ctx,s,t){
    const age=reduced?6000:t-s.at;if(age<0)return;
    const p=out(age/170),scale=s.r*(.10+.90*p);
    ctx.save();ctx.translate(s.x,s.y);
    for(const a of s.arms){
      const grow=out((age-a.delay)/255);if(grow<.005)continue;
      const begin=s.r*.56*p;
      const c=Math.cos(a.a),v=Math.sin(a.a);
      ribbon(ctx,c*begin,v*begin,a.a,Math.max(0,a.len*grow-begin),a.w*(.35+.65*p),a.bend*s.r*grow);
    }
    // Surface tension rounds the small contour irregularities. Taking
    // midpoints of the sampled contour gives rounded tips, not polygons.
    const points=s.points, n=points.length;
    ctx.beginPath();
    ctx.moveTo((points[n-1][0]+points[0][0])*.5*scale,(points[n-1][1]+points[0][1])*.5*scale);
    for(let i=0;i<n;i++){
      const a=points[i],b=points[(i+1)%n];
      ctx.quadraticCurveTo(a[0]*scale,a[1]*scale,(a[0]+b[0])*.5*scale,(a[1]+b[1])*.5*scale);
    }
    ctx.closePath();ctx.fill();ctx.restore();
    // Viscous runoff: each run starts at the real lower contour and
    // grows downward, slows with surface drag and ends in a heavy bead.
    for(const d of s.runs){
      const a=clamp((age-d.wait)/d.time);if(a===0)continue;
      const growth=1-Math.exp(-3*a*a);
      const len=d.len*growth,tip=d.x+d.bend*growth,b=d.r;
      ctx.beginPath();ctx.moveTo(d.x-b*.92,d.y);
      ctx.bezierCurveTo(d.x-b*.48,d.y+len*.36,tip-b*.46,d.y+len*.78,tip-b*.7,d.y+len);
      ctx.quadraticCurveTo(tip,d.y+len+b*1.8,tip+b*.7,d.y+len);
      ctx.bezierCurveTo(tip+b*.46,d.y+len*.78,d.x+b*.48,d.y+len*.36,d.x+b*.92,d.y);
      ctx.closePath();ctx.fill();ellipse(ctx,tip,d.y+len,b*.78,b*1.25,0);
    }
  }
  function draw(ctx,w,h,alpha){
    layout();
    const t=reduced?6500:current();
    while(intro<incoming.length&&t>=incoming[intro].at){const q=incoming[intro++];inkAt(q.x,q.y,q.r,q.a,q.e,q.at);}
    if(gesture&&!reduced&&gesture.moved<8&&t-gesture.lastInk>440){
      const initial=!gesture.holding;gesture.holding=true;gesture.lastInk=t;
      if(initial)inkAt(gesture.x,gesture.y,20,Math.PI*.5,.64,t);
      else if(stains.length){
        const s=stains[stains.length-1];
        if(s.runs.length<8){const {bottom}=bounds();const sy=gesture.y+rand(8,15),len=Math.min(rand(30,92),bottom-sy-8);
          if(len>5)s.runs.push({x:gesture.x+rand(-12,12),y:sy,r:rand(1.4,2.7),len,wait:t-s.at,time:rand(1200,3100),bend:rand(-2,2)});}
      }
    }
    const ratio=Math.min(2,window.devicePixelRatio||1),pw=Math.ceil(w*ratio),ph=Math.ceil(h*ratio);
    if(print.width!==pw||print.height!==ph){print.width=pw;print.height=ph;}
    paint.setTransform(ratio,0,0,ratio,0,0);paint.clearRect(0,0,w,h);
    paint.save();paint.translate(left,0);paint.scale(unit,unit);paint.fillStyle=INK;
    for(const q of incoming.slice(intro)){
      const p=clamp((t-q.at+q.flight)/q.flight);if(!p)continue;
      const px=q.fromX+(q.x-q.fromX)*p,py=q.fromY+(q.y-q.fromY)*p*p;
      const a=Math.atan2((q.y-q.fromY)*2*p,q.x-q.fromX);
      ellipse(paint,px,py,q.r*.12*(1+.5*p),q.r*.074,a);
    }
    for(const f of flecks){
      const q=reduced?1:clamp((t-f.at)/f.duration);if(!q)continue;
      const p=out(q);
      ellipse(paint,f.sx+(f.ex-f.sx)*p,f.sy+(f.ey-f.sy)*p-Math.sin(q*Math.PI)*f.curve,
        f.r*f.aspect*(.65+.35*p),f.r*(.4+.6*p),f.a);
    }
    for(const s of stains)paintStain(paint,s,t);
    paint.restore();
    ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(print,0,0,w,h);ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
