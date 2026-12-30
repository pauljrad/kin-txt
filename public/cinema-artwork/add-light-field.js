// Chapter V: a walk-through suspension installation. Every lamp occupies a
// world-space point on a hanging cable. The viewer moves within that volume.
export function createAddLightField(root, reduced) {
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const smooth=x=>{const t=clamp(x);return t*t*(3-2*t)};
  const seed=n=>((Math.imul(n+137,2654435761)>>>0)%100003)/100003;
  const mix=(a,b,t)=>a+(b-a)*t;
  const strands=[], lamps=[];
  let started=0, lastFrame=0, entered=false, selection="", working=false, completeAt=-1e9;
  const camera={x:0,z:.05,pitch:.13,yaw:0};
  const target={...camera};
  const point={x:-1000,y:-1000,last:0,energy:0};
  let gesture=null, queueStrike=null, lastHold=0, hitFrame=[], lastSound=0;
  const ripples=[];
  // Actual 3-D grid, from the cables immediately beside our shoulders to the
  // vanishing point several metres away. Bulbs are not scaled screen particles.
  for(let row=0;row<17;row++)for(let col=-12;col<=12;col++){
    const id=row*25+col+12, z=.39+row*.43+(seed(id*11)-.5)*.075;
    // The nearest strands frame the viewer instead of obscuring the centre.
    const x=col*.44+(seed(id*5)-.5)*.10+(row%2?.18:0);
    const length=1.9+seed(id*7+2)*1.05;
    const top=2.28+seed(id*19)*.20;
    const count=4+Math.floor(seed(id*9)*4);
    const strand={id,x,z,top,length,swayX:0,swayZ:0,vx:0,vz:0,lamps:[]};
    for(let j=0;j<count;j++){
      const lamp={id:id*9+j,strand,y:top-length*((j+.55+seed(id*17+j)*.35)/count),
        radius:.014+seed(id*23+j)*.023,
        phase:seed(id*29+j)*Math.PI*2,excited:-1e9,hit:-1e9};
      strand.lamps.push(lamp);lamps.push(lamp);
    }
    strands.push(strand);
  }
  // Four sparse suspended lamps really are close to the viewing position.
  // Their larger perspective scale and softly illuminated surface sell depth.
  for(const [i,x,z,y,r] of [[0,-.34,.43,.22,.039],[1,.38,.51,.56,.048],[2,-.56,.73,-.04,.042],[3,.50,.82,-.16,.040],[4,-.14,.30,.13,.043],[5,.13,.33,.22,.041]]){
    const strand={id:900+i,x,z,top:2.36,length:2.65,swayX:0,swayZ:0,vx:0,vz:0,lamps:[]};
    const lamp={id:9000+i,strand,y,radius:r,phase:seed(i*7)*6.28,excited:-1e9,hit:-1e9};
    strand.lamps.push(lamp);lamps.push(lamp);strands.push(strand);
  }
  // Cache the optical falloff. Avoid per-lamp shadowBlur / allocation and
  // keep it light enough for iPhone's canvas renderer.
  const halo=document.createElement("canvas");halo.width=halo.height=96;
  const hc=halo.getContext("2d"), hg=hc.createRadialGradient(48,48,0,48,48,48);
  hg.addColorStop(0,"rgba(255,254,250,.86)");hg.addColorStop(.18,"rgba(244,246,248,.40)");
  hg.addColorStop(.4,"rgba(228,234,242,.13)");hg.addColorStop(1,"rgba(216,225,238,0)");
  hc.fillStyle=hg;hc.fillRect(0,0,96,96);
  const globe=document.createElement("canvas");globe.width=globe.height=96;
  const bc=globe.getContext("2d"),bg=bc.createRadialGradient(36,30,1,47,48,48);
  bg.addColorStop(0,"#ffffff");bg.addColorStop(.53,"#fcfdfb");bg.addColorStop(.84,"#e1e3e3");bg.addColorStop(1,"#b0b4b8");
  bc.fillStyle=bg;bc.beginPath();bc.arc(48,48,46,0,Math.PI*2);bc.fill();

  // Discrete, short glass-contact sound effects, not a soundtrack. Each
  // lamp has its own resonance; size/depth controls pitch and intensity, and
  // position controls panning. Never play before an explicit interaction.
  let audio=null,bus=null,noise=null,voices=0;
  function unlock(){
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      if(!audio){
        audio=new Audio();bus=audio.createDynamicsCompressor();
        bus.threshold.value=-23;bus.knee.value=18;bus.ratio.value=3;bus.attack.value=.003;bus.release.value=.14;
        bus.connect(audio.destination);
        noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*.055),audio.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.exp(-i/(data.length*.13));
      }
      if(audio.state!=="running"){
        // Safari may need both an explicit resume and a source start during the
        // trusted touch event. A one-sample silent buffer does not make a sound.
        const quiet=audio.createBufferSource();quiet.buffer=audio.createBuffer(1,1,audio.sampleRate);
        quiet.connect(audio.destination);quiet.start();quiet.onended=()=>quiet.disconnect();
        audio.resume().catch(()=>{});
      }
    }catch{}
  }
  function sound(hit,power,now){
    if(!entered||!audio||audio.state!=="running"||voices>=9||now-lastSound<70||now-hit.lamp.hit<420)return false;
    try{
      const t=audio.currentTime, lamp=hit.lamp;
      lastSound=now;lamp.hit=now;voices++;
      const out=audio.createGain();
      const level=(.035+.071*power)*clamp(1.5/hit.z,.20,1);
      out.gain.setValueAtTime(1,t);
      let pan=audio.createStereoPanner?.();
      if(pan){pan.pan.value=clamp((hit.x/Math.max(1,root.clientWidth)*2-1)*.9,-.9,.9);out.connect(pan);pan.connect(bus)}
      else out.connect(bus);
      const frequency=clamp(1320+seed(lamp.id*71)*950-hit.r*25,690,2180);
      // Two inharmonic, rapidly damped resonances and the physical strike.
      for(const [ratio,gain,duration]of [[1,level,.19],[2.37,level*.19,.075]]){
        const osc=audio.createOscillator(),env=audio.createGain();
        osc.type="sine";osc.frequency.value=frequency*ratio;
        env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(Math.max(.0002,gain),t+.006);
        env.gain.exponentialRampToValueAtTime(.0001,t+duration);
        osc.connect(env);env.connect(out);osc.start(t);osc.stop(t+duration+.005);
        osc.onended=()=>{osc.disconnect();env.disconnect()};
      }
      const strike=audio.createBufferSource(),filter=audio.createBiquadFilter(),dry=audio.createGain();
      strike.buffer=noise;filter.type="bandpass";filter.frequency.value=frequency*1.2;filter.Q.value=.75;dry.gain.value=level*.72;
      strike.connect(filter);filter.connect(dry);dry.connect(out);strike.start(t);
      strike.onended=()=>{strike.disconnect();filter.disconnect();dry.disconnect()};
      setTimeout(()=>{out.disconnect();pan?.disconnect();voices=Math.max(0,voices-1)},245);
      return true;
    }catch{voices=Math.max(0,voices-1);return false}
  }
  function validTarget(e){
    const controls=root.querySelector("#add-controls");
    return entered && !e.target.closest?.("#add-controls,.brand,.edge,.panel,.scene button") &&
      e.clientX>22&&e.clientX<root.clientWidth-22&&e.clientY>42&&
      e.clientY<Math.min(root.clientHeight*.66,(controls?.getBoundingClientRect().top??Infinity)-10);
  }
  function wave(x,y,now,power=1){
    ripples.push({x,y,at:now,power,lastRadius:0});
    if(ripples.length>5)ripples.shift();
  }
  function nearest(x,y,t,allowDistance=125){
    let best=null, score=Infinity;
    for(const hit of hitFrame){
      const d=Math.hypot(hit.x-x,hit.y-y);
      const measure=d/(1+Math.min(3,hit.r*.095));
      if(d<=allowDistance+hit.r&&measure<score){best=hit;score=measure}
    }
    if(best){best.lamp.excited=t;sound(best,1,t)}
  }
  function begin(e){
    if(!validTarget(e)||gesture||!e.isPrimary||e.button!==0)return false;
    unlock();
    const t=performance.now();
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,started:t,lastX:e.clientX,lastY:e.clientY,travel:0};
    point.x=e.clientX;point.y=e.clientY;point.energy=1;point.last=t;
    queueStrike={x:e.clientX,y:e.clientY};
    wave(e.clientX,e.clientY,t,1);
    lastHold=t;
    try{root.setPointerCapture(e.pointerId)}catch{}
    return true;
  }
  function move(e){
    if(!gesture||gesture.id!==e.pointerId)return false;
    const t=performance.now(), dx=e.clientX-gesture.lastX, dy=e.clientY-gesture.lastY;
    gesture.lastX=e.clientX;gesture.lastY=e.clientY;gesture.travel+=Math.hypot(dx,dy);
    point.x=e.clientX;point.y=e.clientY;point.energy=1;point.last=t;
    if(!reduced){
      const w=Math.max(root.clientWidth,1), h=Math.max(root.clientHeight,1);
      target.yaw=clamp(target.yaw-dx/w*.55,-.43,.43);
      target.x=clamp(target.x-dx/w*.64,-.85,.85);
      target.pitch=clamp(target.pitch+dy/h*.45,-.11,.36);
      target.z=clamp(target.z+dy/h*.52,-.43,.24);
    }
    queueStrike={x:e.clientX,y:e.clientY};
    if(t-lastHold>300){wave(e.clientX,e.clientY,t,.7);lastHold=t}
    return true;
  }
  function end(e,cancelled=false){
    if(!gesture||gesture.id!==e.pointerId)return false;
    if(!cancelled){
      unlock(); // touch-up is the activation event in some Safari versions
      const t=performance.now();queueStrike={x:e.clientX,y:e.clientY};
      if(gesture.travel>12)wave(e.clientX,e.clientY,t,.68);
    }
    gesture=null;point.last=performance.now();
    try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}
    return true;
  }
  // A genuine touchend provides a second chance to unlock audio on iOS.
  root.addEventListener("touchend",()=>{if(entered&&point.energy>.25)unlock()},{passive:true});
  function enter(){
    started=performance.now();lastFrame=0;entered=true;point.energy=0;ripples.length=0;queueStrike=null;gesture=null;
    Object.assign(camera,{x:0,z:.05,pitch:.13,yaw:0});Object.assign(target,camera);
  }
  function leave(){
    entered=false;gesture=null;point.energy=0;ripples.length=0;queueStrike=null;working=false;selection="";
  }
  function select(value){
    selection=value;completeAt=-1e9;
    if(value&&entered){
      unlock();const w=root.clientWidth,h=root.clientHeight;
      const x=value==="file"?w*.22:value==="url"?w*.5:w*.78;
      queueStrike={x,y:h*.31};wave(x,h*.31,performance.now(),.82);
    }
  }
  const status=phase=>{working=phase==="loading";if(phase==="ready"){completeAt=performance.now();if(entered)wave(root.clientWidth*.5,root.clientHeight*.33,completeAt,.95)}};
  function draw(ctx,width,height,opacity,active){
    const now=performance.now(), dt=clamp(lastFrame?(now-lastFrame)/1000:1/60,.008,.045);lastFrame=now;
    const elapsed=reduced?2400:now-started;
    const ease=1-Math.exp(-dt*8);
    for(const key of ["x","z","pitch","yaw"])camera[key]=mix(camera[key],target[key],ease);
    const entrance=smooth(elapsed/1700);
    const cz=camera.z-1.18*(1-entrance), cy=.08;
    const yaw=camera.yaw+.19*(1-entrance), pitch=camera.pitch+.10*(1-entrance);
    const sy=Math.sin(yaw),cY=Math.cos(yaw),sp=Math.sin(pitch),cP=Math.cos(pitch);
    const focal=width*.87, cx=width*.51, center=height*.385;
    const artBottom=Math.min(height*.69,height-150), fadeStart=height*.48;
    const proj=(wx,wy,wz)=>{
      const dx=wx-camera.x,dy=wy-cy,dz=wz-cz;
      const tx=dx*cY-dz*sy, tz=dx*sy+dz*cY;
      const ty=dy*cP-tz*sp, depth=dy*sp+tz*cP;
      if(depth<.18)return null;
      return {x:cx+focal*tx/depth,y:center-focal*ty/depth,z:depth,scale:focal/depth};
    };
    if(active&&entered&&gesture&&now-lastHold>460){
      lastHold=now;wave(point.x,point.y,now,.65);
      queueStrike={x:point.x,y:point.y};
    }
    const frame=[], cables=[];
    const touchStrength=reduced?0:point.energy;
    for(const strand of strands){
      const top=proj(strand.x,strand.top,strand.z);
      const mid=proj(strand.x,strand.top-strand.length*.66,strand.z);
      const bottom=proj(strand.x+strand.swayX,strand.top-strand.length,strand.z+strand.swayZ);
      const local=mid?touchStrength*Math.exp(-((mid.x-point.x)**2+(mid.y-point.y)**2)/(width*width*.055)):0;
      const push=(point.x-(mid?.x??point.x))/(width*.45);
      const goalX=gesture?clamp(-push,-1,1)*local*.22:0;
      const goalZ=gesture?local*.15:0;
      const accel=38, damping=Math.exp(-dt*5);
      strand.vx=(strand.vx+(goalX-strand.swayX)*accel*dt)*damping;
      strand.vz=(strand.vz+(goalZ-strand.swayZ)*accel*dt)*damping;
      strand.swayX+=strand.vx*dt;strand.swayZ+=strand.vz*dt;
      const delay=40+Math.max(0,6.8-strand.z)*105;
      if(top&&bottom&&Math.min(top.x,bottom.x)<width+35&&Math.max(top.x,bottom.x)>-35&&bottom.y>0)
        cables.push({top,bottom,mid,delay,depth:bottom.z});
      for(const lamp of strand.lamps){
        const hang=clamp((strand.top-lamp.y)/strand.length);
        const light=proj(strand.x+strand.swayX*hang,lamp.y,strand.z+strand.swayZ*hang);
        if(!light)continue;
        const r=clamp(lamp.radius*light.scale,.55,width*.105);
        if(light.x+r*2 < -20||light.x-r*2>width+20||light.y+r<0||light.y-r>artBottom+60)continue;
        const ignite=smooth((elapsed-delay-hang*220)/460);
        const tail=1-smooth((light.y-fadeStart)/(artBottom-fadeStart+25));
        if(ignite*tail<.025)continue;
        const idle=(Math.sin(now/2170+lamp.phase)+1)*.5;
        const group=selection?Math.exp(-Math.pow((light.x-(selection==="file"?width*.22:selection==="url"?width*.5:width*.78))/(width*.20),2))*.25:0;
        const scan=working?(.5+.5*Math.sin(now/330-light.z*3-hang*6))*.32:0;
        let contact=touchStrength*Math.exp(-((light.x-point.x)**2+(light.y-point.y)**2)/(width*width*.018));
        for(const ring of ripples){
          const age=now-ring.at;
          if(age<0||age>1100)continue;
          const front=age*width*.00068;
          const dist=Math.hypot(light.x-ring.x,light.y-ring.y);
          const pulse=Math.exp(-((dist-front)**2)/(width*width*.008))*(1-age/1100)*ring.power;
          contact=Math.max(contact,pulse);
        }
        const excitation=clamp(1-(now-lamp.excited)/700);
        const done=clamp(1-(now-completeAt)/1400)*(.5+.5*Math.sin(light.z*3+hang*7));
        const depth=clamp(1.8/light.z,.22,1);
        const strength=clamp((.30+.48*depth+.14*idle+group+scan+.55*contact+.62*excitation+.4*done)*ignite*tail*opacity);
        frame.push({...light,r,lamp,contact,strength,excitation,coverage:ignite*tail*opacity});
      }
    }
    frame.sort((a,b)=>b.z-a.z);cables.sort((a,b)=>b.depth-a.depth);
    hitFrame=frame.filter(v=>v.strength>.12&&v.y>45&&v.y<artBottom);
    if(active&&entered&&queueStrike){nearest(queueStrike.x,queueStrike.y,now,Math.max(35,width*.19));queueStrike=null}
    // A moving ripple may ring a previously unstruck light. Never ring more
    // than a few per second; close lamps are individually distinguishable.
    if(active&&entered&&gesture&&now-lastSound>110){
      let candidate=null;
      for(const hit of hitFrame){if(hit.contact>.65&&now-hit.lamp.hit>750&&(!candidate||hit.contact>candidate.contact))candidate=hit}
      if(candidate){candidate.lamp.excited=now;sound(candidate,.59,now)}
    }
    ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    for(const cable of cables){
      const a=cable.top,b=cable.bottom;
      const appear=smooth((elapsed-cable.delay)/620);
      if(!appear)continue;
      const fade=1-smooth((Math.min(b.y,artBottom)-fadeStart)/(artBottom-fadeStart+30));
      ctx.globalAlpha=opacity*appear*(.10+clamp(1/cable.depth,.16,1)*.18)*Math.max(.2,fade);
      ctx.strokeStyle="#bcbfc2";ctx.lineWidth=clamp(a.scale*.0014,.30,1.5);
      ctx.beginPath();ctx.moveTo(a.x,a.y);
      if(cable.mid)ctx.quadraticCurveTo(cable.mid.x,cable.mid.y,b.x,b.y);
      else ctx.lineTo(b.x,b.y);
      ctx.stroke();
    }
    for(const v of frame){
      const strength=v.strength;
      if(strength<.02)continue;
      const r=v.r*(1+.09*v.contact+.06*v.excitation);
      if(r>1.25){
        const haloR=r*(3.2+v.contact*1.3+v.excitation*.8);
        ctx.globalAlpha=strength*(r>6?.72:.55)+v.contact*.08;
        ctx.drawImage(halo,v.x-haloR,v.y-haloR,haloR*2,haloR*2);
      }
      ctx.globalAlpha=strength;
      if(r>3.4){
        // Near bulbs occlude the lamps behind them, rather than being
        // translucent circles. The cached halo remains additive around them.
        ctx.globalAlpha=v.coverage;ctx.fillStyle="#050505";
        ctx.beginPath();ctx.arc(v.x,v.y,r*.97,0,Math.PI*2);ctx.fill();
        ctx.globalAlpha=Math.min(v.coverage,strength*1.18);ctx.drawImage(globe,v.x-r,v.y-r,r*2,r*2);
      }
      else {ctx.fillStyle="#eeefed";ctx.beginPath();ctx.arc(v.x,v.y,r,0,Math.PI*2);ctx.fill()}
      if(v.excitation>.02){
        ctx.strokeStyle="#fffefa";ctx.globalAlpha=v.excitation*.45*opacity;ctx.lineWidth=.9;
        ctx.beginPath();ctx.arc(v.x,v.y,r*(1.2+(1-v.excitation)*1.8)+3,0,Math.PI*2);ctx.stroke();
      }
    }
    // Keep typography and the existing import options completely legible.
    const fade=ctx.createLinearGradient(0,fadeStart,0,artBottom+30);
    fade.addColorStop(0,"rgba(0,0,0,0)");fade.addColorStop(1,"rgba(0,0,0,1)");
    ctx.fillStyle=fade;ctx.globalAlpha=opacity;ctx.fillRect(0,fadeStart,width,artBottom+30-fadeStart);
    ctx.restore();
    if(!gesture&&now-point.last>40)point.energy*=Math.exp(-dt*3.2);
    for(let i=ripples.length-1;i>=0;i--)if(now-ripples[i].at>1100)ripples.splice(i,1);
  }
  return {enter,leave,select,status,draw,begin,move,end};
}
