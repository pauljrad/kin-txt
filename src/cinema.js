import { supabase } from '@/integrations/supabase/client';

const $=id=>document.getElementById(id),stage=$('stage'),c=$('film'),g=c.getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;const titles=['Read.','Dis<br>cover.','World.','Yours.'],subs=['Continue the thought.','Literature without borders.','Voices from elsewhere.','A collection of your own.'],roman=['I','II','III','IV'];let current=0,pos=0,target=0,drag=null,dx=0,px=0,py=0,tx=0,ty=0,opened=false,tilt=false,day=Math.floor(Date.now()/86400000);const scenes=titles.map((t,i)=>{let e=document.createElement('div');e.className='scene';e.innerHTML='<small>CHAPTER '+roman[i]+'</small><button aria-label="'+t.replace('<br>','')+'">'+t+'</button><p>'+subs[i]+'</p>';e.querySelector('button').onclick=()=>{if(Math.abs(dx)<12)open(i)};$('scenes').append(e);return e});
// A drag is assigned to the dial OR to the film at pointer-down, never both.
let wheelAngle=0, wheelGesture=null, swipeGesture=null, docs=[], selected=0, libraryState='loading', accountId=null, queryVersion=0, soundOn=true, audio=null;
const DETENT=Math.PI/8, dial=$('dial'), center=$('dial-center'), readControls=$('read-controls');
try { soundOn=localStorage.getItem('cinema-wheel-sound')!=='off' } catch {}
function layout(w=innerWidth,h=innerHeight){
  if(w<=700 && h>w){
    const top=Math.max(158,h*.22), bottom=h-181, r=Math.max(65,Math.min(w*.36,(bottom-top)/2));
    return {x:w*.5,y:Math.max(top+r,Math.min(bottom-r,h*.465)),r};
  }
  const r=Math.min(w*.22,h*.29,290);
  return {x:w*.736,y:h*.43,r};
}
function updateWheelLayout(){
  const {x,y,r}=layout();
  stage.style.setProperty('--wheel-x',x+'px');
  stage.style.setProperty('--wheel-y',y+'px');
  stage.style.setProperty('--wheel-r',r+'px');
}
updateWheelLayout();window.addEventListener('resize',updateWheelLayout);
function status(doc){
  const complete=doc.is_completed || Number(doc.progress)>=100;
  const started=Number(doc.current_word_index)>0 || Number(doc.progress)>0 || Number(doc.total_reading_time)>0;
  return complete?'history':started?'reading':'saved';
}
const rank={reading:0,history:1,saved:2};
function refreshDisplay(){
  const doc=docs[selected], category=doc?status(doc):null;
  const label=category==='reading'?'NOW READING':category==='history'?'READING HISTORY':'SAVED TXT';
  $('txt-state').textContent=doc?label:'YOUR READING';
  $('txt-count').textContent=doc?String(selected+1).padStart(2,'0')+' / '+String(docs.length).padStart(2,'0'):'— / —';
  $('txt-title').textContent=doc?doc.title||'Untitled TXT':({loading:'Loading your TXTs…',signedout:'Sign in to your library.',empty:'Your library is quiet.',error:'Could not load your TXTs.'}[libraryState]||'Your library is quiet.');
  const percent=doc?Math.min(100,Math.max(0,Math.round(Number(doc.progress)||0))):0;
  $('txt-detail').textContent=doc?(category==='history'?'COMPLETED':category==='reading'?percent+'% READ · RESUME':'READY TO READ'):({loading:'CONNECTING TO YOUR LIBRARY',signedout:'PRESS CENTRE TO SIGN IN',empty:'PRESS CENTRE TO OPEN YOUR LIBRARY',error:'PRESS CENTRE TO RETRY'}[libraryState]||'');
  center.disabled=libraryState==='loading';
  center.setAttribute('aria-label',doc?'Open '+(doc.title||'selected TXT'):libraryState==='signedout'?'Sign in to your KiN-TXT account':libraryState==='error'?'Retry loading your TXTs':'Open your library');
  $('txt-prev').disabled=$('txt-next').disabled=docs.length<2;
}
function soundLabel(){
  $('sound-toggle').textContent=soundOn?'SOUND ON':'SOUND OFF';
  $('sound-toggle').setAttribute('aria-label',soundOn?'Mute wheel sound':'Enable wheel sound');
  $('sound-toggle').setAttribute('aria-pressed',String(soundOn));
}
soundLabel();refreshDisplay();
function unlockAudio(){
  if(!soundOn)return;
  try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!audio)audio=new AC();if(audio.state==='suspended')audio.resume().catch(()=>{});}catch{}
}
// A short, dry felt-and-film-transport click. No notes, melodies or samples.
function clickSound(isSelect=false,delay=0){
  if(!soundOn||!audio||audio.state!=='running')return;
  try{
    const when=audio.currentTime+delay, duration=isSelect?.065:.038;
    const b=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate),samples=b.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i/(samples.length*.15));
    const src=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    src.buffer=b;filter.type='bandpass';filter.frequency.value=isSelect?580:1050;filter.Q.value=.75;
    gain.gain.value=isSelect?.20:.12;src.connect(filter).connect(gain).connect(audio.destination);src.start(when);
  }catch{}
}
function step(direction,delay=0){
  if(docs.length)selected=(selected+direction+docs.length)%docs.length;
  refreshDisplay();clickSound(false,delay);
}
function discreteTurn(direction){unlockAudio();wheelAngle+=direction*DETENT;step(direction)}
$('txt-prev').onclick=()=>discreteTurn(-1);$('txt-next').onclick=()=>discreteTurn(1);
$('sound-toggle').onclick=()=>{soundOn=!soundOn;try{localStorage.setItem('cinema-wheel-sound',soundOn?'on':'off')}catch{}soundLabel();if(soundOn){unlockAudio();clickSound()}};
function selectTXT(){
  const doc=docs[selected];unlockAudio();clickSound(true);
  if(doc)location.assign('/home?read='+encodeURIComponent(doc.id));
  else if(libraryState==='signedout')location.assign('/login?returnTo=cinema');
  else if(libraryState==='error')loadSession();
  else if(libraryState==='empty')location.assign('/home');
}
center.onclick=selectTXT;
dial.addEventListener('keydown',e=>{
  if(e.target===center)return;
  if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();discreteTurn(e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1)}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();selectTXT()}
});
async function loadLibrary(session){
  const version=++queryVersion, user=session?.user, previousId=accountId===user?.id?docs[selected]?.id:null;
  if(accountId!==user?.id){docs=[];selected=0}
  accountId=user?.id||null;
  if(!user){docs=[];selected=0;libraryState='signedout';refreshDisplay();return}
  libraryState='loading';refreshDisplay();
  try{
    const {data,error}=await supabase.from('documents').select('id,title,progress,current_word_index,word_count,is_completed,total_reading_time,updated_at').eq('user_id',user.id).order('updated_at',{ascending:false}).limit(100);
    if(version!==queryVersion)return;
    if(error)throw error;
    docs=(data||[]).sort((a,b)=>rank[status(a)]-rank[status(b)]);
    selected=Math.max(0,docs.findIndex(doc=>doc.id===previousId));
    libraryState=docs.length?'ready':'empty';
  }catch{if(version!==queryVersion)return;docs=[];selected=0;libraryState='error'}
  refreshDisplay();
}
async function loadSession(){
  try{const {data,error}=await supabase.auth.getSession();if(error)throw error;await loadLibrary(data.session)}
  catch{docs=[];selected=0;libraryState='error';refreshDisplay()}
}
supabase.auth.onAuthStateChange((event,session)=>{
  // Leave the auth callback before querying PostgREST (the SDK holds an auth lock).
  if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))setTimeout(()=>loadLibrary(session),0);
});
window.addEventListener('pageshow',e=>{if(e.persisted)loadSession()});
function syncReadControls(){
  const active=current===0&&!opened;
  stage.classList.toggle('read-active',current===0);
  readControls.classList.toggle('active',active);
  readControls.inert=!active;
  readControls.setAttribute('aria-hidden',String(!active));
  $('hint').textContent=current===0?'SWIPE OUTSIDE THE WHEEL TO CHANGE CHAPTER':'MOVE THROUGH THE WORDS';
}
function choose(n){current=Math.max(0,Math.min(3,n));target=current;$('chapter').textContent=roman[current]+' — IV';$('prev').disabled=current===0;$('next').disabled=current===3;syncReadControls()}
function art(n,w,h,a){g.save();g.globalAlpha=a;let s=Math.min(w,h)/390;if(n===0){const l=layout(w,h);g.translate(l.x,l.y);s=l.r/(32+64*3.8)}else{g.translate(w*.69+px*20,h*.48+py*20)}g.scale(s,s);g.strokeStyle='#dedcd5';g.fillStyle='#dedcd5';g.lineWidth=.7;let seed=day%11;if(n===0){g.rotate(-.35+wheelAngle);for(let i=0;i<65;i++){let r=32+i*3.8;g.beginPath();g.arc(0,0,r,Math.PI*.1+Math.sin(i*.12+seed)*.6,Math.PI*1.85);g.stroke()}g.beginPath();g.arc(0,0,20,0,7);g.fill()}if(n===1){for(let i=0;i<29;i++){g.save();g.rotate(-.75+i*.05+px*.1);g.strokeRect(-90+i*2,-230+i*3,180-i*4,460-i*6);g.restore()}}if(n===2){g.rotate(-.3);g.beginPath();g.arc(0,0,177,0,7);g.stroke();for(let i=-7;i<=7;i++){let yy=i*23;g.beginPath();g.ellipse(0,yy,Math.sqrt(177*177-yy*yy),12+Math.abs(py)*6,0,0,7);g.stroke();g.beginPath();g.ellipse(0,0,Math.max(2,177*Math.abs(Math.cos(i*.19+px*.3))),177,0,0,7);g.stroke()}g.beginPath();g.arc(65+px*40,-58+py*30,5,0,7);g.fill()}if(n===3){for(let i=0;i<20;i++)for(let j=0;j<20;j++){let x=(i-9.5)*18,y=(j-9.5)*18;g.save();g.translate(x,y);g.rotate(Math.hypot(x-px*70,y-py*70)*.013+seed*.1);g.fillRect(-7,-.7,14,1.4);g.restore()}}g.restore()}
function frame(){let w=innerWidth,h=innerHeight,d=Math.min(devicePixelRatio,2);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);pos=reduced?target:pos+(target-pos)*.075;px+=(tx-px)*.06;py+=(ty-py)*.06;scenes.forEach((e,i)=>{let q=i-pos,a=Math.max(0,1-Math.abs(q));e.style.transform='translate3d('+q*w*.82+'px,0,0)';e.style.opacity=a;e.inert=Math.abs(q)>.45;e.querySelector('button').style.transform='translate('+px*5+'px,'+py*3+'px)';if(a>0){g.save();g.translate(q*w*.55,0);art(i,w,h,a*(i===0?.83:.58));g.restore()}});requestAnimationFrame(frame)}frame();choose(0);
function angular(x,y,l){return Math.atan2(y-l.y,x-l.x)}
stage.addEventListener('pointerdown',e=>{
  if(opened||!e.isPrimary||e.button!==0||e.target.closest('.brand,.edge,.panel,#txt-display,#dial-center'))return;
  const l=layout(),distance=Math.hypot(e.clientX-l.x,e.clientY-l.y);
  if(current===0&&distance<=l.r+5){
    // An annular gesture owns its pointer even when it exits the circle.
    wheelGesture={id:e.pointerId,last:angular(e.clientX,e.clientY,l),carry:0};
    dial.classList.add('turning');unlockAudio();stage.setPointerCapture(e.pointerId);e.preventDefault();return;
  }
  swipeGesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};dx=0;
});
stage.addEventListener('pointermove',e=>{
  if(opened)return;
  if(wheelGesture?.id===e.pointerId){
    const l=layout(),dist=Math.hypot(e.clientX-l.x,e.clientY-l.y);
    if(dist<20){wheelGesture.last=null;return}
    const angle=angular(e.clientX,e.clientY,l);
    if(wheelGesture.last===null){wheelGesture.last=angle;return}
    let change=angle-wheelGesture.last;
    if(change>Math.PI)change-=2*Math.PI;
    if(change<-Math.PI)change+=2*Math.PI;
    wheelGesture.last=angle;wheelAngle+=change;wheelGesture.carry+=change;
    let batch=0;
    while(Math.abs(wheelGesture.carry)>=DETENT&&batch<8){const direction=Math.sign(wheelGesture.carry);wheelGesture.carry-=DETENT*direction;step(direction,Math.min(batch,4)*.013);batch++}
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
  if(wheelGesture?.id===e.pointerId){wheelGesture=null;dial.classList.remove('turning');return}
  if(swipeGesture?.id===e.pointerId){
    const moved=swipeGesture.moved;swipeGesture=null;
    choose(current+(!cancel&&moved&&Math.abs(dx)>45?(dx<0?1:-1):0));
    setTimeout(()=>dx=0,100);
  }
}
stage.addEventListener('pointerup',e=>endPointer(e));
stage.addEventListener('pointercancel',e=>endPointer(e,true));
stage.addEventListener('lostpointercapture',e=>endPointer(e,true));
$('prev').onclick=()=>choose(current-1);$('next').onclick=()=>choose(current+1);document.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(!opened&&!e.target.closest('#read-controls')&&e.key==='ArrowRight')choose(current+1);if(!opened&&!e.target.closest('#read-controls')&&e.key==='ArrowLeft')choose(current-1)});
const sections=[[['Continue reading','Your reading history','/home']],[['Ebooks','Explore the library','/home'],['Independent voices','Original writing','/submissions']],[['Global voices','News and perspectives','/home']],[['My TXTs','Saved texts and imports','/home']]];
function open(i){opened=true;syncReadControls();$('pt').textContent=i<0?'Index.':titles[i].replace('<br>','');$('items').replaceChildren();let items=i<0?[['Reading space','','/home'],['KiN-Creator','','/submissions'],['Reading guides','','/blog'],['Subscription','','/pricing'],['Support','','/support']]:i===0?(docs.length?docs.map(doc=>[doc.title||'Untitled TXT',status(doc)==='history'?'Reading history · completed':status(doc)==='reading'?'Continue reading · '+(Number(doc.progress)||0)+'%':'Saved TXT','/home?read='+encodeURIComponent(doc.id)]):libraryState==='signedout'?[['Sign in','Your own KiN-TXT library','/login?returnTo=cinema']]:sections[i]):sections[i];items.forEach(([t,s,u])=>{let a=document.createElement('a');a.href=u;a.textContent=t;if(s){let sm=document.createElement('small');sm.textContent=s;a.append(sm)}$('items').append(a)});if(i<0){let b=document.createElement('button');b.className='setting';b.textContent=tilt?'Motion on':'Enable spatial motion';b.onclick=async()=>{try{if(reduced||!window.DeviceOrientationEvent)throw Error();if(!tilt&&typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted')throw Error();tilt=!tilt;b.textContent=tilt?'Motion on':'Motion off'}catch{b.textContent='Touch motion available'}};$('items').append(b)}$('panel').inert=false;$('panel').setAttribute('aria-hidden','false');$('panel').classList.add('open');$('brand').setAttribute('aria-expanded','true');$('back').focus()}
function close(){opened=false;syncReadControls();$('panel').classList.remove('open');$('panel').inert=true;$('panel').setAttribute('aria-hidden','true');$('brand').setAttribute('aria-expanded','false');$('brand').focus()}$('brand').onclick=()=>opened?close():open(-1);$('back').onclick=close;window.addEventListener('deviceorientation',e=>{if(tilt&&!reduced&&e.gamma!=null){tx=Math.max(-1,Math.min(1,e.gamma/30));ty=Math.max(-1,Math.min(1,(e.beta-45)/40))}});
