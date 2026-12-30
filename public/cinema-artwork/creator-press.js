// CREATE — The Cut. One image made out of two interlocking fields of ruled
// ink. A diagonal seam moves through the print like a film-editor's cut.
export function createCreatorPress(root,reduced){
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  let entered=false,start=0,last=0,gesture=null;
  let x=0,tx=0,vx=0,y=0,ty=0,vy=0,sequence=0;
  const ink='#f0efe9';
  function enter(){entered=true;start=performance.now();last=0;gesture=null;x=tx=vx=y=ty=vy=sequence=0;}
  function leave(){entered=false;gesture=null;}
  const valid=e=>entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&
    e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  function begin(e){
    if(!valid(e)||gesture)return false;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||gesture.id!==e.pointerId)return false;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture.moved+=Math.hypot(dx,dy);
    if(!reduced){tx=clamp(tx+dx/Math.max(1,root.clientWidth)*2.65,-1,1);ty=clamp(ty+dy/Math.max(1,root.clientHeight)*3.3,-1,1);}
    gesture.x=e.clientX;gesture.y=e.clientY;return true;
  }
  function end(e,cancelled=false){
    if(!gesture||gesture.id!==e.pointerId)return false;
    if(!reduced&&!cancelled&&gesture.moved<8){sequence=(sequence+1)%3;tx=[0,.67,-.67][sequence];ty=[0,-.37,.42][sequence];}
    gesture=null;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;
  }
  function draw(ctx,w,h,alpha){
    const now=performance.now(),age=reduced?3000:now-start,dt=clamp(last?(now-last)/1000:1/60,.008,.07);last=now;
    const spring=(a,v,b,o)=>{const d=a-b,k=v+o*d,f=Math.exp(-o*dt);return [b+(d+k*dt)*f,(v-o*k*dt)*f]};
    [x,vx]=spring(x,vx,tx,9);[y,vy]=spring(y,vy,ty,9);
    // Intentional asymmetry: the leading edge climbs to the upper right.
    // The illustration spans the stage, without a picture-card frame.
    const S=Math.min(w*.735,h*.365),cx=w*.53,cy=h*.315;
    const u=ease(age/1300),rotation=-.54+x*.24+(1-u)*.49-.18*Math.sin(u*Math.PI);
    ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();ctx.translate(cx,cy);ctx.scale(S,S);ctx.rotate(rotation);
    ctx.fillStyle=ink;
    // A slash through the artwork bends into a sharp hinge. The endpoints
    // define the same seam for BOTH fields, so the cut reads as one geometry.
    const hinge=.09+y*.19, cut=t=>.08+.21*Math.abs(t-hinge)-.35*t+x*.16;
    // Left field: a tapered sequence of long parallel bars. Varying
    // intervals in the ink create syncopation; cut lengths alone define
    // the silhouette, not an imposed rectangle.
    const count=37;
    for(let i=0;i<count;i++){
      const q=i/(count-1),t=-.58+q*1.16;
      const halfStep=1.16/(count-1)/2;
      const p=ease((age-55-i*14)/880);
      if(p<.001)continue;
      const thick=halfStep*(.25+.42*Math.sin(q*Math.PI)**2+.12*Math.sin(i*.53)**2);
      const a=t-thick,b=t+thick;
      const edge=s=>-.48+.24*Math.abs(s+.29)+.05*y-.12*s;
      const ra=cut(a)-.035,rb=cut(b)-.035;
      const la=edge(a),lb=edge(b);
      ctx.globalAlpha=alpha*p;ctx.beginPath();
      ctx.moveTo(ra+(la-ra)*p,a);ctx.lineTo(ra,a);ctx.lineTo(rb,b);ctx.lineTo(rb+(lb-rb)*p,b);ctx.closePath();ctx.fill();
    }
    // Right field: much broader vertical bars at right angles. The slanted
    // boundary is exact, determined by the same cut as the long rules.
    // Draw a continuous poster-shaped clipping region then lay down
    // the moving bands; the negative space between fields remains crisp.
    ctx.save();ctx.beginPath();
    const right=.60+.065*y;
    const t0=-.58,t1=.58;
    ctx.moveTo(cut(t0)+.035,t0);
    ctx.lineTo(right-.09,t0-.08);
    ctx.lineTo(right,.12);
    ctx.lineTo(right-.23,t1+.045);
    ctx.lineTo(cut(t1)+.035,t1);
    ctx.lineTo(cut(hinge)+.035,hinge);
    ctx.closePath();ctx.clip();
    const pitch=.076;
    for(let i=-8;i<16;i++){
      const z=i*pitch+x*.065;
      const inTime=ease((age-250-(i+8)*32)/880);
      if(inTime<=0)continue;
      const yy= -.78+(1-inTime)*1.45;
      ctx.globalAlpha=alpha*inTime;ctx.fillRect(z,yy,pitch*(i%4===0?.80:.58),1.6);
    }
    ctx.restore();
    // One fine offset registration rule follows the cut, giving the
    // split an editorial edge, not a decorative border.
    ctx.globalAlpha=alpha*.65*ease((age-980)/650);
    ctx.lineWidth=.0028;ctx.strokeStyle=ink;ctx.beginPath();
    ctx.moveTo(cut(t0)-.015,t0);ctx.lineTo(cut(hinge)-.015,hinge);ctx.lineTo(cut(t1)-.015,t1);ctx.stroke();
    ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
