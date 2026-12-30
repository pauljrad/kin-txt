// Chapter VI: a ruled, folded field of ink. Fine, parallel lines flow through
// a single geometric surface, like a title sequence printed in two inks.
// The artwork uses the same black/white line vocabulary as Read and World.
export function createCreatorPress(root,reduced){
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const ease=v=>{const t=clamp(v);return t*t*(3-2*t)};
  const mix=(a,b,t)=>a+(b-a)*t;
  let entered=false,start=0,last=0,gesture=null,impact=-1e9,impactY=.5;
  const camera={yaw:.09,pitch:-.10,curl:0},target={...camera};
  const velocity={yaw:0,pitch:0,curl:0};
  const valid=e=>entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&
    e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  function enter(){
    entered=true;start=performance.now();last=0;gesture=null;impact=-1e9;
    Object.assign(camera,{yaw:.09,pitch:-.10,curl:0});Object.assign(target,camera);
    for(const key in velocity)velocity[key]=0;
  }
  function leave(){entered=false;gesture=null;target.curl=0;}
  function begin(e){
    if(!valid(e)||gesture)return false;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY};impact=performance.now();impactY=clamp((e.clientY/root.clientHeight-.09)/.46);target.curl=.18;
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||e.pointerId!==gesture.id)return false;
    if(!reduced){
      const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
      target.yaw=clamp(target.yaw+dx/root.clientWidth*1.5,-.9,.9);
      target.pitch=clamp(target.pitch+dy/root.clientHeight*.8,-.44,.38);
      target.curl=clamp(target.curl+dy/root.clientHeight*1.2,-.40,.40);
      impactY=clamp((e.clientY/root.clientHeight-.09)/.46);impact=performance.now();
    }
    gesture.x=e.clientX;gesture.y=e.clientY;return true;
  }
  function end(e){if(!gesture||e.pointerId!==gesture.id)return false;gesture=null;target.curl=0;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;}

  function draw(ctx,w,h,alpha){
    const now=performance.now(),dt=clamp(last?(now-last)/1000:1/60,.008,.075);last=now;
    const elapsed=reduced?2600:now-start;
    for(const key of ["yaw","pitch","curl"]){
      // Critically-damped, frame-rate-independent movement.
      const omega=10, x=camera[key]-target[key], b=velocity[key]+omega*x, decay=Math.exp(-omega*dt);
      camera[key]=target[key]+(x+b*dt)*decay;
      velocity[key]=(velocity[key]-omega*b*dt)*decay;
    }
    const scale=Math.min(w*.385,h*.22), cx=w*.59,cy=h*.335;
    const yaw=camera.yaw,pitch=camera.pitch;
    const cY=Math.cos(yaw),sY=Math.sin(yaw),cP=Math.cos(pitch),sP=Math.sin(pitch);
    function project(x,y,z){
      const tx=x*cY-z*sY,tz=x*sY+z*cY,ty=y*cP-tz*sP,depth=y*sP+tz*cP;
      const inv=1/(1+depth*.14);
      return {x:cx+scale*tx*inv,y:cy+scale*ty*inv,z:depth};
    }
    const lines=[];
    const n=72;
    for(let i=0;i<n;i++){
      const t=i/(n-1),v=t*2-1;
      const delay=Math.abs(t-.5)*335+(i%3)*32;
      let open=ease((elapsed-delay)/1280);
      if(open<.001)continue;
      const age=now-impact;
      const ripple=reduced||age>1400?0:Math.exp(-Math.pow((Math.abs(t-impactY)-age*.00048)/.135,2))*(1-age/1400);
      // Two angular planes share a spine. A full rotation is expressed
      // entirely by the direction and spacing of the parallel ruled lines.
      // An offset central crease makes the silhouette asymmetrical like a
      // mid-century print, rather than drawing a literal letter or object.
      const theta=-.76+t*Math.PI*1.03+camera.curl*v*.9+(1-open)*1.10*(v<0?-1:1)+ripple*.16;
      const center=.17*Math.sin((t-.15)*Math.PI*2);
      const length=(.97-.085*Math.cos(t*Math.PI*2))*open;
      const y=v*1.16;
      const left=[],right=[];
      for(let j=0;j<=14;j++){
        const u=j/14;
        // Two line segments meet at a precise folded crease; small
        // curvature only supplies perspective, not a thick extruded block.
        const l=-u*length, r=u*length*.92;
        const angleL=theta-.29*Math.sin(Math.PI*t);
        const angleR=theta+.24*Math.sin(Math.PI*t);
        left.push(project(center+l*Math.cos(angleL),y+.07*l*Math.sin(theta),l*Math.sin(angleL)));
        right.push(project(center+r*Math.cos(angleR),y+.07*r*Math.sin(theta),r*Math.sin(angleR)));
      }
      const a=[...left.reverse(),...right.slice(1)];
      const depth=a.reduce((total,p)=>total+p.z,0)/a.length;
      lines.push({t,points:a,depth,open,ripple});
    }
    lines.sort((a,b)=>b.depth-a.depth);
    ctx.save(); ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    ctx.lineCap="butt";ctx.lineJoin="round";
    for(const line of lines){
      const brightness=clamp(.66+line.ripple*.27+(1-line.depth)*.075,.38,.96);
      ctx.globalAlpha=alpha*brightness*line.open;
      ctx.strokeStyle="#f1f0ea";ctx.lineWidth=clamp(w/420, .72, 1.45);
      ctx.beginPath();line.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();
    }
    // One fine contour on each edge makes the fold legible without filling
    // in the field. The empty space is the art.
    if(elapsed>1150){
      const order=[...lines].sort((a,b)=>a.t-b.t);
      for(const edge of [0,-1]){
        ctx.globalAlpha=alpha*.38*ease((elapsed-1150)/500);ctx.lineWidth=.75;ctx.strokeStyle="#efeee7";ctx.beginPath();
        order.forEach((line,i)=>{const p=line.points.at(edge);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y)});ctx.stroke();
      }
    }
    ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
