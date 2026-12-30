export function createAddTab({ root, field, send, protocol, reduced }) {
  const $=id=>document.getElementById(id);
  const controls=$("add-controls"), methods=$("add-methods"), form=$("add-form");
  const file=$("add-file"), url=$("add-url"), paste=$("add-paste"), message=$("add-status"), done=$("add-done");
  const recent=$("add-recent"), title=$("add-draft-title"), count=$("add-draft-count");
  let mode="", requestId="", currentDraft=null, drafts=[], open=false;
  const layout = new ResizeObserver(() => { if (!controls.hidden) root.style.setProperty("--add-controls-height", controls.getBoundingClientRect().height+"px"); });
  layout.observe(controls);
  const emit=(type,value={})=>send({protocol,type,...value});
  function refreshRecent() {
    const latest=drafts[0]; recent.hidden=!latest;
    if(latest){title.textContent=latest.title;count.textContent=latest.words.toLocaleString()+" WORDS · PREVIEW";recent.dataset.id=latest.id;}
  }
  function cancel() {
    if(requestId)emit("import-cancel");
    requestId=""; form.removeAttribute("aria-busy"); field.status("idle");
    for(const el of [file,url,paste,$("add-submit")])el.disabled=false;
  }
  function choose(next) {
    cancel();mode=next;field.select(next);controls.dataset.mode=next;currentDraft=null;
    message.textContent="";done.hidden=true;form.hidden=!next;
    for(const button of methods.querySelectorAll("button"))button.setAttribute("aria-pressed",String(button.dataset.mode===next));
    for(const panel of form.querySelectorAll("[data-pane]"))panel.hidden=panel.dataset.pane!==next;
    $("add-submit").hidden=next==="file"||!next;
    $("add-heading").textContent=next==="file"?"CHOOSE YOUR FILE":next==="url"?"ENTER A PUBLIC LINK":"PASTE YOUR TEXT";
    $("add-submit").textContent=next==="url"?"FETCH TXT":"ADD TXT";
    recent.hidden=!!next||!drafts.length;
    if(!next)refreshRecent();
  }
  function enter(){open=true;controls.hidden=false;field.enter();choose("");}
  function leave(){open=false;cancel();controls.hidden=true;field.leave();choose("");file.value="";url.value="";paste.value="";}
  function submit(input){
    if(requestId)return;
    requestId=crypto.randomUUID();
    form.setAttribute("aria-busy","true");
    for(const el of [file,url,paste,$("add-submit")])el.disabled=true;
    done.hidden=true;message.textContent=mode==="url"?"Finding the readable words…":"Gathering the words…";
    message.dataset.phase="loading";field.status("loading");
    emit("import-submit",{requestId,input});
  }
  for(const button of methods.querySelectorAll("button"))button.onclick=()=>choose(button.dataset.mode===mode?"":button.dataset.mode);
  $("add-dismiss").onclick=()=>choose("");
  file.onchange=()=>{if(file.files?.[0])submit({mode:"file",file:file.files[0]});file.value="";};
  // Form submission is intercepted; no navigation or network from this iframe.
  $("add-submit").onclick=()=>{
    if(mode==="url"){if(!url.value.trim()){message.textContent="Enter a webpage address.";return}submit({mode:"url",url:url.value})}
    else if(mode==="paste"){if(!paste.value.trim()){message.textContent="Paste some text first.";return}submit({mode:"paste",text:paste.value})}
  };
  url.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("add-submit").click()}});
  $("add-drop").addEventListener("dragover", e=>{e.preventDefault();$("add-drop").dataset.drag="true"});
  $("add-drop").addEventListener("dragleave",()=>delete $("add-drop").dataset.drag);
  $("add-drop").addEventListener("drop",e=>{e.preventDefault();delete $("add-drop").dataset.drag;if(e.dataTransfer.files?.[0])submit({mode:"file",file:e.dataTransfer.files[0]})});
  $("add-read").onclick=()=>{if(currentDraft)emit("import-open",{id:currentDraft})};
  recent.onclick=()=>{if(recent.dataset.id)emit("import-open",{id:recent.dataset.id})};
  function receive(data){
    if(data.type==="import-drafts"){drafts=Array.isArray(data.items)?data.items:[];if(!mode)refreshRecent();return}
    if(data.type==="import-return"){if(open){field.enter();choose("")}return}
    if(data.type!=="import-result"||data.requestId!==requestId)return;
    cancel();message.dataset.phase=data.phase;
    if(data.phase==="ready"){
      currentDraft=data.id;field.status("ready");
      message.textContent=data.title+" · "+Number(data.words).toLocaleString()+" words";
      done.hidden=false;
    }else{
      field.status("error");message.textContent=data.message||"The import couldn’t be completed.";
    }
  }
  return {enter,leave,receive,focus:()=>methods.querySelector("button").focus(),active:()=>open,closeForm:()=>choose("")};
}
