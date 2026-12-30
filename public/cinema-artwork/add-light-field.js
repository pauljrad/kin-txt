// A perspective installation of suspended light strands, rather than a flat
// particle field. The lamps hang on vertical cables and respond as pendulums.
export function createAddLightField(root, reduced) {
  const start = { time: 0 };
  const pointer = { x: -1000, y: -1000, energy: 0, last: 0 };
  const lights = [];
  const strands = [];
  let selection = "", working = false, completeAt = -1e9, entered = false;
  const seed = n => ((Math.imul(n + 137, 2654435761) >>> 0) % 100003) / 100003;
  // Parallel rows of suspended cords, receding in depth.
  for (let z = 11; z >= 0; z--) for (let x = 0; x < 21; x++) {
    const id = z * 21 + x;
    const u = (x - 10) / 10 + (seed(id * 3) - .5) * .045;
    const depth = .38 + z * .145;
    const length = .57 + seed(id * 7 + 2) * .43;
    const count = 4 + Math.floor(seed(id * 9) * 5);
    const strand = { id, u, depth, length, sway: 0, velocity: 0, lights: [] };
    for (let j = 0; j < count; j++) {
      const a = { id: id * 11 + j, strand, y: (j + .53 + seed(id * 17 + j) * .28) / count * length,
        size: .65 + seed(id * 23 + j) * 1.15, phase: seed(id * 29 + j) * Math.PI * 2 };
      strand.lights.push(a); lights.push(a);
    }
    strands.push(strand);
  }
  // A pre-rendered broad halo avoids thousands of expensive live shadow blurs.
  const glow = document.createElement("canvas"); glow.width = glow.height = 64;
  const gc = glow.getContext("2d");
  const g = gc.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,"rgba(245,246,248,.72)");g.addColorStop(.19,"rgba(232,235,242,.27)");
  g.addColorStop(.48,"rgba(227,232,244,.10)");g.addColorStop(1,"rgba(218,228,241,0)");
  gc.fillStyle=g;gc.fillRect(0,0,64,64);
  const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
  const smooth = x => { const v=clamp(x); return v*v*(3-2*v); };
  root.addEventListener("pointerdown", e => {
    if (!entered || e.target.closest("#add-controls,.brand,.edge,.panel")) return;
    pointer.x=e.clientX;pointer.y=e.clientY;pointer.energy=1;pointer.last=performance.now();
  });
  root.addEventListener("pointermove", e => {
    if (!entered || e.target.closest("#add-controls,.edge,.panel")) return;
    pointer.x=e.clientX;pointer.y=e.clientY;pointer.energy=Math.max(pointer.energy,.85);
    pointer.last=performance.now();
  });
  const enter = () => { start.time=performance.now(); entered=true; pointer.energy=0; };
  const leave = () => {entered=false;pointer.energy=0;working=false};
  const select = value => {selection=value; completeAt=-1e9; pointer.energy=0;};
  const status = phase => {working=phase==="loading"; if(phase==="ready")completeAt=performance.now();};
  function draw(ctx,width,height,opacity,active) {
    const now=performance.now(), elapsed=reduced ? 2400 : now-start.time;
    const mobile=width<700, artH=Math.min(height*.64,570), artTop=Math.max(55,height*.087);
    // The back wall vanishes above the horizon; nearer cables emerge from
    // outside the image, creating a genuine feeling of a ceiling overhead.
    const cx=width*(mobile?.58:.65), horizon=artTop+artH*.13;
    const parallax=reduced?0:clamp((pointer.x-width*.5)/width,-.5,.5)*width*.035*pointer.energy;
    const energy=reduced?0:pointer.energy;
    const selectionX=selection==="file"?width*.25:selection==="url"?width*.53:width*.79;
    const fade = ctx.createLinearGradient(0,artTop,0,artTop+artH+50);
    fade.addColorStop(0,"rgba(0,0,0,0)");fade.addColorStop(.72,"rgba(0,0,0,0)");fade.addColorStop(1,"rgba(0,0,0,1)");
    ctx.save();ctx.globalAlpha=opacity;ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    for(const strand of strands) {
      const perspective=1/(strand.depth+.56);
      const x=cx+strand.u*width*.76*perspective+parallax*(1.1-strand.depth*.3);
      const top=horizon-artH*.49*perspective;
      const reach=artH*1.25*perspective;
      // Far strands ignite first, with a travelling wave through the canopy.
      const delay=(11-(strand.id/21|0))*39+Math.abs(strand.u)*125;
      const rise=smooth((elapsed-delay)/1100);
      const swing=energy*clamp(1-Math.abs(x-pointer.x)/(width*.25))*Math.sin((now-pointer.last)/190+strand.depth*2);
      const goal=reduced?0:swing*18;
      strand.velocity=(strand.velocity+(goal-strand.sway)*.035)*.84;
      strand.sway+=strand.velocity;
      const cableX=x+strand.sway*.2;
      if (rise>.02) {
        ctx.globalAlpha=opacity;ctx.beginPath();ctx.moveTo(x,Math.max(0,top));ctx.lineTo(cableX+strand.sway*strand.length,top+reach*strand.length*rise);
        ctx.strokeStyle="rgba(185,190,195,"+(.09+perspective*.095)*rise+")";ctx.lineWidth=Math.max(.35,.62*perspective);ctx.stroke();
      }
      for(const lamp of strand.lights) {
        const px=cableX+strand.sway*lamp.y, py=top+reach*lamp.y*rise;
        if(px<-15||px>width+15||py<artTop-30||py>artTop+artH+18) continue;
        const ignition=smooth((elapsed-delay-lamp.y*470)/400);
        const tail=1-smooth((py-(artTop+artH*.65))/(artH*.34));
        const depth=clamp(perspective*.82,.25,1);
        const wave=(Math.sin(now/1650+lamp.phase+strand.depth)+1)*.5;
        const nearTouch=energy*Math.exp(-((px-pointer.x)**2+(py-pointer.y)**2)/(width*width*.065));
        const group=selection?Math.exp(-Math.pow((px-selectionX)/(width*.22),2)):0;
        const sweep=working?(.5+.5*Math.sin(now/310-strand.depth*6-lamp.y*7))*.55:0;
        const celebration=clamp(1-(now-completeAt)/1350)*(.5+.5*Math.sin(lamp.y*7+strand.depth*3));
        const strength=clamp((.27+.58*depth+.10*wave+nearTouch*.65+group*.42+sweep+celebration*.65)*ignition*tail*opacity);
        const front=strand.depth<.69&&seed(lamp.id*37)>.83;
        const r=Math.max(.55,lamp.size*(front?4.05:1.95)*perspective);
        if(strength<.018)continue;
        if(r>1.1) {
          const halo=r*(4.1+nearTouch*2);
          ctx.globalAlpha=strength*.55;ctx.drawImage(glow,px-halo,py-halo,halo*2,halo*2);
        }
        ctx.globalAlpha=strength;ctx.fillStyle=group>.65||nearTouch>.3?"#fffefa":"#e7e9ec";
        ctx.beginPath();ctx.arc(px,py,r*(.94+nearTouch*.24),0,Math.PI*2);ctx.fill();
      }
    }
    ctx.globalAlpha=opacity;ctx.fillStyle=fade;ctx.fillRect(0,artTop,width,artH+50);
    ctx.restore();
    if(now-pointer.last>40)pointer.energy*=.965;
  }
  return {enter, leave, select, status, draw};
}
