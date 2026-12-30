import {createCreatorPress} from "./creator-press.js";
import {createAddLightField} from "./add-light-field.js";
import {createAddTab} from "./add-tab.js";
import {createLibraryShelf} from "./library-shelf.js";
import {createWorldTab} from "./world-tab.js";
import {catalogue} from "./discover-catalog.js";
import {createDiscoverField} from "./discover-field.js";
import {loadRainPalette} from "./rain-palette.js";
const o=t=>document.getElementById(t),A=o("stage"),H=o("film"),a=H.getContext("2d"),k=matchMedia("(prefers-reduced-motion: reduce)").matches,ut=["Read.","Discover.","World.","Library.","Add."],ft=["Continue the thought.","Literature without borders.","Voices from elsewhere.","The KiN-TXT ebook archive.","Bring your own words."],pt=["I","II","III","IV","V"];let p=0,R=0,K=0,E=0,w=0,T=0,j=0,Q=0,I=!1,L=!1,It=Math.floor(Date.now()/864e5);function makeScene(t,n){let e=document.createElement("div");return e.className="scene",e.innerHTML="<small>CHAPTER "+pt[n]+'</small><button aria-label="'+t.replace("<br>","")+'">'+t+"</button><p>"+ft[n]+"</p>",e.querySelector("button").onclick=()=>{Math.abs(E)<12&&(n===1?discoverField.pick():n===0?openReadingList():n===2?showWorldStories():n===3?showLibraryIndex():n===4?addTab.focus():n===5?openCreator("new"):Tt(n))},o("scenes").append(e),e}
const mt=ut.map(makeScene),b=o("wheel-centre"),v=mt[0].querySelector("p"),Ct=ft[0];let Y=0,i=null,m=null,_=null,s=[],u=0,y="loading",Z=null,W=0,f=null,q=!1,x=!1,C="none";let creatorApproved=false;const finalTab=()=>creatorApproved?5:4;const nt=Math.PI/6;let O=0,X=0,S=0,rt=0,N=0,$=0,B=0,tt=0;const outerGroove=32+64*3.8;
let savedAccount=false, accountConnected=false, showReadingPanel=false, showWorldPanel=false, showLibraryPanel=false, worldCountry="";
const protocol="kin-cinema-read-v1";
const requestAccount=(type, id)=>{if(window.parent!==window)window.parent.postMessage({protocol,type,id},location.origin)};
const filters={ebook:true,article:true};
const addField=createAddLightField(A,k);
let creatorPress=null;
function openCreator(action){if(creatorApproved)requestAccount("creator-open",action);}
function updateCreatorAccess(approved,open){
  if(approved===creatorApproved){if(approved&&open)U(5);return;}
  if(approved){
    creatorApproved=true;ut.push("Create.");ft.push("KiN-Creators · Write. Direct. Create.");pt.push("VI");
    creatorPress=createCreatorPress(A,k);mt.push(makeScene(ut[5],5));
    o("creator-new").onclick=()=>openCreator("new");o("creator-submissions").onclick=()=>openCreator("submissions");
    if(open)U(5);else U(p);
  }else{
    if(p===5)U(4);K=Math.min(K,4);R=Math.min(R,4);
    creatorApproved=false;creatorPress?.leave();creatorPress=null;mt.pop()?.remove();ut.pop();ft.pop();pt.pop();
    o("creator-controls").hidden=true;if(I)ct();U(Math.min(p,4));
  }
}

const addTab=createAddTab({root:A,field:addField,protocol,reduced:k,send:payload=>{if(window.parent!==window)window.parent.postMessage(payload,location.origin)}});
const worldTab=createWorldTab(o("world-globe"),{
  request:requestAccount,select:showWorldStories,changed:()=>{z();if(showWorldPanel)renderWorldStories()}
});
const libraryShelf=createLibraryShelf({root:o("library-shelf"),reduced:k,
 onOpen:id=>requestAccount("ebook-open",id),onIndex:showLibraryIndex});
const discoverField=createDiscoverField(A,o("discover-sphere"),k,discoverImpact,catalogue,revealRecommendation,clearRecommendation,delta=>U(p+delta));
function wheelScale(t,n){return Math.min(Math.min(t,n)/390,Math.max(0,(t*.69-20-16)/outerGroove))}
function at(t=innerWidth,n=innerHeight){const e=wheelScale(t,n);return{x:t*.69+w*20-R*t*.55,y:n*.48+T*20,r:outerGroove*e,centre:Math.max(22,20*e)}}function it(t,n){const e=at(t,n),c=p===0&&!I&&Math.abs(R)<.06&&m===null;b.style.left=e.x+"px",b.style.top=e.y+"px",b.style.width=b.style.height=2*e.centre+"px",b.hidden=!c,b.disabled=s.length===0||y!=="ready",b.setAttribute("aria-label",s[u]?"Open "+(s[u].title||"selected TXT"):"Select current TXT")}function M(t){const n=t.is_completed||Number(t.progress)>=100,e=Number(t.current_word_index)>0||Number(t.progress)>0||Number(t.total_reading_time)>0;return n?"history":e?"reading":"saved"}const G={reading:0,history:1,saved:2};let reelRows=[],reelGate=null,reelPhase=0,reelKick=0,reelKickAt=0,lastReelPhase=null;
function renderTitleReel(){
  const reel=document.createElement("span");
  reel.className="txt-reel";
  reelGate=reel;
  reelRows=[];
  lastReelPhase=null;
  for(let step=-2;step<=2;step++){
    if(!s.length||(step!==0&&s.length===1)||(s.length===2&&step<0)||(s.length<=3&&Math.abs(step)===2))continue;
    const item=s[(u+step+s.length)%s.length],row=document.createElement("span");
    row.className="txt-reel-row"+(step===0?" selected-txt-title":"");
    row.dataset.state=M(item);
    const copy=document.createElement("span");
    copy.className="reel-copy";
    copy.textContent=item.title||"Untitled TXT";
    row.append(copy);
    if(step!==0)row.setAttribute("aria-hidden","true");
    reel.append(row);
    reelRows.push({row,step});
  }
  v.replaceChildren(reel);
}
function titleReelFrame(){
  if(!reelRows.length)return;
  if(k){reelPhase=0}
  else if(i&&!i.centre&&i.moved){
    reelPhase=notchAngle(i.carry)/nt;
  }else{
    const remain=Math.max(0,1-(Date.now()-reelKickAt)/200);
    const goal=reelKick*remain*remain;
    reelPhase+=(goal-reelPhase)*.34;
    if(!remain&&Math.abs(reelPhase)<.002)reelPhase=0;
  }
  if(lastReelPhase===reelPhase)return;
  lastReelPhase=reelPhase;
  const offset=Math.abs(reelPhase-Math.round(reelPhase));
  reelGate.style.setProperty("--gate-lock",String(1-.74*Math.min(1,offset*2)));
  reelGate.style.setProperty("--gate-ink",M(s[u])==="history"?"#858580":"#c6c4b9");
  for(const {row,step} of reelRows){
    const position=step-reelPhase,distance=Math.abs(position);
    // A horizontal drum: its faces compress vertically, never skew or swing sideways.
    const angle=Math.min(Math.PI/2,distance*Math.PI/3);
    const y=Math.sign(position)*(distance<=1.5?29*Math.sin(angle):29+(distance-1.5)*10);
    const scale=k?1:Math.max(.34,Math.cos(angle));
    row.style.transform=position===0?"none":"translateY("+y.toFixed(2)+"px) scaleY("+scale.toFixed(3)+")";
    row.style.opacity=String(distance<=1?1-distance*.67:Math.max(0,.33-(distance-1)*.72));
  }
}
function P(){const t=s[u];if(t&&x){renderTitleReel();titleReelFrame()}else{reelRows=[];v.textContent=Ct;}if(v.title=t&&x?t.title||"Untitled TXT":"",v.dataset.selection=String(!!(t&&x)),x&&t){const n=M(t),e=Math.min(100,Math.max(0,Math.round(n==="history"?100:Number(t.progress)||0)));v.dataset.category=n,v.dataset.detail=e+"% · "+String(u+1).padStart(2,"0")+" / "+String(s.length).padStart(2,"0")}else delete v.dataset.detail,delete v.dataset.category;x&&!t&&(v.textContent=y==="signedout"?"Sign in to see your texts.":y==="loading"?"Loading your texts…":y==="empty"?"No TXTs in your library yet.":"Couldn’t load your texts."),it(innerWidth,innerHeight)}function ot(t){if(s.length<2)return!1;const n=M(s[u]),e=M(s[(u+t+s.length)%s.length]);return n!==e}function gt(){return nt}
const catchAt=.95, releaseAt=1.14;
function notchAngle(carry){
  const direction=Math.sign(carry), travel=Math.abs(carry)/nt;
  const turn=travel<=catchAt?travel:catchAt+.05*Math.min(1,(travel-catchAt)/(releaseAt-catchAt));
  return direction*nt*turn;
}
let discoverBounceBuffers=null,discoverBounceBus=null;
function discoverImpact(id,size,strength,pan){
  if(p!==1||I||!f||f.state!=="running")return;
  try{
    if(!discoverBounceBus){
      discoverBounceBuffers=loadRainPalette(f);
      discoverBounceBus=f.createDynamicsCompressor();
      discoverBounceBus.threshold.value=-18;discoverBounceBus.knee.value=20;
      discoverBounceBus.ratio.value=4;discoverBounceBus.attack.value=.004;discoverBounceBus.release.value=.09;
      discoverBounceBus.connect(f.destination);
    }
    const source=f.createBufferSource(),level=f.createGain();
    const material=id%discoverBounceBuffers.length, character=((Math.imul(id+1,2654435761)>>>0)/4294967296)-.5;
    source.buffer=discoverBounceBuffers[material];
    source.playbackRate.value=(1.07-.025*size)*(1+character*.19);
    level.gain.value=.004+.112*Math.pow(strength,.8);
    source.connect(level);
    const ear=f.createStereoPanner?.();
    if(ear){ear.pan.value=pan*.76;level.connect(ear);ear.connect(discoverBounceBus)}
    else level.connect(discoverBounceBus);
    source.onended=()=>{source.disconnect();level.disconnect();ear?.disconnect()};
    source.start();
  }catch{}
}
function flushWheelSound(){
  if(f?.state==="running"&&q){const boundary=q==="boundary";q=false;yt(0,boundary)}
}
function st(){
  try{
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
    if(!f){f=new Audio();f.addEventListener("statechange",flushWheelSound)}
    if(f.state==="running"){flushWheelSound();return}
    const resume=f.resume();
    const quiet=f.createBufferSource();
    quiet.buffer=f.createBuffer(1,1,f.sampleRate);quiet.connect(f.destination);quiet.start(0);
    Promise.resolve(resume).then(flushWheelSound,()=>{});
  }catch{}
}
A.addEventListener("pointerup",t=>{if(p===0&&i?.id===t.pointerId&&t.pointerType!=="mouse")st()},{capture:true});
A.addEventListener("touchend",()=>{if((p===0||p===1&&!k)&&f?.state!=="running")st()},{capture:true,passive:true});
function yt(t=0,n=!1){if(!f||f.state!=="running"){q=n||q==="boundary"?"boundary":"normal";return}try{const e=f.currentTime+t,c=(d,h,r,l)=>{const g=f.createBuffer(1,Math.ceil(f.sampleRate*d),f.sampleRate),D=g.getChannelData(0);for(let F=0;F<D.length;F++)D[F]=(Math.random()*2-1)*Math.exp(-F/(D.length*.15));const J=f.createBufferSource(),V=f.createBiquadFilter(),dt=f.createGain();J.buffer=g,V.type="bandpass",V.frequency.value=h,V.Q.value=.5,dt.gain.value=r,J.connect(V).connect(dt).connect(f.destination),J.start(l)};n?(c(.047,700,.37,e),c(.026,1850,.23,e+.034)):c(.032,1350,.25,e)}catch{}}function bt(t,n=0){const e=ot(t);if(x=!0,s.length&&(u=(u+t+s.length)%s.length),P(),yt(n,e),e){X=0;try{typeof navigator<"u"&&navigator.vibrate&&navigator.vibrate(24)}catch{}}return e}function Mt(t){if(k)return;const n=Date.now(),e=B?Math.max(8,Math.min(55,n-B)):16;$=Math.min(1,Math.abs(t)*1e3/(e*3.5)),B=n}function At(t){const n=tt?Math.max(1,Math.min(45,t-tt)):16;if(tt=t,k){N=Y,S=O=0;return}const e=(h,r,l)=>h+(r-h)*-Math.expm1(-n/l),c=i&&!i.centre&&i.moved;N=e(N,Y,c?28:56),Math.abs(N-Y)<5e-4&&(N=Y),O=e(O,X,85),Math.abs(O-X)<5e-4&&(O=X);const d=t-B<65?$:0;S=e(S,d,d>S?75:180),S<7e-4&&d===0&&(S=0)}function kt(t){if(k||!S)return{offset:0,weight:0,x:0,y:0};const n=t/64,e=Math.sin(Math.PI*n)*S,c=t*.115-N*2.5,d=.5+.5*Math.cos(c);return{offset:e*(.9+3.2*d),weight:e*d*.36,x:e*7.5*Math.cos(c),y:e*7.5*Math.sin(c)}}function vt(){const t=s[u];if(t&&y==="ready"&&savedAccount)requestAccount("open",t.id)}function Nt(t){I=true;z();o("pt").textContent=t.title;const n=document.createElement("p");n.textContent=t.text;n.style.cssText="font:normal 1.15rem/1.6 Georgia,serif;max-width:32rem;color:#dedcd5";o("items").replaceChildren(n);o("panel").inert=false;o("panel").setAttribute("aria-hidden","false");o("panel").classList.add("open");o("brand").setAttribute("aria-expanded","true");o("back").focus()}b.onclick=t=>{t.detail===0&&vt()};b.addEventListener("keydown",t=>{if(["ArrowLeft","ArrowUp","ArrowRight","ArrowDown"].includes(t.key)){t.preventDefault(),t.stopPropagation(),st();const n=t.key==="ArrowLeft"||t.key==="ArrowUp"?-1:1,e=n*gt(n);Y+=e,Mt(e),rt=0,reelKick=-n,reelKickAt=Date.now(),reelPhase=k?0:-n,bt(n)}});function applyReadingList(phase,items,connected=false){
  accountConnected=connected;
  const current=s[u]?.id;
  savedAccount=phase==="ready";
  s=savedAccount?items:[];
  C=savedAccount?"account":"preview";y=savedAccount?(s.length?"ready":"empty"):phase;
  x=true;u=Math.max(0,s.findIndex(item=>item.id===current));P();z();
  if(showReadingPanel)renderReadingList();
}
function z(){
 const hint=o("hint");hint.disabled=p!==1||I||(!filters.ebook&&!filters.article);
 hint.dataset.action=String(!hint.disabled);hint.dataset.wheel=String(p===0);
 hint.textContent=p===0?"SWIPE LEFT EDGE OR OUTSIDE FOR NEXT TAB":p===1?(!filters.ebook&&!filters.article?"TURN ON A SOURCE TO DRAW":"PULL DOWN FIRMLY · RELEASE TO DRAW"):"MOVE THROUGH THE WORDS";
 o("discover-tools").hidden=p!==1||I;o("reading-list").hidden=p!==0||I||y==="loading";o("reading-list").textContent=y==="signedout"?"SIGN IN":y==="error"?"RETRY":"MY READING LIST";
 A.dataset.discoverTab=String(p===1);A.dataset.worldTab=String(p===2);A.dataset.addTab=String(p===4);o("add-controls").hidden=p!==4||I;A.dataset.creatorTab=String(p===5&&creatorApproved);o("creator-controls").hidden=!creatorApproved||p!==5||I;
 if(p===2)hint.textContent=worldTab.loaded?"DRAG TO TURN · PINCH · TAP A HIGHLIGHT":worldTab.failed?"THE GLOBE COULDN’T LOAD":"THE WORLD IS COMING INTO VIEW";
 o("world-browse").hidden=p!==2||I;if(p===3)hint.textContent="";it(innerWidth,innerHeight)
}
function U(t){
 const to=Math.max(0,Math.min(finalTab(),t));
 if(to===5&&p!==5&&creatorApproved){creatorPress.enter();openingRoot.classList.remove("creator-opening");void openingRoot.offsetWidth;if(!k)openingRoot.classList.add("creator-opening")}
 if(to!==5&&p===5){creatorPress?.leave();openingRoot.classList.remove("creator-opening")}
 if(to===4&&p!==4){addTab.enter();openingRoot.classList.remove("add-opening");void openingRoot.offsetWidth;if(!k)openingRoot.classList.add("add-opening")}
 if(to!==4&&p===4){addTab.leave();openingRoot.classList.remove("add-opening")}
 if(to===0&&p!==0)startReadReplay();
 if(to!==0&&p===0)finishOpening();
 if(to===3&&p!==3)startLibraryEntrance();
 if(to!==3&&p===3){requestAccount("ebook-cancel");openingRoot.classList.remove("library-opening");libraryShelf.result("ready");libraryShelf.leave()}
 if((t===1||t===2)&&p!==t)worldTab.warm();
 if(t===2&&p!==2){startWorldOpening();worldTab.enter()}
 if(t!==2){finishWorldOpening();worldTab.leave()}
 if(t===1&&p!==1&&!k)st();
 if(t!==1){discoverField.leave();clearRecommendation()}
 p=to;K=p;
 o("chapter").textContent=pt[p]+" — "+pt[finalTab()];o("prev").disabled=p===0;o("next").disabled=p===finalTab();z()
}
// A fixed index and twelve radial marks: each 30° step advances one title.
function clockMarks(completed,angleOfWheel=N){
  if(!s.length)return;
  const line=(angle,from,to)=>{
    const x=Math.sin(angle),y=-Math.cos(angle);
    a.beginPath();a.moveTo(x*from,y*from);a.lineTo(x*to,y*to);a.stroke();
  };
  for(let tick=0;tick<12;tick++){
    const angle=tick*nt+angleOfWheel;
    a.strokeStyle="#000";a.lineWidth=4.5;line(angle,94,110);
    a.strokeStyle=completed?"#a8a8a3":"#c1c0b8";a.lineWidth=1.45;line(angle,95,109);
  }
  a.strokeStyle="#000";a.lineWidth=6;line(0,112,126);
  const caught=!k&&i?.moved&&!i.centre&&Math.abs(i.carry)>=nt*catchAt;
  a.strokeStyle="#f6f5ee";a.lineWidth=caught?4.5:3;line(0,caught?111:113,125);
}
const openingRoot=document.documentElement;
let openingStart=!k&&openingRoot?Date.now():null;
const openingClamp=t=>Math.max(0,Math.min(1,t));
const openingSmooth=t=>{const h=openingClamp(t);return h*h*(3-2*h)};
const worldIntroDuration=2020;
let worldOpeningStart=null;
function worldOpeningElapsed(){
  return worldOpeningStart===null?worldIntroDuration:performance.now()-worldOpeningStart;
}
function startWorldOpening(){
  if(k)return;
  worldOpeningStart=performance.now();
  openingRoot.classList.add("world-opening");
}
function finishWorldOpening(){
  worldOpeningStart=null;
  openingRoot.classList.remove("world-opening");
}
function drawWorldGlobe(ctx,alpha,elapsed,orbit,tilt){
  const tau=2*Math.PI,RADIUS=177;
  const ease=(at,length)=>openingSmooth((elapsed-at)/length);
  const trace=(rx,ry,y,start,reveal,ink=1)=>{
    if(reveal<=0)return;
    ctx.globalAlpha=alpha*ink;
    ctx.beginPath();
    ctx.ellipse(0,y,rx,ry,0,start,start+tau*reveal);
    ctx.stroke();
  };
  // Three beats: wind up, swing the wireframe through, and settle.
  const lift=ease(0,1150);
  const turn=ease(190,1150);
  const breath=ease(430,540)*(1-ease(1020,510));
  const scale=.78+.22*lift+.065*breath;
  ctx.save();
  ctx.translate(14*(1-lift),11*(1-lift));
  ctx.scale(scale,scale);
  ctx.rotate(-.30-1.10*(1-turn)+.27*Math.sin(Math.PI*turn));
  trace(RADIUS,RADIUS,0,-Math.PI/2,ease(60,720));
  // A bright drawn edge leads the turn, then fades back into the original contour.
  const sweep=ease(235,1010);
  const glint=ease(220,270)*(1-ease(910,360));
  if(glint>0){
    const head=-Math.PI*.9+tau*.64*sweep;
    ctx.save();
    ctx.strokeStyle="#f7f3e8";ctx.lineWidth=1.45;ctx.globalAlpha=alpha*.86*glint;
    ctx.beginPath();ctx.arc(0,0,RADIUS,head-.52-.34*breath,head);ctx.stroke();
    ctx.restore();
  }
  const order=[0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7];
  for(const r of order){
    const l=r*23,d=Math.abs(r),delay=200+d*57;
    trace(Math.sqrt(RADIUS*RADIUS-l*l),12+Math.abs(tilt)*6,l,
      r>=0?Math.PI:0,ease(delay,545),.48+.52*ease(delay,435));
  }
  for(const r of order){
    const d=Math.abs(r),delay=300+d*59,growth=ease(delay,670);
    const twist=1.72*(1-turn)-.20*breath;
    const rx=Math.max(2,RADIUS*Math.abs(Math.cos(r*.19+orbit*.3+twist)));
    trace(rx,RADIUS,0,Math.PI/2,ease(delay,630),.35+.65*growth);
  }
  const dot=ease(960,260);
  if(dot>0){
    const pulse=ease(1130,185)*(1-ease(1320,340));
    const dx=65+orbit*40,dy=-58+tilt*30;
    if(pulse>0){
      ctx.globalAlpha=alpha*pulse*.42;
      ctx.beginPath();ctx.arc(dx,dy,5+7*ease(1130,440),0,tau);ctx.stroke();
    }
    ctx.globalAlpha=Math.min(1,alpha*dot*(1+.44*pulse));
    ctx.beginPath();ctx.arc(dx,dy,5*dot*(1+.56*pulse),0,tau);ctx.fill();
  }
  ctx.restore();
}

if(openingStart!==null)openingRoot.classList.add("film-opening");
function startLibraryEntrance(){
  libraryShelf.enter();
  if(!k){
    openingRoot.classList.remove("library-opening");
    void openingRoot.offsetWidth;
    openingRoot.classList.add("library-opening");
  }
}
function startReadReplay(){
  if(k)return;
  finishOpening();
  // Restart the title keyframes even if the return lands in the same frame.
  void openingRoot.offsetWidth;
  openingStart=Date.now();
  openingRoot.classList.add("read-reopening");
}
function finishOpening(){
  if(openingStart===null)return;
  openingStart=null;
  openingRoot.classList.remove("film-opening","read-reopening");
}
A.addEventListener("pointerdown",finishOpening,{capture:true});
document.addEventListener("keydown",finishOpening,{capture:true});
window.addEventListener("pageshow",event=>{if(event.persisted&&p===0&&!I)startReadReplay()});
function Xt(t,n,e,c){a.save(),a.globalAlpha=c,a.translate(n*.69+w*20,e*.48+T*20);let d=t===0?wheelScale(n,e):Math.min(n,e)/390;a.scale(d,d),a.strokeStyle="#dedcd5",a.fillStyle="#dedcd5",a.lineWidth=.7;let h=It%11;if(t===0){
  const elapsed=openingStart===null?2000:(Date.now()-openingStart)/2;
  const completed=!!s[u]&&M(s[u])==="history";
  // A fast poster assembly: four bands enter independently, then lock to the same cut.
  const wheelAngle=N-Math.PI*.91*(1-openingSmooth(elapsed/610));
  const ink=.55+.45*openingSmooth(elapsed/130);
  a.save();
  a.strokeStyle=completed?"#8c8c8c":"#ffffff";
  const assembling=elapsed<610;
  if(!assembling)a.rotate(wheelAngle);
  for(let r=0;r<65;r+=completed?2:1){
    const band=r<16?0:r<32?1:r<48?2:3;
    const delay=[0,46,100,156][band];
    const reveal=openingSmooth((elapsed-delay+18)/90);
    if(!reveal)continue;
    const fit=openingSmooth((elapsed-delay)/390);
    const offset=[-.44,.56,-.65,.74][band]*(1-fit);
    const l=kt(r), normal=32+r*3.8+l.offset;
    const g=normal*(.69+.31*fit);
    const edge=reveal<1?Math.PI*2-nt-.56*(1-reveal):Math.PI*2-nt;
    a.globalAlpha=c*reveal;
    a.lineWidth=.7+l.weight+.5*(1-fit);
    // Use the original frame-wide rotation at rest; only the opening fans the bands.
    if(assembling){a.save();a.rotate(wheelAngle+offset)}
    a.beginPath();a.arc(0,0,g,0,edge);a.stroke();
    if(assembling)a.restore();
  }
  // The solid centre swells during the wheel's deceleration, then settles with the opening.
  const pulse=openingSmooth((elapsed-405)/200)*(1-openingSmooth((elapsed-605)/190));
  a.globalAlpha=Math.min(1,c*(ink+.48*pulse));
  a.beginPath();a.arc(0,0,20*(1+.24*pulse),0,7);a.fill();
  a.restore();
  a.save();a.globalAlpha=c*openingSmooth((elapsed-270)/210);clockMarks(completed,wheelAngle);a.restore();
  if(elapsed>=800)finishOpening();
}if(t===1){a.restore();discoverField.draw(a,n,e,c/.58,(1-R)*n*.55,p===1);return}if(t===5){a.restore();creatorPress?.draw(a,n,e,c/.58);return}if(t===4){a.restore();addField.draw(a,n,e,c/.58,p===4);return}if(t===2){
 const elapsed=worldOpeningElapsed();
 const mapAlpha=worldTab.draw(n,e,n*.69+w*20+(2-R)*n*.55,e*.48+T*20,c/.58,elapsed,k,I);
 if(mapAlpha<1)drawWorldGlobe(a,c*(1-mapAlpha),elapsed,w,T);
 if(worldOpeningStart!==null&&elapsed>=worldIntroDuration)finishWorldOpening();
}a.restore()}function wt(){if(p!==2){const m=o("world-globe");if(m.style.visibility==="visible"){m.style.visibility="hidden";m.style.pointerEvents="none";m.tabIndex=-1;}}let t=innerWidth,n=innerHeight,e=Math.min(devicePixelRatio,2);At(Date.now()),(H.width!==Math.round(t*e)||H.height!==Math.round(n*e))&&(H.width=Math.round(t*e),H.height=Math.round(n*e)),a.setTransform(e,0,0,e,0,0),a.clearRect(0,0,t,n),R=k?K:R+(K-R)*.075,w+=(j-w)*.06,T+=(Q-T)*.06,mt.forEach((c,d)=>{let h=d-R,r=Math.max(0,1-Math.abs(h));c.style.transform="translate3d("+h*t*.82+"px,0,0)",c.style.opacity=r,c.inert=Math.abs(h)>.45||(d===2&&worldOpeningElapsed()<1000),c.querySelector("button").style.transform="translate("+w*5+"px,"+T*3+"px)",r>0&&(a.save(),a.translate(h*t*.55,0),Xt(d,t,n,r*.58),a.restore())}),it(t,n),p===0&&titleReelFrame(),requestAnimationFrame(wt)}wt();U(0);function Et(t,n,e){return Math.atan2(n-e.y,t-e.x)}A.addEventListener("pointerdown",t=>{if(I||!t.isPrimary||t.button!==0||_!==null||t.target.closest(".brand,.edge,.panel,#add-controls,#creator-controls"))return;if(p===1&&discoverField.begin(t))return;if(p===4&&addField.begin(t))return;if(p===5&&creatorPress?.begin(t))return;const n=at(),e=Math.hypot(t.clientX-n.x,t.clientY-n.y);if(E=0,p===0&&Math.abs(R)<.06&&e<=n.r&&e>n.centre&&t.clientX>28&&!t.target.closest(".scene button")){_="wheel",i={id:t.pointerId,last:Et(t.clientX,t.clientY,n),carry:0,base:Y,startX:t.clientX,startY:t.clientY,moved:!1},j=w,Q=T,B=0,$=0;if(t.pointerType==="mouse")st();return}if(p===0&&Math.abs(R)<.06&&(e<=n.centre||t.target===b)){_="centre",i={id:t.pointerId,centre:!0,startX:t.clientX,startY:t.clientY,moved:!1};return}_="swipe",m={id:t.pointerId,x:t.clientX,y:t.clientY,moved:!1}});A.addEventListener("pointermove",t=>{if(discoverField.move(t)||addField.move(t)||creatorPress?.move(t))return;if(!I){if((i==null?void 0:i.id)===t.pointerId){if(!i.moved&&Math.hypot(t.clientX-i.startX,t.clientY-i.startY)>7&&(i.moved=!0,A.setPointerCapture(t.pointerId)),i.centre||!i.moved)return;const n=at();if(Math.hypot(t.clientX-n.x,t.clientY-n.y)<n.centre){i.last=null;return}const c=Et(t.clientX,t.clientY,n);if(i.last===null){i.last=c;return}let d=c-i.last;d>Math.PI&&(d-=2*Math.PI),d<-Math.PI&&(d+=2*Math.PI),i.last=c,i.carry+=d,Mt(d);let h=0;for(;h<8;){const r=Math.sign(i.carry);if(!r)break;const l=nt*releaseAt;if(Math.abs(i.carry)<l)break;i.carry-=l*r;i.base+=nt*r;bt(r,Math.min(h,4)*.012);h++}Y=i.base+notchAngle(i.carry);return}if(k||(j=t.clientX/innerWidth*2-1,Q=t.clientY/innerHeight*2-1),(m==null?void 0:m.id)===t.pointerId){E=t.clientX-m.x;const n=t.clientY-m.y;!m.moved&&Math.abs(E)>12&&Math.abs(E)>Math.abs(n)*1.2&&(m.moved=!0,A.setPointerCapture(t.pointerId)),m.moved&&(K=Math.max(0,Math.min(finalTab(),p-E/innerWidth)))}}});function lt(t,n=!1){if(discoverField.end(t,n)||addField.end(t,n)||creatorPress?.end(t,n))return;if((i==null?void 0:i.id)===t.pointerId){const e=i;if(!e.centre&&e.moved){Y=e.base;rt=0}i=null,_=null,X=0,$=0,!n&&e.centre&&!e.moved&&vt(),e.moved&&(E=100,setTimeout(()=>E=0,100));return}if((m==null?void 0:m.id)===t.pointerId){const e=m.moved;m=null,_=null,U(p+(!n&&e&&Math.abs(E)>45?E<0?1:-1:0)),setTimeout(()=>E=0,80)}}A.addEventListener("pointerup",t=>lt(t));A.addEventListener("pointercancel",t=>lt(t,!0));A.addEventListener("lostpointercapture",t=>lt(t,!0));o("prev").onclick=()=>U(p-1);o("next").onclick=()=>U(p+1);document.addEventListener("keydown",t=>{if(t.target.closest?.("#add-controls,#creator-controls")||["INPUT","TEXTAREA"].includes(t.target.tagName))return;t.key==="Escape"&&ct(),!I&&t.target!==b&&t.key==="ArrowRight"&&U(p+1),!I&&t.target!==b&&t.key==="ArrowLeft"&&U(p-1)});const ht=[[["Continue reading","Your reading history","/home"]],[["Ebooks","Explore the library","/home"],["Independent voices","Original writing","/submissions"]],[["Global voices","News and perspectives","/home"]],[["My TXTs","Saved texts and imports","/home"]]];function Tt(t){showLibraryPanel=false;showWorldPanel=false;showReadingPanel=false;if(I=!0,z(),o("pt").textContent=t<0?"Index.":ut[t].replace("<br>",""),o("items").replaceChildren(),(t<0?[["Reading space","","/home"],...(creatorApproved?[["KiN-Creator","","creator"]]:[]),["Reading guides","","/blog"],["Subscription","","/pricing"],["Support","","/support"]]:t===0?s.length?s.map(e=>[e.title||"Untitled TXT",M(e)==="history"?"Reading history · completed":M(e)==="reading"?"Continue reading · "+(Number(e.progress)||0)+"%":"Saved TXT",(C==="preview"?"#":"/home?read=")+encodeURIComponent(e.id)]):y==="signedout"?[["Sign in","Connect your existing KiN-TXT library","/login?returnTo=cinema"]]:ht[t]:ht[t]).forEach(([e,c,d])=>{let h=document.createElement("a");if(h.href="#",h.onclick=(ev)=>{ev.preventDefault();if(d==="creator"&&creatorApproved){ct();U(5);return}const item=s.find(a=>a.title===e);if(item){Nt(item);return}const note=document.createElement("small");note.textContent="Not connected in this design preview.";h.replaceChildren(document.createTextNode(e),note)},h.textContent=e,c){let r=document.createElement("small");r.textContent=c,h.append(r)}o("items").append(h)}),t<0){let e=document.createElement("button");e.className="setting",e.textContent=L?"Motion on":"Enable spatial motion",e.onclick=async()=>{try{if(k||!window.DeviceOrientationEvent||!L&&typeof DeviceOrientationEvent.requestPermission=="function"&&await DeviceOrientationEvent.requestPermission()!=="granted")throw Error();L=!L,e.textContent=L?"Motion on":"Motion off"}catch{e.textContent="Touch motion available"}},o("items").append(e)}o("panel").inert=!1,o("panel").setAttribute("aria-hidden","false"),o("panel").classList.add("open"),o("brand").setAttribute("aria-expanded","true"),o("back").focus()}function ct(){showLibraryPanel=false;showWorldPanel=false;showReadingPanel=false;I=!1,z(),o("panel").classList.remove("open"),o("panel").inert=!0,o("panel").setAttribute("aria-hidden","true"),o("brand").setAttribute("aria-expanded","false"),o("brand").focus()}o("brand").onclick=()=>I?ct():Tt(-1);o("back").onclick=ct;window.addEventListener("deviceorientation",t=>{L&&!k&&!i&&t.gamma!=null&&(j=Math.max(-1,Math.min(1,t.gamma/30)),Q=Math.max(-1,Math.min(1,(t.beta-45)/40)))});

function clearRecommendation(){
  o("discover-result").hidden=true;
  o("pick-live").textContent="";
  delete A.dataset.discoverResult;
}
function revealRecommendation(entry){
  if(p!==1||I||!entry)return;
  const article=entry.kind==="article";
  o("pick-kind").textContent=article?"GLOBAL VOICES · ARTICLE":"KiN-TXT LIBRARY · EBOOK";
  o("pick-title").textContent=entry.title;
  o("pick-credit").textContent=entry.author+(article?" · Global Voices":"");
  const link=o("pick-open");
  link.href=entry.url;
  link.textContent=article?"READ ON GLOBAL VOICES ↗":"OPEN EPUB ↗";
  o("pick-license").hidden=true;
  o("discover-result").dataset.pickId=entry.id;
  o("discover-result").hidden=false;
  A.dataset.discoverResult=entry.kind;
  o("pick-live").textContent=entry.title+" by "+entry.author;
}
o("hint").onclick=()=>discoverField.pick();
o("pick-close").onclick=()=>{clearRecommendation();o("hint").focus()};

function applyFilters(){
 const active=catalogue.filter(x=>filters[x.kind]);
 clearRecommendation();discoverField.setEntries(active);
 o("filter-ebooks").setAttribute("aria-pressed",String(filters.ebook));
 o("filter-articles").setAttribute("aria-pressed",String(filters.article));
 o("filter-ebooks").textContent="Ebooks "+catalogue.filter(x=>x.kind==="ebook").length;
 o("filter-articles").textContent="Articles "+catalogue.filter(x=>x.kind==="article").length;
 o("discover-count").textContent=active.length+(active.length===1?" dot":" dots");
 z();
}
o("filter-ebooks").onclick=()=>{filters.ebook=!filters.ebook;applyFilters()};
o("filter-articles").onclick=()=>{filters.article=!filters.article;applyFilters()};
function openReadingList(){
 if(y==="signedout"){requestAccount("signin");return}
 if(y==="error"){requestAccount("retry");return}
 if(y==="loading")return;
 showReadingPanel=true;I=true;z();
 const panel=o("panel");o("pt").textContent="Reading list.";
 panel.inert=false;panel.setAttribute("aria-hidden","false");panel.classList.add("open");
 o("brand").setAttribute("aria-expanded","true");
 renderReadingList();o("back").focus({preventScroll:true});
}
function renderReadingList(){
 if(!showReadingPanel)return;
 const holder=o("items");holder.replaceChildren();
 if(savedAccount){
   const list=document.createElement("div");list.id="list-items";
   const marker=document.createElement("p");marker.id="list-message";
   marker.textContent=accountConnected?"Synced from your KiN-TXT account. Preview imports are session only.":"Preview imports · these are not saved to your account.";
   holder.append(marker,list);
   for(const entry of s){
     const link=document.createElement("a");link.href="#";link.textContent=entry.title;link.onclick=ev=>{ev.preventDefault();ct();requestAccount("open",entry.id)};
     const status=document.createElement("small");status.textContent=entry.preview_import?"Preview import · "+entry.progress+"% read":entry.is_completed?"Completed":entry.progress+"% read";
     link.append(status);list.append(link);
   }
   const close=document.createElement("button");close.type="button";close.id="list-signout";close.textContent=accountConnected?"SIGN OUT OF PREVIEW":"SIGN IN TO YOUR READING LIST";
   close.onclick=()=>{ct();requestAccount(accountConnected?"signout":"signin")};
   holder.append(close);return;
 }
 const hint=document.createElement("p");hint.id="list-message";hint.textContent="Your reading list isn’t connected.";holder.append(hint);
}
window.addEventListener("message",event=>{
 const data=event.data;
 if(event.origin!==location.origin||event.source!==window.parent||!data||
    data.protocol!==protocol)return;
 if(data.type==="creator-access"){updateCreatorAccess(data.approved===true,data.open===true);return}
 if(typeof data.type==="string"&&data.type.startsWith("import-")){addTab.receive(data);if(data.type==="import-return"&&p===0&&!I)startReadReplay();return}
 if(data.type==="ebooks"){libraryShelf.receive(data.books);if(showLibraryPanel)renderLibraryIndex();return}
 if(data.type==="ebook-result"){libraryShelf.result(data.phase);return}
 if(data.type==="library-return"){libraryShelf.result("ready");if(p===3&&!I)startLibraryEntrance();return}
 if(data.type==="world-data"){worldTab.receive(data);return}
 if(data.type==="read-replay"){if(p===0&&!I)startReadReplay();return}
 if(data.type!=="library"||
    !["loading","signedout","ready","error"].includes(data.phase)||!Array.isArray(data.titles))return;
 applyReadingList(data.phase,data.titles,data.connected);
});
o("reading-list").onclick=openReadingList;
function showWorldStories(country=""){
 if(p!==2)return;
 worldCountry=typeof country==="string"?country:"";showWorldPanel=true;showReadingPanel=false;I=true;
 const panel=o("panel");o("pt").textContent="World stories.";
 panel.inert=false;panel.setAttribute("aria-hidden","false");panel.classList.add("open");
 o("brand").setAttribute("aria-expanded","true");
 z();renderWorldStories();o("back").focus({preventScroll:true});
}
function renderWorldStories(){
 if(!showWorldPanel)return;
 const holder=o("items");holder.replaceChildren();
 const status=document.createElement("p");status.id="world-feed-status";status.setAttribute("role","status");
 const selected=worldTab.groups.find(group=>group.country===worldCountry);
 const stories=selected?.stories??worldTab.stories;
 if(worldTab.phase==="loading")status.textContent="Loading current Global Voices stories…";
 else if(worldTab.phase==="error")status.textContent="Global Voices couldn’t load right now.";
 else status.textContent=selected?selected.country+" · "+stories.length+(stories.length===1?" story":" stories"):
   "Latest from Global Voices · "+stories.length+(stories.length===1?" story":" stories");
 holder.append(status);
 if(worldTab.phase==="error"){
  const retry=document.createElement("button");retry.type="button";retry.id="world-retry";retry.textContent="TRY AGAIN";
  retry.onclick=()=>requestAccount("world-retry");holder.append(retry);return;
 }
 const countries=document.createElement("div");countries.id="world-regions";countries.setAttribute("aria-label","Filter stories by country");
 if(worldTab.groups.length){
  for(const row of [{country:"",stories:[]},...worldTab.groups]){
   const btn=document.createElement("button");btn.type="button";
   btn.textContent=row.country?row.country+" · "+row.stories.length:"All stories";
   btn.setAttribute("aria-pressed",String(row.country===worldCountry));
   btn.onclick=()=>{worldCountry=row.country;renderWorldStories();[...o("world-regions").children].find(b=>b.getAttribute("aria-pressed")==="true")?.focus()};
   countries.append(btn);
  }
  holder.append(countries);
 }
 const list=document.createElement("div");list.id="world-stories";
 for(const story of stories){
  const link=document.createElement("a");link.href=story.link;link.textContent=story.title;link.target="_blank";link.rel="noopener noreferrer";
  const credit=document.createElement("small");credit.textContent=story.author==="Global Voices"?"Global Voices":story.author+" · Global Voices";
  link.append(credit);list.append(link);
 }
 holder.append(list);
}
function renderLibraryIndex(){
 const holder=o("items");holder.replaceChildren();
 libraryShelf.renderIndex(holder,ct);
}
function showLibraryIndex(){
 if(p!==3)return;
 showLibraryPanel=true;showWorldPanel=false;showReadingPanel=false;I=true;
 const panel=o("panel");o("pt").textContent="Library index.";
 panel.inert=false;panel.setAttribute("aria-hidden","false");panel.classList.add("open");
 o("brand").setAttribute("aria-expanded","true");
 z();renderLibraryIndex();o("back").focus({preventScroll:true});
}
o("world-browse").onclick=()=>showWorldStories();
applyReadingList("loading",[]);
applyFilters();
requestAccount("ready");
