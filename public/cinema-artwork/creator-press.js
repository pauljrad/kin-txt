// An interactive letterpress sculpture in black and white: individually
// composed blocks form a kinetic K. Only the approved chapter instantiates it.
export function createCreatorPress(root, reduced) {
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{const t=clamp(x);return t*t*(3-2*t)};
  const bars=[];
  for(let i=0;i<31;i++){
    const y=-1.18+i*.078;
    // Continuous vertical stem and two angular branches. Independent slugs
    // deliberately leave a hairline gap, like pieces of movable type.
    bars.push({x:-.79,y,w:.32,h:.056,id:i*2});
    const span=Math.abs(y), left=-.34+Math.max(0,span-.12)*.88;
    bars.push({x:left,y,w:.34+Math.max(0,.15-span)*1.6,h:.056,id:i*2+1});
  }
  let entered=false,start=0,last=0,gesture=null,pulse=-1e9;
  let yaw=.23,pitch=-.12,goalYaw=.23,goalPitch=-.12,spread=0,goalSpread=0;
  const valid=e=>entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  function enter(){entered=true;start=performance.now();last=0;gesture=null;yaw=goalYaw=.23;pitch=goalPitch=-.12;spread=goalSpread=0;pulse=-1e9;}
  function leave(){entered=false;gesture=null;goalSpread=0}
  function begin(e){
    if(!valid(e)||gesture)return false;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY};pulse=performance.now();goalSpread=.17;
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||e.pointerId!==gesture.id)return false;
    if(!reduced){
      const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
      goalYaw=clamp(goalYaw+dx/root.clientWidth*1.25,-.78,.78);
      goalPitch=clamp(goalPitch-dy/root.clientHeight*.9,-.48,.35);
      goalSpread=clamp(Math.abs(dx)+Math.abs(dy),0,24)/120+.08;
    }
    gesture.x=e.clientX;gesture.y=e.clientY;return true;
  }
  function end(e){if(!gesture||e.pointerId!==gesture.id)return false;gesture=null;goalSpread=0;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;}
  function draw(ctx,w,h,alpha){
    const now=performance.now(),dt=clamp(last?(now-last)/1000:1/60,.008,.075);last=now;
    const progress=reduced?2600:now-start, spring=1-Math.exp(-dt*9);
    yaw+=(goalYaw-yaw)*spring;pitch+=(goalPitch-pitch)*spring;spread+=(goalSpread-spread)*spring;
    const scale=Math.min(w*.39,h*.23), centerX=w*.61, centerY=h*.335;
    const cY=Math.cos(yaw),sY=Math.sin(yaw),cP=Math.cos(pitch),sP=Math.sin(pitch);
    function project(x,y,z){const tx=x*cY-z*sY,tz=x*sY+z*cY,ty=y*cP-tz*sP,depth=y*sP+tz*cP;const perspective=1/(1+depth*.14);return {x:centerX+scale*tx*perspective,y:centerY+scale*ty*perspective,z:depth};}
    const faces=[];
    for(const b of bars){
      const delay=(b.id%12)*37+Math.floor(b.id/12)*30;
      const grow=ease((progress-delay)/1050);if(grow<=.001)continue;
      const offset=(b.id%2?1:-1)*(1-grow)*(1.5+(b.id%5)*.16);
      const wave=clamp(1-(now-pulse)/900)*Math.sin(b.id*.30-(now-pulse)*.008);
      const x=b.x+offset+spread*Math.sin(b.id*.4), y=b.y, z=(1-grow)*.43+spread*Math.cos(b.id*.28)+.045*wave;
      const x0=x-b.w*.5,x1=x+b.w*.5,y0=y-b.h*.5,y1=y+b.h*.5,z0=z-.09,z1=z+.09;
      const v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]].map(a=>project(...a));
      const quads=[[0,1,2,3,238],[4,5,6,7,69],[0,1,5,4,156],[3,2,6,7,63],[0,3,7,4,116],[1,2,6,5,100]];
      for(const [a,b,c,d,ink] of quads){const corners=[v[a],v[b],v[c],v[d]], depth=corners.reduce((n,p)=>n+p.z,0)/4;faces.push({corners,depth,ink,grow});}
    }
    faces.sort((a,b)=>b.depth-a.depth);ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    for(const f of faces){
      ctx.globalAlpha=alpha*f.grow;ctx.fillStyle="rgb("+f.ink+","+f.ink+","+f.ink+")";
      ctx.beginPath();f.corners.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
