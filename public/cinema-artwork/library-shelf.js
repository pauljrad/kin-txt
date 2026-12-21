import { coverFor } from "./library-covers.js";

// The archive sleeves are a visual browsing surface, not a second catalogue.
export function createLibraryShelf({ root, reduced, onOpen, onIndex }) {
  const deck = root.querySelector("#shelf-deck");
  const current = root.querySelector("#shelf-position");
  const open = root.querySelector("#shelf-open");
  const status = root.querySelector("#shelf-status");
  const previous = root.querySelector("#shelf-prev");
  const next = root.querySelector("#shelf-next");
  const indexButton = root.querySelector("#shelf-index");
  let books = [], sleeves = [], selected = 0, position = 0;
  let active = false, drag = null, entered = 0, handle = 0, loading = false;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = t => { const u=clamp(t,0,1);return u*u*(3-2*u); };
  const number = i => String(i).padStart(2, "0");
  const noise = i => ((i * 7) % 17) / 17;
  const key = value => value.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"");
  const sortTitle = title => key(title).replace(/^(the|an|a) /,"");
  function dot(label, css, value) {
    const node=document.createElement(label);node.className=css;node.textContent=value;return node;
  }
  function receive(items) {
    if(!Array.isArray(items))return;
    const prior=books[selected]?.id;
    books=items.filter(item=>item && typeof item.id==="string" && typeof item.title==="string" && typeof item.author==="string");
    selected=Math.max(0,books.findIndex(book=>book.id===prior));
    position=selected;
    deck.replaceChildren();
    sleeves=books.map((book,i)=>{
      const button=dot("button","archive-sleeve","");
      button.type="button";button.dataset.bookId=book.id;button.dataset.slot=String(i);
      button.setAttribute("aria-label",book.title+" by "+book.author);
      const stamp=dot("span","sleeve-stamp","KiN-TXT");
      const serial=dot("span","sleeve-serial",number(i+1));
      const credit=dot("span","sleeve-credit","");
      const cap=dot("strong","sleeve-title",book.title);
      const by=dot("span","sleeve-author",book.author);
      button.dataset.longTitle=String(book.title.length>23);
      credit.append(cap,by);
      button.append(stamp,serial,coverFor(book.id,button),credit);deck.append(button);
      return button;
    });
    sync();kick();
  }
  function sync() {
    root.dataset.bookCount=String(books.length);
    const book=books[selected];
    if(book)current.textContent=number(selected+1)+" / "+number(books.length);
    else current.textContent="NO TITLES";
    open.disabled=loading||!book;
    previous.disabled=!book||selected===0;next.disabled=!book||selected===books.length-1;
    indexButton.disabled=!book;
    for(let i=0;i<sleeves.length;i++){
      const chosen=i===selected;
      sleeves[i].dataset.selected=String(chosen);
      sleeves[i].tabIndex=chosen?0:-1;
      sleeves[i].setAttribute("aria-current",String(chosen));
    }
  }
  function settle(i){
    selected=clamp(i,0,Math.max(0,books.length-1));
    if(reduced)position=selected;
    sync();kick();
  }
  function kick(){if(active&&!handle)handle=requestAnimationFrame(paint);}
  function paint(t){
    handle=0;
    if(!active)return;
    if(!drag||!drag.moved){
      position=reduced?selected:position+(selected-position)*.18;
      if(Math.abs(position-selected)<.002)position=selected;
    }
    const width=deck.clientWidth;
    const height=deck.clientHeight;
    const spread=Math.max(43,Math.min(84,width*.174));
    const sleeveWidth=Math.min(184,width*.43);
    for(let i=0;i<sleeves.length;i++){
      const node=sleeves[i], delta=i-position, distance=Math.abs(delta);
      if(distance>4.3){node.hidden=true;continue}
      node.hidden=false;
      const f=reduced?1:ease((t-entered-Math.min(distance,3)*68)/780);
      const sign=Math.sign(delta);
      const travel=sign*spread*(.82*distance+.13*distance*distance);
      const yaw=sign*Math.min(67,34*distance);
      const sway=sign*Math.min(13,4.8*distance)*(1-f);
      const px=travel*(.12+.88*f);
      const py=clamp(distance,0,4)*5+ (1-f)*(40+noise(i)*15);
      const z=-44*distance-70*(1-f);
      node.style.width=sleeveWidth+"px";
      node.style.height=Math.min(222,height*.92)+"px";
      node.style.transform=`translate(-50%, -50%) translate3d(${px}px,${py}px,${z}px) rotateY(${yaw*f+sign*80*(1-f)}deg) rotateZ(${sign*5*distance*f+sway}deg)`;
      node.style.zIndex=String(20-Math.round(distance*4));
      node.style.opacity=String((1-clamp(distance-2.6,0,1))*(.32+.68*f));
      node.style.pointerEvents=distance<2.55?"auto":"none";
    }
    if(drag||Math.abs(position-selected)>.001||(!reduced&&t-entered<1120))kick();
  }
  function enter(){
    active=true;root.hidden=false;entered=performance.now();position=selected;
    root.classList.remove("shelf-enter");
    if(!reduced){void root.offsetWidth;root.classList.add("shelf-enter")}
    sync();kick();
  }
  function leave(){
    active=false;drag=null;root.hidden=true;
    root.classList.remove("shelf-enter");if(handle){cancelAnimationFrame(handle);handle=0}
  }
  function openBook(){
    if(loading||!books[selected])return;
    loading=true;status.textContent="Opening ebook…";sync();onOpen(books[selected].id);
  }
  function result(phase){
    loading=false;
    status.textContent=phase==="error"?"Couldn’t open the ebook. Tap Read to retry.":"";
    sync();
  }
  const stop=e=>e.stopPropagation();
  for(const a of [open,previous,next,indexButton]){
    for(const type of ["pointerdown","pointerup","pointermove","pointercancel"])a.addEventListener(type,stop);
  }
  previous.onclick=()=>settle(selected-1);
  next.onclick=()=>settle(selected+1);
  open.onclick=openBook;
  indexButton.onclick=onIndex;
  deck.addEventListener("pointerdown",e=>{
    if(e.button!==0||!e.isPrimary||!books.length)return;
    e.stopPropagation();
    const id=e.target.closest("button")?.dataset.slot;
    drag={id:e.pointerId,start:e.clientX,base:position,moved:false,slot:id===undefined?null:Number(id)};
  });
  deck.addEventListener("pointermove",e=>{
    if(drag?.id!==e.pointerId)return;
    e.stopPropagation();
    const delta=e.clientX-drag.start;
    if(!drag.moved&&Math.abs(delta)>7){drag.moved=true;deck.setPointerCapture(e.pointerId);}
    if(drag.moved){
      const aim=clamp(drag.base-delta/Math.max(39,deck.clientWidth*.15),0,books.length-1);
      position=reduced?Math.round(aim):aim;kick();
    }
  });
  deck.addEventListener("pointerup",e=>{
    if(drag?.id!==e.pointerId)return;
    e.stopPropagation();const d=drag;drag=null;
    if(d.moved)settle(Math.round(position));
    else if(d.slot===selected)openBook();
    else if(d.slot!==null)settle(d.slot);
  });
  deck.addEventListener("pointercancel",e=>{
    if(drag?.id!==e.pointerId)return;
    e.stopPropagation();drag=null;settle(selected);
  });
  deck.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight","Home","End","Enter"," "].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    if(e.key==="Enter"||e.key===" "){openBook();return}
    const index=e.key==="Home"?0:e.key==="End"?books.length-1:selected+(e.key==="ArrowRight"?1:-1);
    settle(index);sleeves[selected]?.focus({preventScroll:true});
  });
  window.addEventListener("resize",kick);
  function renderIndex(holder, choose) {
    const input=document.createElement("input");
    input.className="archive-search";input.type="search";input.placeholder="Find a title or author";
    input.setAttribute("aria-label","Find an ebook by title or author");
    const results=dot("div","archive-index","");
    holder.append(input,results);
    const ordered=[...books].sort((a,b)=>sortTitle(a.title).localeCompare(sortTitle(b.title)));
    function fill(){
      const query=key(input.value.trim());results.replaceChildren();
      const found=ordered.filter(book=>key(book.title+" "+book.author).includes(query));
      if(!found.length){results.append(dot("p","archive-no-results","No matching ebooks."));return}
      for(const book of found){
        const entry=dot("button","archive-index-entry",book.title);
        entry.type="button";entry.append(dot("small","",book.author));
        entry.onclick=()=>{settle(books.indexOf(book));choose()};
        results.append(entry);
      }
    }
    input.addEventListener("input",fill);fill();
  }
  return { receive, enter, leave, result, renderIndex };
}
