// CREATE / an instrument of composition.
// A procession of fine rectangular film gates is wound into a three-dimensional
// optical aperture. Nothing is filled: the image is made entirely from ink lines.
export function createCreatorPress(root,reduced){
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{const t=clamp(x);return t*t*(3-2*t)};
  let entered=false,start=0,last=0,gesture=null,strike=-1e9;
  const base={yaw:-.10,pitch:.06,wind:2.19,depth:.0,bank:-.04};
  const state={...base},target={...base},vel={yaw:0,pitch:0,wind:0,depth:0,bank:0};
  function reset(){Object.assign(state,base);Object.assign(target,base);for(const key in vel)vel[key]=0;}
  function enter(){entered=true;start=performance.now();last=0;gesture=null;strike=-1e9;reset();}
  function leave(){entered=false;gesture=null;}
  const valid=e=>entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&
    e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  function begin(e){
    if(!valid(e)||gesture)return false;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};strike=performance.now();
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||e.pointerId!==gesture.id)return false;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    gesture.moved+=Math.hypot(dx,dy);
    if(!reduced){
      const w=Math.max(root.clientWidth,1),h=Math.max(root.clientHeight,1);
      // Moving sideways winds the successive film gates against one another;
      // moving up/down changes depth through the optical passage.
      target.wind=clamp(target.wind+dx/w*4.4,.25,4.2);
      target.yaw=clamp(target.yaw+dx/w*.8,-.65,.55);
      target.depth=clamp(target.depth+dy/h*1.6,-.28,.60);
      target.pitch=clamp(target.pitch-dy/h*.78,-.4,.42);
      target.bank=clamp(target.bank+dx/w*.26,-.32,.27);
    }
    gesture.x=e.clientX;gesture.y=e.clientY;return true;
  }
  function end(e){
    if(!gesture||gesture.id!==e.pointerId)return false;
    if(gesture.moved<8){strike=performance.now();if(!reduced)target.wind=target.wind>2.55?1.75:target.wind+.42;}
    gesture=null;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;
  }
  function draw(ctx,w,h,alpha){
    const now=performance.now(),elapsed=reduced?2600:now-start,dt=clamp(last?(now-last)/1000:1/60,.008,.075);last=now;
    for(const key of Object.keys(state)){
      const omega=10.5,x=state[key]-target[key],b=vel[key]+omega*x,d=Math.exp(-omega*dt);
      state[key]=target[key]+(x+b*dt)*d;vel[key]=(vel[key]-omega*b*dt)*d;
    }
    const cx=w*.575,cy=h*.326,scale=Math.min(w*.355,h*.205);
    const yaw=state.yaw,pitch=state.pitch,cyaw=Math.cos(yaw),syaw=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    function project(x,y,z){
      const ax=x*cyaw-z*syaw,az=x*syaw+z*cyaw;
      const ay=y*cp-az*sp,depth=y*sp+az*cp;
      const k=1/(1+Math.max(-.6,depth)*.55);
      return {x:cx+scale*ax*k,y:cy+scale*ay*k,depth};
    }
    const gates=[];
    const count=61;
    for(let i=0;i<count;i++){
      const t=i/(count-1);
      // The far gate traces first, then the linework closes towards the eye.
      const delay=(1-t)*420+i%4*17;
      const grow=ease((elapsed-delay)/1050);if(grow<=.001)continue;
      const turn=ease((elapsed-delay-45)/1420);
      const age=now-strike;
      const pulse=!reduced&&age>=0&&age<1400?Math.exp(-Math.pow((t-age/1400)/.11,2))*(1-age/1400):0;
      const angle=state.bank+state.wind*t+(1-turn)*(1-t)*1.15;
      const c=Math.cos(angle),s=Math.sin(angle);
      // A close gate is portrait; farther gates tuck towards a subtle,
      // off-centre vanishing point. The curved path and twisting plane make
      // the aperture spatial rather than a flat concentric-square graphic.
      const x0=.33*Math.sin(t*Math.PI*.91)-.30*t;
      const y0=-.18*t+.12*Math.sin(t*Math.PI*2);
      const z0=t*(2.56+state.depth*.85)+state.depth*.5;
      const sx=(1.035+.015*Math.sin(t*Math.PI))*grow;
      const sy=1.23*grow;
      const corners=[[-sx,-sy],[sx,-sy],[sx,sy],[-sx,sy]];
      const points=corners.map(([x,y])=>project(x0+x*c-y*s,y0+x*s+y*c,z0));
      gates.push({points,t,grow,pulse,depth:points.reduce((sum,p)=>sum+p.depth,0)/4});
    }
    gates.sort((a,b)=>b.depth-a.depth);
    ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();ctx.lineJoin="miter";ctx.lineCap="butt";
    // Fine square corners are the signature. Three white guide frames
    // punctuate the field like registration marks on a vintage film poster.
    for(const g of gates){
      const guide=Math.abs(g.t-.02)<.014||Math.abs(g.t-.30)<.014||Math.abs(g.t-.66)<.014;
      const ink=clamp(.51+(1-g.t)*.27+g.pulse*.26+(guide?.14:0),.32,.97);
      ctx.globalAlpha=alpha*g.grow*ink;ctx.strokeStyle="#f0efe9";ctx.lineWidth=(guide?1.18:.77)*clamp(w/390,.8,1.55);
      const p=g.points;
      // A deliberate cut in the fourth side is a compositional register,
      // not an irregular shape. All cuts remain in the same local position.
      const gap=.065;
      const a=p[3],b=p[0],q1={x:a.x+(b.x-a.x)*(.53-gap),y:a.y+(b.y-a.y)*(.53-gap)},q2={x:a.x+(b.x-a.x)*(.53+gap),y:a.y+(b.y-a.y)*(.53+gap)};
      ctx.beginPath();ctx.moveTo(q2.x,q2.y);ctx.lineTo(p[0].x,p[0].y);
      ctx.lineTo(p[1].x,p[1].y);ctx.lineTo(p[2].x,p[2].y);ctx.lineTo(p[3].x,p[3].y);ctx.lineTo(q1.x,q1.y);ctx.stroke();
    }
    ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
