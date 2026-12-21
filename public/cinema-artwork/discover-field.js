// Discover's volume is simulated in three axes and projected with perspective.
export function createDiscoverField(stage,control,reduced,onImpact,entries,onReveal,onStart,onNavigate){
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
  const TAU=2*Math.PI, GOLDEN=Math.PI*(3-Math.sqrt(5)), PULL_START=64, PULL_RELEASE=84;
  let COUNT=entries.length;
  let particles=[],now=0,last=0,start=0,collectAt=0,grab=null,hasScene=false,burst=false,rigid=false,lockStarted=null;
  let yaw=.18,pitch=-.28,spin=0,tilt=0,cx=0,cy=0,R=1,left=0,right=0,top=0,floor=0,clock=0;
  let throwDot=null, wind=0, lastPick=null;
  let width=0,height=0,viewOffset=0,seed=24631;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const state=s=>{if(stage.dataset.discoverMotion!==s)stage.dataset.discoverMotion=s};
  function geometry(w,h,x){
    width=w;height=h; viewOffset=x;
    R=Math.min(w*(w<600?.373:.292),h*.22,262);
    cx=w*(w<600?.59:.64);
    cy=h*(w<600?.34:.44);
    left=12-cx;right=w-cx-12;top=70-cy;floor=Math.max(cy+R+12,h-117)-cy;
  }
  function enter(w,h,settled=false){
    seed=24631;now=last=start=performance.now();collectAt=now+155;burst=false;rigid=false;lockStarted=null;grab=null;throwDot=null;wind=0;
    if(!settled){yaw=.18;pitch=-.28}spin=tilt=0;geometry(w,h,0);
    particles=Array.from({length:COUNT},(_,i)=>{
      const sy=1-2*(i+.5)/COUNT, a=i*GOLDEN, ring=Math.sqrt(1-sy*sy);
      const shell=i%9!==0 ? .965+.06*rand() : .50+.31*rand();
      const x=(left+(right-left)*rand()),y=(top+(floor-top)*rand());
      return {id:i,tx:Math.cos(a)*ring*shell,ty:sy*shell,tz:Math.sin(a)*ring*shell,
        x,y,z:(rand()-.5)*R*2.3,vx:(rand()-.5)*120,vy:35+rand()*135,vz:(rand()-.5)*80,
        size:1.35+Math.pow(rand(),1.45)*(COUNT>65?3.8:4.5),lag:rand()*190,sx:0,sy:0,sr:0};
    });
    rigid=settled||reduced;
    stage.dataset.discoverDots=String(particles.length);
    if(rigid)step(0,now);
    state(rigid?'formed':'gathering');
  }
  function leave(){
    hasScene=false;grab=null;wind=0;throwDot=null;delete stage.dataset.discoverPull;control.hidden=true;delete stage.dataset.discoverMotion;
  }
  function shatter(){
    if(burst||reduced||COUNT===0)return;
    burst=true;rigid=false;lockStarted=null;collectAt=Infinity;state('scattered');
    for(const p of particles){
      const m=Math.max(10,Math.hypot(p.x,p.y,p.z)), power=175+rand()*340;
      p.vx+=p.x/m*power+(rand()-.5)*102;
      p.vy+=p.y/m*power-124-rand()*95;
      p.vz+=p.z/m*power*.76+(rand()-.5)*78;
    }
  }
  function aim(boxVisible,x,y){
    const r=R+13;control.hidden=!boxVisible;
    control.style.width=control.style.height=2*r+'px';
    control.style.left=x+'px';control.style.top=y+'px';
  }
  function pick(){
    if(throwDot||COUNT===0)return;
    const candidates=particles.filter(p=>entries[p.id].id!==lastPick&&p.z>R*.09);
    const pool=candidates.length?candidates:particles.filter(p=>entries[p.id].id!==lastPick);
    const chosen=(pool.length?pool:particles)[Math.floor(Math.random()*(pool.length||particles.length))];
    if(!chosen)return;
    lastPick=entries[chosen.id].id;
    onStart();
    if(reduced){onReveal(entries[chosen.id]);return}
    throwDot={at:performance.now(),id:chosen.id,x:chosen.sx,y:chosen.sy,r:chosen.sr};
    state('launching');
  }
  function begin(e){
    const onTitle=!!e.target.closest('.scene:nth-child(2) button');
    if(!hasScene||!COUNT||grab||throwDot||e.clientX<30||e.target.closest('a,.panel,.edge,.discover-result')||(!onTitle&&e.target.closest('button')))return false;
    const inside=Math.hypot(e.clientX-cx-viewOffset,e.clientY-cy)<=R+34;
    grab={id:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,initial:performance.now(),last:performance.now(),moved:false,inside,mode:null,pull:0,canPull:true};
    if(!onTitle)stage.setPointerCapture(e.pointerId);return true;
  }
  function move(e){
    if(grab?.id!==e.pointerId)return false;
    const t=performance.now(),dx=e.clientX-grab.x,dy=e.clientY-grab.y,elapsed=Math.max(12,t-grab.last)/1000;
    const totalX=e.clientX-grab.originX,totalY=e.clientY-grab.originY;
    if(!grab.moved&&Math.hypot(totalX,totalY)>9){
      grab.moved=true;
      stage.setPointerCapture(e.pointerId);
      grab.mode=grab.inside?'turn':'swipe';
    }
    // A casual touch follows the hand. A sustained downward travel commits
    // to the draw; a horizontal turn cannot accidentally wind it up.
    if(grab.mode!=='pull'&&(Math.abs(totalX)>37&&Math.abs(totalX)>Math.abs(totalY)||totalY<-24))grab.canPull=false;
    if(grab.canPull&&!burst&&totalY>=PULL_START&&totalY>Math.abs(totalX)*1.4&&grab.mode!=='pull'){
      grab.mode='pull';
      spin=tilt=0;
      onStart();
    }
    if(grab.mode==='pull'){
      grab.pull=clamp(totalY-PULL_START,0,Math.min(height*.48,320));
      stage.dataset.discoverPull=(totalY>=PULL_RELEASE)?'ready':'winding';
    }else if(grab.mode==='turn'&&!burst&&!reduced){
      const density=Math.max(86,R);
      const changeX=dx/density*1.05,changeY=dy/density*1.35;
      yaw+=changeX;pitch+=changeY;
      spin=clamp(changeX/elapsed,-4.4,4.4);tilt=clamp(changeY/elapsed,-4.4,4.4);
    }
    grab.x=e.clientX;grab.y=e.clientY;grab.last=t;return true;
  }
  function end(e,cancelled=false){
    if(grab?.id!==e.pointerId)return false;
    const g=grab;grab=null;delete stage.dataset.discoverPull;
    if(burst&&!Number.isFinite(collectAt))collectAt=Math.max(performance.now()+220,clock+700);
    if(!cancelled&&g.mode==='pull'&&g.pull>=PULL_RELEASE-PULL_START){
      spin=reduced?0:Math.max(2,wind*.68);tilt=0;pick();
    }else if(!cancelled&&g.mode==='swipe'&&Math.abs(g.x-g.originX)>45&&Math.abs(g.x-g.originX)>1.2*Math.abs(g.y-g.originY)){
      onNavigate(g.x<g.originX?1:-1);
    }else if(performance.now()-g.last>90){spin=0;tilt=0}
    wind=0;return true;
  }
  function keyboard(e){
    if(!hasScene)return;
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();e.stopPropagation();if(!reduced)pitch+=(e.key==='ArrowUp'?-.31:.31);
    }
  }
  control.addEventListener('keydown',keyboard);
  control.addEventListener('click',pick);
  function step(dt,t){
    if(grab?.inside&&!grab.moved&&!burst&&!throwDot&&t-grab.initial>=420){shatter();clock=t;}
    if(grab?.mode==='pull'&&!reduced){
      const target=.4+ Math.pow(clamp(grab.pull/Math.max(105,R*1.32),0,1),.82)*13;
      wind+=(target-wind)*-Math.expm1(-dt*15);
      yaw+=wind*dt;pitch+=wind*dt*.23;
    } else if(!grab){
      yaw+=(.24+spin)*dt;pitch+=tilt*dt;
      const damp=Math.exp(-dt*3.1);spin*=damp;tilt*=damp;
    }
    if(burst&&t>=collectAt){burst=false;state('gathering')}
    const lock=lockStarted===null?0:smooth((t-lockStarted)/210);
    if(lock>=1&&!rigid){rigid=true;state('formed')}
    const sx=Math.sin(pitch),cx=Math.cos(pitch),sy=Math.sin(yaw),cy=Math.cos(yaw);
    let error=0;
    for(const p of particles){
      const z=p.tz*cy-p.tx*sy, targetX=(p.tx*cy+p.tz*sy)*R;
      const targetY=(p.ty*cx-z*sx)*R,targetZ=(p.ty*sx+z*cx)*R;
      // Once assembled, every point shares one rigid 3D transform. Springs
      // are only for real scatter and reassembly, never for turning the globe.
      if(reduced||rigid){
        p.x=targetX;p.y=targetY;p.z=targetZ;
        p.vx=p.vy=p.vz=0;
        continue;
      }
      const pull=smooth((t-collectAt-p.lag)/320), grav=burst?840:180;
      const damp=Math.exp(-dt*(burst?.38:1.2+pull*11.8)), force=pull*104;
      p.vx=(p.vx+dt*force*(targetX-p.x))*damp;
      p.vy=(p.vy+dt*(force*(targetY-p.y)+grav*(1-pull)))*damp;
      p.vz=(p.vz+dt*force*(targetZ-p.z))*damp;
      p.x+=dt*p.vx;p.y+=dt*p.vy;p.z+=dt*p.vz;
      if(p.y>floor-p.size){
        const impact=p.vy;
        // A real floor rebound only: resting contacts and wall impacts are silent.
        if(impact>28)onImpact(p.id,p.size,clamp((impact-28)/650,0,1),clamp((cx+p.x)/width*2-1,-1,1));
        p.y=floor-p.size;p.vy=Math.abs(p.vy)>28?-Math.abs(p.vy)*.46:0;p.vx*=.88;p.vz*=.91
      }
      if(p.y<top-20){p.y=top-20;p.vy=Math.abs(p.vy)*.36}
      if(p.x<left||p.x>right){p.x=clamp(p.x,left,right);p.vx*=-.49}
      if(p.z<-1.65*R||p.z>1.65*R){p.z=clamp(p.z,-1.65*R,1.65*R);p.vz*=-.46}
      if(lock>0){
        p.x+=(targetX-p.x)*lock;
        p.y+=(targetY-p.y)*lock;
        p.z+=(targetZ-p.z)*lock;
      }
      error+=Math.hypot(targetX-p.x,targetY-p.y,targetZ-p.z);
    }
    if(!burst&&!rigid&&!reduced&&lockStarted===null&&t>collectAt+455&&error/COUNT<Math.max(11,R*.16))lockStarted=t;
  }
  function draw(ctx,w,h,alpha,x,selected){
    if(selected&&!hasScene){enter(w,h);hasScene=true}
    if(!hasScene)return;
    geometry(w,h,x);
    aim(selected&&COUNT>0,cx+x,cy);
    if(!selected)return;
    const t=performance.now(),dt=clamp((t-last)/1000,0,.040);
    last=t;
    if(reduced)step(0,t);else{
      const n=Math.max(1,Math.ceil(dt*120));
      for(let j=0;j<n;j++)step(dt/n,t);
    }
    const focal=R*3.8;
    ctx.save();ctx.translate(cx,cy);
    for(const p of particles){
      const depth=focal/(focal-p.z);
      p.sx=p.x*depth;p.sy=p.y*depth;
      p.sr=clamp(p.size*depth*(w<600?.92:1.13),.75,7);
    }
    for(const p of particles.slice().sort((a,b)=>a.z-b.z)){
      if(throwDot?.id===p.id)continue;
      const depth=clamp(.5+p.z/(2*R),0,1);
      const light=clamp(.42-.38*p.x/R-.7*p.y/R,0,1);
      const shade=Math.round(83+128*depth+35*light);
      ctx.fillStyle='rgb('+shade+','+shade+','+shade+')';
      ctx.globalAlpha=alpha*(.46+.54*depth);
      ctx.beginPath();ctx.arc(p.sx,p.sy,p.sr,0,TAU);ctx.fill();
    }
    if(throwDot){
      const q=throwDot, age=t-q.at, progress=clamp(age/880,0,1);
      const retreat=Math.sin(clamp(progress/.37,0,1)*Math.PI)*R*.12;
      const launch=clamp((progress-.18)/.82,0,1);
      const rush=Math.pow(launch,2.65);
      const destX=w*.50-cx,destY=h*.66-cy;
      const x=q.x+(destX-q.x)*rush,y=q.y+(destY-q.y)*rush-retreat;
      const core=Math.max(q.r,2)+(Math.min(w,h)*.31)*Math.pow(launch,4.2);
      const fade=1-smooth((launch-.89)/.11);
      // One particle leaves the surface. A narrow wake and a bloom make
      // the closing distance legible without flashing the whole screen.
      if(launch>.12){
        ctx.strokeStyle='#eee9da';ctx.globalAlpha=alpha*.24*fade;ctx.lineWidth=Math.max(1,core*.085);
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(q.x-x)*.34,y+(q.y-y)*.34);ctx.stroke();
      }
      const bloom=ctx.createRadialGradient(x,y,core*.10,x,y,core*1.65);
      bloom.addColorStop(0,'rgba(249,246,229,.65)');
      bloom.addColorStop(.40,'rgba(249,246,229,.20)');
      bloom.addColorStop(1,'rgba(249,246,229,0)');
      ctx.fillStyle=bloom;ctx.globalAlpha=alpha*fade*launch;
      ctx.beginPath();ctx.arc(x,y,core*1.65,0,TAU);ctx.fill();
      ctx.fillStyle='#fbf8ed';ctx.globalAlpha=Math.min(1,alpha*1.5)*fade;
      ctx.beginPath();ctx.arc(x,y,core*.63,0,TAU);ctx.fill();
      if(progress>=1){throwDot=null;state(rigid?'formed':'gathering');onReveal(entries[q.id])}
    }
    ctx.restore();
  }
  function setEntries(list){
    entries=list;COUNT=entries.length;delete stage.dataset.discoverPull;
    stage.dataset.discoverDots=String(COUNT);
    if(hasScene)enter(width,height,true);
  }
  return {begin,move,end,draw,leave,pick,setEntries};
}
