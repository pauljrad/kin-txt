// Each composition is keyed to the real ebook ID, not its place on the shelf.
// Flat process ink, ruled margins and block geometry: a single print edition.
const editions = {
  paper: ['#ede1c5','#211e18','#9f3429','#64543d'],
  red:   ['#8f3028','#fff1ce','#eeb46e','#281d1a'],
  night: ['#202423','#f2e7cb','#bd843c','#738580'],
  teal:  ['#234b49','#f3e9cd','#b8aa76','#769e90'],
  plum:  ['#4a303e','#f5e8cc','#d59672','#a36571'],
  sand:  ['#dfba80','#211a16','#922e24','#6e5038'],
};
const p = (d,f='i') => `<path d="${d}" fill="var(--${f})"/>`;
const l = (d,f='i',w=1.4) => `<path d="${d}" fill="none" stroke="var(--${f})" stroke-width="${w}"/>`;
const c = (x,y,r,f='i') => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--${f})"/>`;
const ring = (x,y,r,f='i',w=1.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="var(--${f})" stroke-width="${w}"/>`;
const b = (x,y,w,h,f='i') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--${f})"/>`;
const seq = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
const designs = {
  // Opposing profiles, with one shape cut into the other.
  'jekyll-hyde': ['paper', p('M0 5H82L61 53L87 92H0Z')+p('M140 0H75L97 45L73 100H140Z','a')+p('M59 26L88 53L65 77Z','paper')+l('M42 0L96 100','m')],
  // Impact rings and the burn of an arrival.
  'war-of-worlds': ['red', p('M0 0L94 58L0 81Z','m')+c(94,57,27,'a')+seq(4,i=>ring(94,57,32+i*8))+p('M79 17L94 59L113 15Z')],
  // Opposed weather fronts on the moor.
  'wuthering-heights': ['teal',seq(6,i=>l(`M-4 ${30+i*10}L48 ${8+i*10}L89 ${50+i*10}L142 ${19+i*10}`,i===2?'a':'i',i===2?5:1.6))+c(107,20,11,'a')],
  // An eclipse cut by oblique bands of shadow.
  'dracula': ['night',c(81,48,41,'a')+c(100,36,37,'paper')+p('M0 100L87 13L52 100Z','i')+p('M83 100L129 21L117 100Z','m')+l('M12 16L60 16M12 23H47','m')],
  'dorian-gray': ['plum',p('M49 2H119V94H49Z','m')+l('M20 8H101V88H20Z','a',4)+c(60,44,24)+p('M61 20L95 54L56 78L65 55L46 39Z','paper')+l('M40 89L102 10','a')],
  'dubliners': ['paper',seq(11,i=>b(3+i*13,23+(i*17)%52,8,77-(i*17)%52,i===5?'a':'i'))+l('M0 83H140M0 91H140','a')],
  'notes-underground': ['night',seq(8,i=>l(`M${i*7} ${i*5}H${140-i*7}L${106-i*3} ${100-i*4}H${34+i*3}Z`,i===6?'a':'m',i===6?3:1.2))+b(63,43,15,16)],
  'tale-two-cities': ['paper',seq(6,i=>b(9+i*7,49-i*7,5,51+i*7))+seq(6,i=>b(88+i*7,i*7+6,5,94-i*7,'a'))+l('M69 0V100','m',1)+p('M58 57L81 43V57Z','a')],
  'sherlock-holmes': ['night',seq(5,i=>l(`M4 ${16+i*13}H135`,'m'))+p('M0 99L94 18L140 42L35 100Z','a')+c(96,40,26)+c(96,40,19,'paper')+c(102,39,8,'m')],
  'jungle-book': ['teal',seq(8,i=>p(`M${i*20-25} 0L${i*20+18} 0L${i*13+29} 100Z`,i%3===1?'a':'m'))+l('M0 86L57 41L125 72L140 53','i',4)],
  'treasure-island': ['sand',p('M0 69L36 59L56 66L91 41L140 55V100H0Z','m')+seq(4,i=>l(`M0 ${17+i*8}L27 ${5+i*8}L140 ${28+i*8}`,'i'))+l('M72 52L96 82M97 51L72 82','a',6)],
  'call-wild': ['night',p('M0 100L22 33L59 78L103 5L140 74V100Z')+p('M82 100L103 5L117 65L140 74V100Z','m')+c(34,18,12,'a')+l('M7 95L34 56L56 84','paper')],
  'heart-darkness': ['sand',p('M8 100C18 49 122 79 120 48S93 32 113 0H141V100Z','i')+p('M0 74C39 39 98 62 100 37S97 14 104 0H0Z','a')+l('M9 89C39 54 101 73 110 47S99 18 115 0','paper',3)],
  'time-machine': ['teal',seq(9,i=>ring(75+i*.5,50,10+i*6,i%3===1?'a':'i',i%3===1?3:1.2))+p('M69 53L127 0H140V18Z','paper')+c(69,53,5,'a')],
  'carmilla': ['plum',p('M24 100V26L70 0L116 26V100Z','a')+p('M36 100V33L70 12L104 33V100Z','paper')+p('M70 26L101 66L70 97L39 66Z','i')+p('M70 44L82 60L70 86L58 60Z','m')],
  'turn-screw': ['paper',seq(7,i=>l(`M${12+i*7} ${7+i*6}H${128-i*7}V${94-i*6}H${18+i*7}V${13+i*6}`,i===4?'a':'i',i===4?4:2))+b(65,48,10,10,'a')],
  'the-gambler': ['red',p('M0 26L40 2L96 28L55 55Z','i')+p('M46 64L85 34L140 64L96 100Z','a')+seq(5,i=>c(25+i*11,27+(i%2)*8,3,'paper'))+c(95,68,9,'m')+l('M0 82L34 64M91 9L140 30')],
  'candide': ['sand',p('M0 0H23L92 90L87 100Z','a')+p('M140 0H117L55 90L60 100Z','i')+seq(5,i=>c(60+(i%2)*20,13+i*17,5+i*.8,i%2?'i':'a'))],
  'white-fang': ['teal',p('M15 0L52 100L64 0Z')+p('M56 0L92 100L104 0Z')+p('M98 0L128 87L140 0Z','m')+p('M0 100L44 58L22 100ZM89 100L140 52V100Z','a')],
  'rip-van-winkle': ['sand',c(56,42,39,'a')+p('M0 76H112V100H0Z')+seq(6,i=>b(15+i*20,48+i*3,12,5,'paper'))+l('M84 87L140 78','m',6)],
  'sleepy-hollow': ['night',c(99,37,32,'a')+p('M0 62L66 55L104 100H0Z','m')+p('M0 22L93 59L0 44Z')+p('M110 0L95 59L127 0Z','paper')+l('M81 100L94 68L127 54','i',3)],
  'bartleby': ['paper',seq(6,i=>l(`M8 ${12+i*14}H104`,'m',1))+b(22,33,61,21,'i')+b(49,66,73,9,'a')+b(105,3,16,97,'paper')+l('M120 0V100','a',2)],
  'house-usher': ['plum',p('M4 96V36L32 10L55 33L66 30L58 97Z','i')+p('M75 98L83 52L74 36L109 40L127 17L140 37V98Z','m')+l('M71 0L62 35L79 48L63 74L69 100','a',4)+l('M0 94H140','paper',1)],
  'thirty-nine-steps': ['night',seq(8,i=>b(i*18,88-i*10,16,12+i*10,i%3===1?'a':'i'))+l('M4 68L129 0','m',3)],
  'owl-creek-bridge': ['teal',p('M0 35L70 15L140 35V47L70 30L0 47Z')+l('M69 24V70','a',4)+c(69,78,5,'a')+seq(4,i=>l(`M${i*9} ${80+i*6}Q70 ${63+i*8} ${140-i*9} ${80+i*6}`,'m',1.7))],
  'beasts-and-super-beasts': ['red',seq(7,i=>p(`M${i*23-15} 0L${i*23+16} 35L${i*23-15} 69Z`,i%2?'m':'i'))+seq(6,i=>p(`M${i*25} 100L${i*25+16} 46L${i*25-10} 60Z`,i%2?'i':'a'))],
  'bliss': ['plum',c(76,47,33,'a')+seq(8,i=>l(`M76 47L${76+Math.round(58*Math.cos(i*Math.PI/4))} ${47+Math.round(48*Math.sin(i*Math.PI/4))}`,i%2?'i':'m',i%2?1.4:3))+c(76,47,12,'paper')+c(100,34,8,'i')],
  'the-awakening': ['teal',p('M0 35Q39 19 70 37T140 33V100H0Z','m')+c(44,39,26,'a')+seq(6,i=>l(`M0 ${48+i*9}Q37 ${36+i*9} 73 ${51+i*9}T140 ${46+i*9}`,i===1?'a':'i',i===1?3:1.55))],
  'the-garden-party': ['sand',p('M0 0H140V25H0Z','i')+seq(7,i=>p(`M${i*20} 25H${i*20+20}L${i*20+10} ${i%2?48:60}Z`,i%2?'m':'a'))+c(108,74,18,'a')+l('M14 76H77M14 85H62M14 93H50','i',2)],
  'gift-of-the-magi': ['red',p('M-8 62L97 0H129L18 100H-8Z','a')+p('M33 0L140 76V100H119L6 0Z')+p('M67 55L61 26L25 24L31 46L66 56L101 51L111 22L86 24Z','m')+l('M0 91L140 24','paper')],
  'the-great-god-pan': ['paper',p('M0 100L70 0L140 100Z','a')+p('M24 100L70 22L116 100Z','i')+c(70,61,20,'paper')+p('M62 84L70 29L81 84Z','i')+l('M6 69H50M91 69H134','m',2)],
  'the-invisible-man': ['night',seq(9,i=>{const y=8+i*10, gap=[9,18,30,34,25,20,27,33,38][i];return l(`M0 ${y}H${71-gap}M${71+gap} ${y}H140`,i%3===0?'a':'i',i%3===0?4:2);})+l('M65 37H77','m',1)],
  'the-monkeys-paw': ['red',p('M42 100L48 71L8 48L17 35L51 51L27 17L40 10L63 44L61 5L75 5L83 48L101 16L114 24L104 59L133 46L139 60L99 86L96 100Z','m')+p('M51 100L68 52L101 74L85 100Z','a')+l('M12 84H43M110 84H136','i',2)],
  'the-willows': ['teal',seq(7,i=>l(`M${i*21-16} 0C${i*16-23} 37 ${i*14+75} 53 ${i*19+25} 100`,i===3?'a':i%2?'m':'i',i===3?5:2.2))+c(27,72,9,'a')],
  'works-of-poe': ['plum',b(10,13,120,74,'paper')+p('M13 52L62 10L75 36L124 22L86 57L95 92L61 61L17 86Z','i')+ring(72,51,37,'a',2)+c(76,48,7,'a')],
};
export function coverFor(id, button) {
  const design=Object.hasOwn(designs,id)?designs[id]:null;
  const [tone,draw] = design || ['paper',l('M0 100L140 0','a',4)+ring(70,50,30)];
  const [paper, ink, accent, muted] = editions[tone];
  for(const [name,value] of Object.entries({paper,i:ink,a:accent,m:muted}))button.style.setProperty('--'+name,value);
  const template=document.createElement('template');
  // Markup includes only the static geometry above, never catalogue data.
  template.innerHTML=`<svg class="sleeve-art" aria-hidden="true" focusable="false" viewBox="0 0 140 100" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${draw}</svg>`;
  return template.content.firstElementChild;
}
