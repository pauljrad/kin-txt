// CREATE / Counterpoint.
// A movable, flat graphic score: solid ink, quarter circles, split disks and
// syncopated bands. Like a monochrome letterpress jazz sleeve, not 3D scenery.
export function createCreatorPress(root,reduced){
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
  const TAU=Math.PI*2, Q=Math.PI/2;
  let entered=false,start=0,last=0,gesture=null,phase=0,target=0,velocity=0,accent=0,accentTarget=0,accentVel=0;
  function enter(){entered=true;start=performance.now();last=0;gesture=null;phase=target=velocity=accent=accentTarget=accentVel=0;}
  function leave(){entered=false;gesture=null;}
  const valid=e=>entered&&e.isPrimary&&e.button===0&&e.clientX>22&&e.clientX<root.clientWidth-22&&
    e.clientY>48&&e.clientY<root.clientHeight*.58&&!e.target.closest?.(".brand,.edge,.panel,.scene button,#creator-controls");
  function begin(e){
    if(!valid(e)||gesture)return false;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};
    try{root.setPointerCapture(e.pointerId)}catch{}return true;
  }
  function move(e){
    if(!gesture||e.pointerId!==gesture.id)return false;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    gesture.moved+=Math.hypot(dx,dy);
    if(!reduced){
      target+=dx/Math.max(1,root.clientWidth)*3.4;
      accentTarget=clamp(accentTarget+dy/Math.max(1,root.clientHeight)*3.0,-.8,.8);
    }
    gesture.x=e.clientX;gesture.y=e.clientY;return true;
  }
  function end(e){
    if(!gesture||gesture.id!==e.pointerId)return false;
    if(!reduced){
      if(gesture.moved<8)target=Math.round(target)+1;
      else target=Math.round(target);
      accentTarget=0;
    }
    gesture=null;try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}return true;
  }
  // A continuous 4-beat cycle, but each tile has its own rhythmic entry.
  const modules=[
    {x:1,y:0,kind:'quarter',a:0,turn:1,delay:100},
    {x:2,y:0,kind:'quarter',a:1,turn:-1,delay:235},
    {x:0,y:1,kind:'lines',a:0,turn:1,delay:390},
    {x:1,y:1,kind:'quarter',a:3,turn:-1,delay:290},
    {x:2,y:1,kind:'quarter',a:2,turn:1,delay:440},
    {x:0,y:2,kind:'triangle',a:0,turn:-1,delay:550},
    {x:1,y:2,kind:'stripes',a:0,turn:1,delay:610},
    {x:2,y:2,kind:'quarter',a:0,turn:-1,delay:695},
    {x:0,y:3,kind:'stripes',a:1,turn:1,delay:745},
    {x:1,y:3,kind:'triangle',a:2,turn:1,delay:825},
    {x:2,y:3,kind:'lines',a:1,turn:-1,delay:910}
  ];
  function draw(ctx,w,h,alpha){
    const now=performance.now(),elapsed=reduced?3000:now-start,dt=clamp(last?(now-last)/1000:1/60,.008,.065);last=now;
    function spring(x,v,to,omega){const d=x-to,b=v+omega*d,f=Math.exp(-omega*dt);return [to+(d+b*dt)*f,(v-omega*b*dt)*f];}
    [phase,velocity]=spring(phase,velocity,target,10);
    [accent,accentVel]=spring(accent,accentVel,accentTarget,8);
    const size=Math.min(w*.255,h*.105),gap=size*.037,half=size/2-gap/2;
    const x0=w*.245,y0=h*.148;
    ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
    // All marks are flat and use the same off-white ink as the typography.
    ctx.fillStyle='#f0efe9';
    for(let i=0;i<modules.length;i++){
      const m=modules[i],p=smooth((elapsed-m.delay)/790);
      if(p<=0)continue;
      // Entry is physical typesetting: pieces slide into place and turn
      // on the beat. When the finger moves, the score turns in counterpoint.
      const entry=(1-p);
      const flex=accent*Math.sin(i*1.25+phase*1.3)*size*.19;
      ctx.save();
      ctx.globalAlpha=alpha*Math.min(1,p*2.6);
      ctx.translate(x0+m.x*size+(m.y%2?0:1)*entry*size*.62+flex,
                    y0+m.y*size-entry*size*(1.5+i%3*.35));
      const offset=phase*m.turn*Q;
      ctx.rotate(m.a*Q+offset-entry*(i%2?1:-1)*Q);
      // Crisp modular corners. Each mark remains the same physical size,
      // with its own negative space instead of a shared texture.
      ctx.beginPath();ctx.rect(-half,-half,half*2,half*2);ctx.clip();
      switch(m.kind){
        case 'quarter':
          ctx.beginPath();ctx.moveTo(-half,-half);ctx.arc(-half,-half,half*2,0,Q);ctx.closePath();ctx.fill();break;
        case 'triangle':
          ctx.beginPath();ctx.moveTo(-half,half);ctx.lineTo(half,-half);ctx.lineTo(half,half);ctx.closePath();ctx.fill();break;
        case 'stripes':
          // Diagonal bands, cropped exactly to the printing tile.
          ctx.rotate(-Math.PI/4);for(let j=-3;j<=3;j++)ctx.fillRect(j*size*.25-size*.08,-size,size*.125,size*2);break;
        case 'lines':
          // Narrow repeated rules provide the quiet beats between bold forms.
          for(let j=0;j<7;j++)ctx.fillRect(-half,-half+j*(half*2/7),half*2,Math.max(1,size*.017));break;
      }
      ctx.restore();
    }
    ctx.restore();
  }
  return {enter,leave,draw,begin,move,end};
}
