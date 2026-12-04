import { supabase } from '@/integrations/supabase/client';

const $=id=>document.getElementById(id),stage=$('stage'),c=$('film'),g=c.getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;const titles=['Read.','Dis<br>cover.','World.','Yours.'],subs=['Continue the thought.','Literature without borders.','Voices from elsewhere.','A collection of your own.'],roman=['I','II','III','IV'];let current=0,pos=0,target=0,drag=null,dx=0,px=0,py=0,tx=0,ty=0,opened=false,tilt=false,day=Math.floor(Date.now()/86400000);const scenes=titles.map((t,i)=>{let e=document.createElement('div');e.className='scene';e.innerHTML='<small>CHAPTER '+roman[i]+'</small><button aria-label="'+t.replace('<br>','')+'">'+t+'</button><p>'+subs[i]+'</p>';e.querySelector('button').onclick=()=>{if(Math.abs(dx)<12)open(i)};$('scenes').append(e);return e});
// The centre hit area follows the original artwork; it is never painted.
const centre=$('wheel-centre'),readSubtitle=scenes[0].querySelector('p'),originalSubtitle=subs[0];
let wheelAngle=0,wheelGesture=null,swipeGesture=null,pointerOwner=null,docs=[],selected=0,libraryState='loading',accountId=null,queryVersion=0,audio=null,pendingSound=false,browsing=false,sourceKind='none';
const DETENT=Math.PI/8, BOUNDARY_DETENT=DETENT*1.65;
let wheelResistance=0,wheelResistanceTarget=0,wheelEnergy=0,wheelCarry=0;
let wheelRenderAngle=0,wheelMotionTarget=0,wheelMotionAt=0,lastWheelFrame=0;
function wheelGeometry(w=innerWidth,h=innerHeight){
  const scale=Math.min(w,h)/390;
  // Must match art() and the scene translation in frame(), including parallax.
  return {x:w*.69+px*20-pos*w*.55,y:h*.48+py*20,r:(32+64*3.8)*scale,centre:Math.max(22,20*scale)};
}
function updateCentre(w,h){
  const l=wheelGeometry(w,h),active=current===0&&!opened&&Math.abs(pos)<.06&&swipeGesture===null;
  centre.style.left=l.x+'px';centre.style.top=l.y+'px';
  centre.style.width=centre.style.height=2*l.centre+'px';
  centre.hidden=!active;
  centre.disabled=docs.length===0||libraryState!=='ready';
  centre.setAttribute('aria-label',docs[selected]?'Open '+(docs[selected].title||'selected TXT'):'Select current TXT');
}
function status(doc){
  const complete=doc.is_completed||Number(doc.progress)>=100;
  const started=Number(doc.current_word_index)>0||Number(doc.progress)>0||Number(doc.total_reading_time)>0;
  return complete?'history':started?'reading':'saved';
}
const rank={reading:0,history:1,saved:2};
// Reuse the original subtitle, which keeps the Read title in precisely the same place.
function refreshDisplay(){
  const doc=docs[selected];
  if(doc&&browsing){
    const title=document.createElement('span');title.className='selected-txt-title';title.textContent=doc.title||'Untitled TXT';
    readSubtitle.replaceChildren(title);
  }else readSubtitle.textContent=originalSubtitle;
  readSubtitle.title=doc&&browsing?(doc.title||'Untitled TXT'):'';
  readSubtitle.dataset.selection=String(Boolean(doc&&browsing));
  if(browsing&&doc){
    const category=status(doc),pct=Math.min(100,Math.max(0,Math.round(Number(doc.progress)||0)));
    readSubtitle.dataset.category=category;
    readSubtitle.dataset.detail=(category==='history'?'HISTORY · COMPLETED':category==='reading'?'CURRENTLY READING · '+pct+'%':'SAVED TXT')+' · '+String(selected+1).padStart(2,'0')+' / '+String(docs.length).padStart(2,'0');
  }else{delete readSubtitle.dataset.detail;delete readSubtitle.dataset.category;}
  // No sign-in action on the centre; the existing Read panel handles account access.
  if(browsing&&!doc&&libraryState==='signedout')readSubtitle.textContent='Open Read. to connect your library.';
  else if(browsing&&!doc&&libraryState==='empty')readSubtitle.textContent='No TXTs in your library yet.';
  else if(browsing&&!doc&&libraryState==='error')readSubtitle.textContent='Open Read. to retry your library.';
  updateCentre(innerWidth,innerHeight);
}
// The group boundary is a deeper notch than an ordinary title detent.
function isBoundary(direction){
  if(docs.length<2)return false;
  const a=status(docs[selected]),b=status(docs[(selected+direction+docs.length)%docs.length]);
  return a!==b;
}
function detentThreshold(direction){return isBoundary(direction)?BOUNDARY_DETENT:DETENT}
function updateResistance(){
  if(reduced||!wheelGesture||wheelGesture.centre||!wheelGesture.moved){wheelResistanceTarget=0;return}
  const carry=wheelGesture.carry,direction=Math.sign(carry);
  wheelResistanceTarget=direction&&isBoundary(direction)?direction*Math.min(.15,Math.abs(carry)*.27):0;
}
function unlockAudio(){
  try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!audio)audio=new AC();if(audio.state==='suspended')audio.resume().then(()=>{if(pendingSound){const accent=pendingSound==='boundary';pendingSound=false;clickSound(0,accent)}}).catch(()=>{});}catch{}
}
// iOS releases audio activation on touch-end; do not lose the first detent.
stage.addEventListener('touchend',()=>{if(audio&&audio.state!=='running')unlockAudio()},{passive:true});
// Ordinary felt / projector click; the chapter boundary has a deeper double mechanical latch.
// Both sounds use damped filtered noise, not musical tones.
function clickSound(delay=0,boundary=false){
  if(!audio||audio.state!=='running'){pendingSound=(boundary||pendingSound==='boundary')?'boundary':'normal';return;}
  try{
    const when=audio.currentTime+delay;
    const strike=(duration,frequency,level,start)=>{
      const buffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate),samples=buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i/(samples.length*.15));
      const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
      source.buffer=buffer;filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=.5;gain.gain.value=level;
      source.connect(filter).connect(gain).connect(audio.destination);source.start(start);
    };
    if(boundary){strike(.047,700,.37,when);strike(.026,1850,.23,when+.034)}
    else strike(.032,1350,.25,when);
  }catch{}
}
function step(direction,delay=0){
  const boundary=isBoundary(direction);
  browsing=true;
  if(docs.length)selected=(selected+direction+docs.length)%docs.length;
  refreshDisplay();clickSound(delay,boundary);
  if(boundary){
    wheelResistanceTarget=0;
    try{if(typeof navigator!=='undefined'&&navigator.vibrate)navigator.vibrate(24)}catch{}
  }
  return boundary;
}
// The wheel is one continuous moving composition. The optical displacement is
// driven by angular velocity, never triggered by the title detent.
function recordWheelMotion(change){
  if(reduced)return;
  const now=Date.now(),dt=wheelMotionAt?Math.max(8,Math.min(55,now-wheelMotionAt)):16;
  wheelMotionTarget=Math.min(1,Math.abs(change)*1000/(dt*3.5));
  wheelMotionAt=now;
}
function updateWheelMotion(now){
  const dt=lastWheelFrame?Math.max(1,Math.min(45,now-lastWheelFrame)):16;
  lastWheelFrame=now;
  if(reduced){wheelRenderAngle=wheelAngle;wheelEnergy=wheelResistance=0;return}
  const ease=(from,to,ms)=>from+(to-from)*(-Math.expm1(-dt/ms));
  const turning=wheelGesture&&!wheelGesture.centre&&wheelGesture.moved;
  wheelRenderAngle=ease(wheelRenderAngle,wheelAngle,turning?28:56);
  if(Math.abs(wheelRenderAngle-wheelAngle)<.0005)wheelRenderAngle=wheelAngle;
  wheelResistance=ease(wheelResistance,wheelResistanceTarget,85);
  if(Math.abs(wheelResistance-wheelResistanceTarget)<.0005)wheelResistance=wheelResistanceTarget;
  const drive=now-wheelMotionAt<65?wheelMotionTarget:0;
  wheelEnergy=ease(wheelEnergy,drive,drive>wheelEnergy?75:180);
  if(wheelEnergy<.0007&&drive===0)wheelEnergy=0;
}
// Bauhaus-like eccentric concentric bands: broad, interrelated arcs drift
// through one another as the wheel turns. Inner and outer radii stay fixed;
// the original exact artwork is restored as the motion comes to rest.
function ringResponse(index){
  if(reduced||!wheelEnergy)return {offset:0,weight:0,x:0,y:0};
  const u=index/64,envelope=Math.sin(Math.PI*u)*wheelEnergy;
  const phase=index*.115-wheelRenderAngle*2.5;
  const band=.5+.5*Math.cos(phase);
  return {
    offset:envelope*(.9+3.2*band),
    weight:envelope*band*.36,
    x:envelope*7.5*Math.cos(phase),
    y:envelope*7.5*Math.sin(phase)
  };
}
function selectTXT(){
  const doc=docs[selected];
  if(!doc||libraryState!=='ready')return;
  // Selection never directs a signed-out preview to a login page.
  if(sourceKind==='live')location.assign('/home?read='+encodeURIComponent(doc.id));
  else openSelected(doc);
}
function openSelected(doc){
  opened=true;syncHint();$('pt').textContent=doc.title||'Untitled TXT';$('items').replaceChildren();
  const a=document.createElement('a');a.href='https://kin-txt.com/home?read='+encodeURIComponent(doc.id);
  a.textContent=status(doc)==='history'?'Read again':'Continue reading';
  const small=document.createElement('small');small.textContent=status(doc)==='history'?'READING HISTORY · COMPLETED':Math.max(0,Math.min(100,Math.round(Number(doc.progress)||0)))+'% READ · OPEN IN YOUR KIN-TXT READING SPACE';a.append(small);$('items').append(a);
  $('panel').inert=false;$('panel').setAttribute('aria-hidden','false');$('panel').classList.add('open');$('brand').setAttribute('aria-expanded','true');$('back').focus();
}
centre.onclick=e=>{if(e.detail===0)selectTXT()};
centre.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)){
    e.preventDefault();e.stopPropagation();unlockAudio();
    const direction=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
    const change=direction*detentThreshold(direction);wheelAngle+=change;recordWheelMotion(change);wheelCarry=0;step(direction);
  }
});
async function loadLibrary(session){
  const version=++queryVersion,user=session?.user,previousId=accountId===user?.id?docs[selected]?.id:null;
  if(accountId!==(user?.id||null)){docs=[];selected=0;sourceKind='none'}
  accountId=user?.id||null;
  if(!user){
    // Vercel protects this particular review deployment. It serves only
    // the owner's read-only title/progress snapshot; no credentials or text.
    if(sourceKind==='preview'&&docs.length){libraryState='ready';refreshDisplay();return}
    docs=[];selected=0;sourceKind='none';libraryState='loading';refreshDisplay();
    try{
      const response=await fetch('/api/cinema-library',{cache:'no-store',credentials:'same-origin',headers:{'X-Kin-Cinema':'1'}});
      if(!response.ok)throw Error('Preview library unavailable');
      const payload=await response.json();if(version!==queryVersion)return;
      if(!Array.isArray(payload.documents))throw Error('Invalid preview library');
      docs=payload.documents.sort((a,b)=>rank[status(a)]-rank[status(b)]);
      sourceKind='preview';selected=Math.max(0,docs.findIndex(doc=>doc.id===previousId));
      libraryState=docs.length?'ready':'empty';browsing=docs.length>0;
    }catch{if(version!==queryVersion)return;libraryState='signedout';sourceKind='none'}
    refreshDisplay();return;
  }
  libraryState='loading';refreshDisplay();
  try{
    const all=[];
    // Fetch every page of metadata under the authenticated user's row ownership;
    // do not cache private content or bake account details into the preview.
    for(let from=0;;from+=500){
      const {data,error}=await supabase.from('documents').select('id,title,progress,current_word_index,word_count,is_completed,total_reading_time,updated_at').eq('user_id',user.id).order('updated_at',{ascending:false}).order('id',{ascending:true}).range(from,from+499);
      if(version!==queryVersion)return;
      if(error)throw error;
      all.push(...(data||[]));if(!data||data.length<500)break;
    }
    docs=all.sort((a,b)=>rank[status(a)]-rank[status(b)]);sourceKind='live';
    selected=Math.max(0,docs.findIndex(doc=>doc.id===previousId));libraryState=docs.length?'ready':'empty';
    if(docs.length)browsing=true;
  }catch{if(version!==queryVersion)return;docs=[];selected=0;libraryState='error'}
  refreshDisplay();
}
async function loadSession(){
  try{const {data,error}=await supabase.auth.getSession();if(error)throw error;await loadLibrary(data.session)}
  catch{docs=[];selected=0;libraryState='error';refreshDisplay()}
}
supabase.auth.onAuthStateChange((event,session)=>{
  if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))setTimeout(()=>loadLibrary(session),0);
});
window.addEventListener('pageshow',e=>{if(e.persisted)loadSession()});
function syncHint(){
  $('hint').dataset.wheel=String(current===0);
  $('hint').textContent=current===0?'TURN RINGS · PRESS CENTRE TO SELECT\nSWIPE LEFT EDGE OR OUTSIDE FOR NEXT TAB':'MOVE THROUGH THE WORDS';
  updateCentre(innerWidth,innerHeight);
}
function choose(n){current=Math.max(0,Math.min(3,n));target=current;$('chapter').textContent=roman[current]+' — IV';$('prev').disabled=current===0;$('next').disabled=current===3;syncHint()}
function art(n,w,h,a){g.save();g.globalAlpha=a;g.translate(w*.69+px*20,h*.48+py*20);let s=Math.min(w,h)/390;g.scale(s,s);g.strokeStyle='#dedcd5';g.fillStyle='#dedcd5';g.lineWidth=.7;let seed=day%11;if(n===0){if(browsing&&docs[selected]&&status(docs[selected])==='reading')g.strokeStyle='#d7b477';g.rotate(-.35+px*.08+wheelRenderAngle-wheelResistance);for(let i=0;i<65;i++){const response=ringResponse(i);let r=32+i*3.8+response.offset;g.lineWidth=.7+response.weight;g.beginPath();g.arc(response.x,response.y,r,Math.PI*.1+Math.sin(i*.12+seed)*.6,Math.PI*1.85);g.stroke()}g.beginPath();g.arc(0,0,20,0,7);g.fill()}if(n===1){for(let i=0;i<29;i++){g.save();g.rotate(-.75+i*.05+px*.1);g.strokeRect(-90+i*2,-230+i*3,180-i*4,460-i*6);g.restore()}}if(n===2){g.rotate(-.3);g.beginPath();g.arc(0,0,177,0,7);g.stroke();for(let i=-7;i<=7;i++){let yy=i*23;g.beginPath();g.ellipse(0,yy,Math.sqrt(177*177-yy*yy),12+Math.abs(py)*6,0,0,7);g.stroke();g.beginPath();g.ellipse(0,0,Math.max(2,177*Math.abs(Math.cos(i*.19+px*.3))),177,0,0,7);g.stroke()}g.beginPath();g.arc(65+px*40,-58+py*30,5,0,7);g.fill()}if(n===3){for(let i=0;i<20;i++)for(let j=0;j<20;j++){let x=(i-9.5)*18,y=(j-9.5)*18;g.save();g.translate(x,y);g.rotate(Math.hypot(x-px*70,y-py*70)*.013+seed*.1);g.fillRect(-7,-.7,14,1.4);g.restore()}}g.restore()}
function frame(){let w=innerWidth,h=innerHeight,d=Math.min(devicePixelRatio,2);updateWheelMotion(Date.now());if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);pos=reduced?target:pos+(target-pos)*.075;px+=(tx-px)*.06;py+=(ty-py)*.06;scenes.forEach((e,i)=>{let q=i-pos,a=Math.max(0,1-Math.abs(q));e.style.transform='translate3d('+q*w*.82+'px,0,0)';e.style.opacity=a;e.inert=Math.abs(q)>.45;e.querySelector('button').style.transform='translate('+px*5+'px,'+py*3+'px)';if(a>0){g.save();g.translate(q*w*.55,0);art(i,w,h,a*.58);g.restore()}});updateCentre(w,h);requestAnimationFrame(frame)}frame();choose(0);
function angular(x,y,l){return Math.atan2(y-l.y,x-l.x)}
stage.addEventListener('pointerdown',e=>{
  if(opened||!e.isPrimary||e.button!==0||pointerOwner!==null||e.target.closest('.brand,.edge,.panel'))return;
  const l=wheelGeometry(),distance=Math.hypot(e.clientX-l.x,e.clientY-l.y);
  dx=0;
  if(current===0&&Math.abs(pos)<.06&&distance<=l.r&&distance>l.centre&&e.clientX>28&&!e.target.closest('.scene button')){
    // A gesture beginning on the ring stays a rotation, even if the finger goes outside.
    pointerOwner='wheel';wheelGesture={id:e.pointerId,last:angular(e.clientX,e.clientY,l),carry:wheelCarry,startX:e.clientX,startY:e.clientY,moved:false};
    tx=px;ty=py;wheelMotionAt=0;wheelMotionTarget=0;unlockAudio();return;
  }
  if(current===0&&Math.abs(pos)<.06&&(distance<=l.centre||e.target===centre)){
    // A centre press is select-only, even without an active session.
    pointerOwner='centre';wheelGesture={id:e.pointerId,centre:true,startX:e.clientX,startY:e.clientY,moved:false};
    return;
  }
  pointerOwner='swipe';swipeGesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
});
stage.addEventListener('pointermove',e=>{
  if(opened)return;
  if(wheelGesture?.id===e.pointerId){
    if(!wheelGesture.moved&&Math.hypot(e.clientX-wheelGesture.startX,e.clientY-wheelGesture.startY)>7){
      wheelGesture.moved=true;stage.setPointerCapture(e.pointerId);
    }
    if(wheelGesture.centre||!wheelGesture.moved)return;
    const l=wheelGeometry(),distance=Math.hypot(e.clientX-l.x,e.clientY-l.y);
    if(distance<l.centre){wheelGesture.last=null;return}
    const angle=angular(e.clientX,e.clientY,l);
    if(wheelGesture.last===null){wheelGesture.last=angle;return}
    let change=angle-wheelGesture.last;
    if(change>Math.PI)change-=2*Math.PI;if(change<-Math.PI)change+=2*Math.PI;
    wheelGesture.last=angle;wheelAngle+=change;wheelGesture.carry+=change;
    recordWheelMotion(change);
    let batch=0;
    while(batch<8){
      const direction=Math.sign(wheelGesture.carry);
      if(!direction)break;
      const threshold=detentThreshold(direction);
      if(Math.abs(wheelGesture.carry)<threshold)break;
      wheelGesture.carry-=threshold*direction;
      const crossed=step(direction,Math.min(batch,4)*.012);batch++;
      // Stop the current batch at the group boundary so it cannot fly straight past the new category.
      if(crossed){wheelGesture.carry=Math.sign(wheelGesture.carry)*Math.min(Math.abs(wheelGesture.carry),DETENT*.44);break}
    }
    wheelCarry=wheelGesture.carry;updateResistance();
    return;
  }
  if(!reduced){tx=e.clientX/innerWidth*2-1;ty=e.clientY/innerHeight*2-1}
  if(swipeGesture?.id===e.pointerId){
    dx=e.clientX-swipeGesture.x;
    const dy=e.clientY-swipeGesture.y;
    if(!swipeGesture.moved&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.2){swipeGesture.moved=true;stage.setPointerCapture(e.pointerId)}
    if(swipeGesture.moved)target=Math.max(0,Math.min(3,current-dx/innerWidth))
  }
});
function endPointer(e,cancel=false){
  if(wheelGesture?.id===e.pointerId){
    const gesture=wheelGesture;wheelGesture=null;pointerOwner=null;wheelResistanceTarget=0;wheelMotionTarget=0;
    if(!cancel&&gesture.centre&&!gesture.moved)selectTXT();
    if(gesture.moved){dx=100;setTimeout(()=>dx=0,100)}
    return;
  }
  if(swipeGesture?.id===e.pointerId){
    const moved=swipeGesture.moved;swipeGesture=null;pointerOwner=null;
    choose(current+(!cancel&&moved&&Math.abs(dx)>45?(dx<0?1:-1):0));setTimeout(()=>dx=0,80);
  }
}
stage.addEventListener('pointerup',e=>endPointer(e));
stage.addEventListener('pointercancel',e=>endPointer(e,true));
stage.addEventListener('lostpointercapture',e=>endPointer(e,true));
$('prev').onclick=()=>choose(current-1);$('next').onclick=()=>choose(current+1);document.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(!opened&&e.target!==centre&&e.key==='ArrowRight')choose(current+1);if(!opened&&e.target!==centre&&e.key==='ArrowLeft')choose(current-1)});
const sections=[[['Continue reading','Your reading history','/home']],[['Ebooks','Explore the library','/home'],['Independent voices','Original writing','/submissions']],[['Global voices','News and perspectives','/home']],[['My TXTs','Saved texts and imports','/home']]];
function open(i){opened=true;syncHint();$('pt').textContent=i<0?'Index.':titles[i].replace('<br>','');$('items').replaceChildren();let items=i<0?[['Reading space','','/home'],['KiN-Creator','','/submissions'],['Reading guides','','/blog'],['Subscription','','/pricing'],['Support','','/support']]:i===0?(docs.length?docs.map(doc=>[doc.title||'Untitled TXT',status(doc)==='history'?'Reading history · completed':status(doc)==='reading'?'Continue reading · '+(Number(doc.progress)||0)+'%':'Saved TXT',(sourceKind==='preview'?'https://kin-txt.com/home?read=':'/home?read=')+encodeURIComponent(doc.id)]):libraryState==='signedout'?[['Sign in','Connect your existing KiN-TXT library','/login?returnTo=cinema']]:sections[i]):sections[i];items.forEach(([t,s,u])=>{let a=document.createElement('a');a.href=u;a.textContent=t;if(s){let sm=document.createElement('small');sm.textContent=s;a.append(sm)}$('items').append(a)});if(i<0){let b=document.createElement('button');b.className='setting';b.textContent=tilt?'Motion on':'Enable spatial motion';b.onclick=async()=>{try{if(reduced||!window.DeviceOrientationEvent)throw Error();if(!tilt&&typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted')throw Error();tilt=!tilt;b.textContent=tilt?'Motion on':'Motion off'}catch{b.textContent='Touch motion available'}};$('items').append(b)}$('panel').inert=false;$('panel').setAttribute('aria-hidden','false');$('panel').classList.add('open');$('brand').setAttribute('aria-expanded','true');$('back').focus()}
function close(){opened=false;syncHint();$('panel').classList.remove('open');$('panel').inert=true;$('panel').setAttribute('aria-hidden','true');$('brand').setAttribute('aria-expanded','false');$('brand').focus()}$('brand').onclick=()=>opened?close():open(-1);$('back').onclick=close;window.addEventListener('deviceorientation',e=>{if(tilt&&!reduced&&!wheelGesture&&e.gamma!=null){tx=Math.max(-1,Math.min(1,e.gamma/30));ty=Math.max(-1,Math.min(1,(e.beta-45)/40))}});
