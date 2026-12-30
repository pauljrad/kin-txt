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
  const cameraVelocity={x:0,z:0,pitch:0,yaw:0}, momentum={...cameraVelocity};
  const limits={x:[-.85,.85],z:[-.43,.24],pitch:[-.11,.36],yaw:[-.43,.43]};
  // Exact critically-damped spring, independent of frame rate. A release
  // eases into a short deceleration rather than an abrupt stop.
  function follow(value,velocity,goal,frequency,dt){
    const distance=value-goal, b=velocity+frequency*distance, decay=Math.exp(-frequency*dt);
    return [goal+(distance+b*dt)*decay,(velocity-frequency*b*dt)*decay];
  }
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
  // High-resolution, pre-rendered optical textures: a tight luminous core,
  // a soft bloom falloff, and a white glass envelope with an edge reflection.
  // Cached sprites avoid costly live canvas filters on a phone.
  const halo=document.createElement("canvas");halo.width=halo.height=192;
  const hc=halo.getContext("2d"), hg=hc.createRadialGradient(96,96,0,96,96,96);
  hg.addColorStop(0,"rgba(255,255,252,.96)");hg.addColorStop(.14,"rgba(249,250,248,.45)");
  hg.addColorStop(.31,"rgba(236,238,240,.15)");hg.addColorStop(.57,"rgba(227,231,236,.038)");
  hg.addColorStop(1,"rgba(216,225,238,0)");
  hc.fillStyle=hg;hc.fillRect(0,0,192,192);
  const globe=document.createElement("canvas");globe.width=globe.height=192;
  const bc=globe.getContext("2d"),bg=bc.createRadialGradient(77,63,2,96,96,93);
  bg.addColorStop(0,"#ffffff");bg.addColorStop(.57,"#fffefa");bg.addColorStop(.80,"#f2f3f2");
  bg.addColorStop(.94,"#d5d8d9");bg.addColorStop(1,"#b5b7b9");
  bc.fillStyle=bg;bc.beginPath();bc.arc(96,96,92,0,Math.PI*2);bc.fill();
  const edge=bc.createRadialGradient(96,96,79,96,96,92);
  edge.addColorStop(0,"rgba(255,255,255,0)");edge.addColorStop(.66,"rgba(255,255,255,.04)");edge.addColorStop(1,"rgba(255,255,255,.3)");
  bc.fillStyle=edge;bc.beginPath();bc.arc(96,96,92,0,Math.PI*2);bc.fill();
  const reflection=bc.createRadialGradient(65,51,0,65,51,43);
  reflection.addColorStop(0,"rgba(255,255,255,.70)");reflection.addColorStop(1,"rgba(255,255,255,0)");
  bc.fillStyle=reflection;bc.beginPath();bc.arc(65,51,43,0,Math.PI*2);bc.fill();
  const bokeh=document.createElement("canvas");bokeh.width=bokeh.height=192;
  const dc=bokeh.getContext("2d"),dg=dc.createRadialGradient(96,96,0,96,96,96);
  dg.addColorStop(0,"rgba(255,255,253,.96)");dg.addColorStop(.67,"rgba(248,249,247,.93)");
  dg.addColorStop(.86,"rgba(237,239,239,.71)");dg.addColorStop(1,"rgba(231,232,232,0)");
  dc.fillStyle=dg;dc.fillRect(0,0,192,192);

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
  function sound(hit,power,now,volume=1){
    if(!entered||!audio||audio.state!=="running"||voices>=9||now-lastSound<70||now-hit.lamp.hit<420)return false;
    try{
      const t=audio.currentTime, lamp=hit.lamp;
      lastSound=now;lamp.hit=now;voices++;
      const out=audio.createGain();
      const level=(.035+.071*power)*clamp(1.5/hit.z,.20,1)*volume;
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
  function nearest(x,y,t,allowDistance=125,volume=1){
    let best=null, score=Infinity;
    for(const hit of hitFrame){
      const d=Math.hypot(hit.x-x,hit.y-y);
      const measure=d/(1+Math.min(3,hit.r*.095));
      if(d<=allowDistance+hit.r&&measure<score){best=hit;score=measure}
    }
    if(best){best.lamp.excited=t;return sound(best,1,t,volume)}
    return false
  }
  function begin(e){
    if(!validTarget(e)||gesture||!e.isPrimary||e.button!==0)return false;
    unlock();
    const t=performance.now();
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,started:t,lastX:e.clientX,lastY:e.clientY,lastMove:t,travel:0,lastDragAt:t,lastDragTravel:0,directPlayed:false};
    for(const key of Object.keys(momentum))momentum[key]=0;
    point.x=e.clientX;point.y=e.clientY;point.energy=1;point.last=t;
    queueStrike={x:e.clientX,y:e.clientY,kind:"tap",gesture};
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
      const delta={yaw:-dx/w*.49,x:-dx/w*.59,pitch:dy/h*.40,z:dy/h*.47};
      const eventDt=clamp((t-gesture.lastMove)/1000,.012,.09);
      for(const key of Object.keys(delta)){
        target[key]=clamp(target[key]+delta[key],...limits[key]);
        const speed=clamp(delta[key]/eventDt,-1.1,1.1);
        momentum[key]=mix(momentum[key],speed,.37);
      }
      gesture.lastMove=t;
    }
    // Sweeping the forest is an optical interaction, not a row of piano keys.
    // At most one very soft contact every 650 ms, and only after genuine travel.
    // A stationary hold has no repeated sound and releasing a drag is silent.
    if(gesture.travel>=22&&t-gesture.lastDragAt>=650&&gesture.travel-gesture.lastDragTravel>=36){
      gesture.lastDragAt=t;gesture.lastDragTravel=gesture.travel;
      queueStrike={x:e.clientX,y:e.clientY,kind:"drag",gesture};
    }
    if(t-lastHold>300){wave(e.clientX,e.clientY,t,.7);lastHold=t}
    return true;
  }
  function end(e,cancelled=false){
    if(!gesture||gesture.id!==e.pointerId)return false;
    if(!cancelled){
      unlock(); // touch-up is the activation event in some Safari versions
      const t=performance.now();
      if(gesture.travel<=12&&!gesture.directPlayed)queueStrike={x:e.clientX,y:e.clientY,kind:"tap",gesture};
      else {
        if(queueStrike?.gesture===gesture)queueStrike=null;
        if(gesture.travel>12)wave(e.clientX,e.clientY,t,.68);
      }
    }else if(queueStrike?.gesture===gesture){
      queueStrike=null;
    }
    const recentlyMoved=performance.now()-gesture.lastMove<115;
    for(const key of Object.keys(momentum))momentum[key]=(!cancelled&&recentlyMoved&&gesture.travel>20&&!reduced)?momentum[key]*.42:0;
    gesture=null;point.last=performance.now();
    try{if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId)}catch{}
    return true;
  }
  // A genuine touchend provides a second chance to unlock audio on iOS.
  root.addEventListener("touchend",()=>{if(entered&&point.energy>.25)unlock()},{passive:true});
  function enter(){
    started=performance.now();lastFrame=0;entered=true;point.energy=0;ripples.length=0;queueStrike=null;gesture=null;
    Object.assign(camera,{x:0,z:.05,pitch:.13,yaw:0});Object.assign(target,camera);
    for(const key of Object.keys(cameraVelocity)){cameraVelocity[key]=0;momentum[key]=0;}
    for(const strand of strands){strand.swayX=0;strand.swayZ=0;strand.vx=0;strand.vz=0;}
  }
  function leave(){
    entered=false;gesture=null;point.energy=0;ripples.length=0;queueStrike=null;working=false;selection="";
  }
  function select(value){
    selection=value;completeAt=-1e9;
    if(value&&entered){
      unlock();const w=root.clientWidth,h=root.clientHeight;
      const x=value==="file"?w*.22:value==="url"?w*.5:w*.78;
      queueStrike={x,y:h*.31,kind:"select"};wave(x,h*.31,performance.now(),.82);
    }
  }
  const status=phase=>{working=phase==="loading";if(phase==="ready"){completeAt=performance.now();if(entered)wave(root.clientWidth*.5,root.clientHeight*.33,completeAt,.95)}};
  function draw(ctx,width,height,opacity,active){
    const now=performance.now(), dt=clamp(lastFrame?(now-lastFrame)/1000:1/60,.008,.075);lastFrame=now;
    const elapsed=reduced?2400:now-started;
    for(const key of ["x","z","pitch","yaw"]){
      if(!gesture&&!reduced){target[key]=clamp(target[key]+momentum[key]*dt,...limits[key]);momentum[key]*=Math.exp(-dt*7.5);}
      [camera[key],cameraVelocity[key]]=follow(camera[key],cameraVelocity[key],target[key],11.5,dt);
    }
    // The viewpoint remains completely still throughout entry. The lamps
    // physically lower from their fixed ceiling anchors on extending cords.
    const cz=camera.z, cy=.08;
    const yaw=camera.yaw, pitch=camera.pitch;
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
    }
    const frame=[], cables=[];
    const touchStrength=reduced?0:point.energy;
    for(const strand of strands){
      // Slightly stagger the hanging cables; all descend on the vertical
      // axis. No camera push, rotation or separate travelling ignition.
      const delay=seed(strand.id*101+3)*270;
      const deploy=smooth((elapsed-delay)/1740);
      const top=proj(strand.x,strand.top,strand.z);
      const nominal=proj(strand.x+strand.swayX*.66*deploy,strand.top-strand.length*.66*deploy,strand.z+strand.swayZ*.66*deploy);
      const local=nominal?touchStrength*Math.exp(-((nominal.x-point.x)**2+(nominal.y-point.y)**2)/(width*width*.049)):0;
      const push=(point.x-(nominal?.x??point.x))/(width*.38);
      // Pendulum response follows the cord's length (g/L), with a restrained
      // impulse from a nearby gesture. Longer drops swing more leisurely.
      const gravity=9.81/Math.max(.5,strand.length), damping=Math.exp(-dt*1.85);
      const forceX=gesture?clamp(-push,-1,1)*local*2.15:0, forceZ=gesture?local*.98:0;
      strand.vx=(strand.vx+(-gravity*strand.swayX+forceX)*dt)*damping;
      strand.vz=(strand.vz+(-gravity*strand.swayZ+forceZ)*dt)*damping;
      strand.swayX=clamp(strand.swayX+strand.vx*dt,-.32,.32);
      strand.swayZ=clamp(strand.swayZ+strand.vz*dt,-.22,.24);
      // The lamp canopy stays still while it descends. At rest there is a
      // tiny amount of coherent air motion, never random per-frame jitter.
      const breath=reduced?0:smooth((elapsed-2050)/900)*.013;
      const wind=(Math.sin(now*.0011+strand.z*.43+strand.x*.64))*breath;
      const sx=(strand.swayX+wind)*deploy, sz=(strand.swayZ+wind*.42)*deploy;
      const cordLength=strand.length*deploy;
      const drop=Math.sqrt(Math.max(0,cordLength*cordLength-sx*sx-sz*sz));
      const mid=proj(strand.x+sx*.66,strand.top-drop*.66,strand.z+sz*.66);
      const bottom=proj(strand.x+sx,strand.top-drop,strand.z+sz);
      if(top&&bottom&&Math.min(top.x,bottom.x)<width+35&&Math.max(top.x,bottom.x)>-35&&bottom.y>0)
        cables.push({top,bottom,mid,delay,depth:bottom.z});
      // A deployed cord is a straight segment in world space. If all of
      // its projected points are beyond the overscan margin, its bulbs are
      // also outside the view. Save the projection and sorting work.
      const margin=width*.22+36;
      if(top&&mid&&bottom&&(Math.min(top.x,mid.x,bottom.x)>width+margin||
         Math.max(top.x,mid.x,bottom.x)<-margin||Math.min(top.y,mid.y,bottom.y)>artBottom+margin))continue;
      for(const lamp of strand.lamps){
        const hang=clamp((strand.top-lamp.y)/strand.length);
        const light=proj(strand.x+sx*hang,strand.top-drop*hang,strand.z+sz*hang);
        if(!light)continue;
        const r=clamp(lamp.radius*light.scale,.55,width*.105);
        if(light.x+r*2 < -20||light.x-r*2>width+20||light.y+r<0||light.y-r>artBottom+60)continue;
        const ignite=smooth((elapsed-delay)/100);
        const tail=1-smooth((light.y-fadeStart)/(artBottom-fadeStart+25));
        if(ignite*tail<.025)continue;
        const idle=(Math.sin(now/2950+lamp.phase)*.5+.5);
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
        const strength=clamp((.34+.49*depth+.075*idle+group+scan+.52*contact+.62*excitation+.4*done)*ignite*tail*opacity);
        frame.push({...light,r,lamp,contact,strength,excitation,coverage:ignite*tail*opacity});
      }
    }
    frame.sort((a,b)=>b.z-a.z);cables.sort((a,b)=>b.depth-a.depth);
    hitFrame=frame.filter(v=>v.strength>.12&&v.y>45&&v.y<artBottom);
    if(active&&entered&&queueStrike){
      const strike=queueStrike;queueStrike=null;
      const drag=strike.kind==="drag", select=strike.kind==="select";
      // Direct taps retain their original resonant glass tone. A drag has
      // 18% of its amplitude and can only hit a bulb very close to the finger.
      const played=nearest(strike.x,strike.y,now,drag?11:Math.max(35,width*.19),drag?.18:select?.52:1);
      if(played&&strike.kind==="tap"&&strike.gesture)strike.gesture.directPlayed=true;
    }
    ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    // Minute reflected light behind the far curtains provides an optical
    // sense of volume without introducing a visible scenery/background layer.
    const roomGlow=ctx.createRadialGradient(width*.52,height*.27,0,width*.52,height*.27,width*.91);
    roomGlow.addColorStop(0,"rgba(82,87,92,.075)");roomGlow.addColorStop(.56,"rgba(40,45,51,.032)");roomGlow.addColorStop(1,"rgba(0,0,0,0)");
    ctx.fillStyle=roomGlow;ctx.globalAlpha=opacity*smooth(elapsed/900);ctx.fillRect(0,0,width,artBottom);
    for(const cable of cables){
      const a=cable.top,b=cable.bottom;
      const appear=smooth((elapsed-cable.delay)/620);
      if(!appear)continue;
      const fade=1-smooth((Math.min(b.y,artBottom)-fadeStart)/(artBottom-fadeStart+30));
      ctx.globalAlpha=opacity*appear*(.12+clamp(1/cable.depth,.16,1)*.22)*Math.max(.2,fade);
      ctx.strokeStyle="#abb1b6";ctx.lineWidth=clamp(a.scale*.0015,.30,1.45);
      ctx.beginPath();ctx.moveTo(a.x,a.y);
      if(cable.mid)ctx.quadraticCurveTo(cable.mid.x,cable.mid.y,b.x,b.y);
      else ctx.lineTo(b.x,b.y);
      ctx.stroke();
    }
    // One batched optical bloom layer, then opaque glass from far to near.
    // This avoids changing canvas compositing state for every single light.
    ctx.globalCompositeOperation="screen";
    for(const v of frame){
      const strength=v.strength, r=v.r*(1+.09*v.contact+.06*v.excitation);
      if(strength<.02||r<=1.05)continue;
      const haloR=r*(2.7+v.contact*1.5+v.excitation*.7)+1.2;
      ctx.globalAlpha=clamp(strength*(r>6?.72:.42)+v.contact*.09);
      ctx.drawImage(halo,v.x-haloR,v.y-haloR,haloR*2,haloR*2);
    }
    ctx.globalCompositeOperation="source-over";
    for(const v of frame){
      const strength=v.strength;
      if(strength<.02)continue;
      const r=v.r*(1+.09*v.contact+.06*v.excitation);
      ctx.globalAlpha=strength;
      if(r>3.4){
        const close=v.z<.56;
        // A tiny, restrained hanging collar connects the physical cable to
        // the glass, while close foreground bulbs soften like a real lens.
        if(r>6.5&&!close){
          ctx.globalAlpha=v.coverage*.68;ctx.fillStyle="#70767a";
          ctx.fillRect(v.x-r*.115,v.y-r*1.10,r*.23,r*.24);
          ctx.fillStyle="#cdd0cf";ctx.fillRect(v.x-r*.09,v.y-r*1.10,r*.045,r*.20);
        }
        ctx.globalAlpha=v.coverage*(close?.87:1);ctx.fillStyle="#08090a";
        ctx.beginPath();ctx.arc(v.x,v.y,r*(close?.84:.964),0,Math.PI*2);ctx.fill();
        ctx.globalAlpha=Math.min(v.coverage,strength*1.24);
        ctx.drawImage(close?bokeh:globe,v.x-r,v.y-r,r*2,r*2);
        // Luminous, not plastic: a small secondary spill across the white
        // surface when the bulb is brushed or struck.
        if(v.contact>.12){
          const gl=r*1.65;ctx.globalCompositeOperation="screen";ctx.globalAlpha=v.contact*.18*v.coverage;
          ctx.drawImage(halo,v.x-gl,v.y-gl,gl*2,gl*2);ctx.globalCompositeOperation="source-over";
        }
      }
      else {ctx.fillStyle="#f5f5f1";ctx.beginPath();ctx.arc(v.x,v.y,r,0,Math.PI*2);ctx.fill()}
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
