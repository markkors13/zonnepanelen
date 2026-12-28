// Achtergrond van het paneel Zonnepanelen: Het eigen dak met de zwarte panelen in de zon; donker bij avondrood.
// Een getekende afbeelding (SVG) achter de kop en de tabbladen, die onderaan
// overloopt in de achtergrondkleur. Schuift mee met de inhoud.

const VOORVOEGSEL = "zp";
// Vanaf deze x staat het onderwerp; op een smal scherm is alleen dat deel te zien.
const FOCUS = 462;
const LICHT = {base:'#f7f1dd',sky:['#6bb8e6','#aadcf0','#fdeec4']};
const DONKER = {base:'#1a1410',sky:['#2b1b3a','#8b3f4b','#f29a4a']};

// De tekening is 1180 breed; de grond (y = 300) komt vlak boven de eerste kaart.
const BREEDTE = 1180;
const GROND = 300;
// Hoogte van de tekening die onder de tabbladen zichtbaar blijft.
const ZICHTBAAR = 240;

// -- tekenhulpjes -----------------------------------------------------------

const rep=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const seed=(i,m)=>((i*7919+i*i*131)%m);
const grad=(id,a,b,c)=>`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"></stop>${c?`<stop offset=".6" stop-color="${b}"></stop>`:''}<stop offset="1" stop-color="${c||b}"></stop></linearGradient>`;
const R=(x,y,w,h,f,r=0,e='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${e}></rect>`;
const P=(d,f,e='')=>`<path d="${d}" fill="${f}" ${e}></path>`;
const L=(d,s,w=2,e='')=>`<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${e}></path>`;
const C=(x,y,r,f,e='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}></circle>`;
const boom=(x,y,s,a,b)=>`<g transform="translate(${x} ${y}) scale(${s})">${R(-5,-50,10,50,'#5a4334',2)}${C(0,-88,40,a)}${C(-24,-66,28,a)}${C(26,-68,30,a)}${C(12,-98,24,b)}</g>`;

// -- tekening (d: donker) ---------------------------------------------------

// De zon staat rechts van het huis: aan de kant van de panelen.
function teken(d) {const sx=916,sy=d?148:122;const st=d?'#74392f':'#a9513f',sv=d?'#642f27':'#964434',dak=d?'#2b303a':'#4d5660',dl=d?'#3c434f':'#66717c',wit=d?'#d8cfc9':'#fbfbf8',gl=d?'#ffd27a':'#7f97a5',gr=d?'#2f4a33':'#4f8344',g2=d?'#3d5e40':'#6da05c';
 const LL=[[370,535],[432,632],[500,742],[568,865]],RR=[[838,745],[893,812],[952,886],[1012,968]];
 const cum=[0];for(let i=0,w=1;i<8;i++,w*=.83)cum.push(cum[i]+w);const U=cum.map(x=>x/cum[8]);
 const pt=(u,i)=>[LL[i][0]+(RR[i][0]-LL[i][0])*u,LL[i][1]+(RR[i][1]-LL[i][1])*u].map(v=>v.toFixed(1)).join(' ');
 const paneel=(r,c)=>{const q=[pt(U[c],r),pt(U[c+1],r),pt(U[c+1],r+1),pt(U[c],r+1)];const m1=pt(U[c]+(U[c+1]-U[c])*.35,r),m2=pt(U[c]+(U[c+1]-U[c])*.75,r),m3=pt(U[c]+(U[c+1]-U[c])*.3,r+1);
  return P('M'+q.join('L')+'Z',d?'#0e1119':'#161b24')+P('M'+m1+'L'+m2+'L'+m3+'L'+q[3]+'Z',d?'#f29a4a':'#8fc4ec',`opacity="${d?.12:.1}"`)+L('M'+q.join('L')+'Z',d?'#4a4f5e':'#5d6977',2.6)};
 const raam=(x,y,w,h)=>R(x-7,y-7,w+14,h+14,wit)+R(x,y,w,h,gl)+R(x+w/2-3,y,6,h,wit);
 return C(sx,sy,132,'#ffe08a','opacity=".18"')+C(sx,sy,92,'#ffe08a','opacity=".3"')+C(sx,sy,54,d?'#ffcf5c':'#ffc928')
 +(d?'':rep(16,i=>`<rect x="${sx-3}" y="${sy-90}" width="6" height="${i%2?16:25}" rx="3" fill="#ffc928" transform="rotate(${i*22.5} ${sx} ${sy})"></rect>`))
 +[[140,120,1],[320,170,.7],[412,104,.7]].map(([x,y,k])=>`<g transform="translate(${x} ${y}) scale(${k})" opacity="${d?.35:.9}">${P('M-60 20C-74 20 -74 -2 -56 -2C-54 -24 -22 -28 -14 -12C0 -26 26 -16 24 0C46 -4 52 20 36 20Z',d?'#ffb98a':'#fff')}</g>`).join('')
 +P('M-10 246C160 222 300 250 660 240S1000 232 1190 244V300H-10Z',d?'#4c2a35':'#9cc27a')
 +boom(1095,282,1.1,gr,g2)+boom(90,272,.9,gr,g2)
 +P('M-10 268C300 258 700 272 1190 268V540H-10Z',d?'#33231d':'#c3cf92')
 +`<g transform="translate(470 -91) scale(.39 .33)">`
 +`<clipPath id="zgev"><path d="M315 540L622 1050L625 1290H176V850Z"></path></clipPath><g clip-path="url(#zgev)">${R(90,530,540,770,st)}${rep(50,i=>L(`M90 ${545+i*15}H630`,sv,2.4))}</g>`
 +P('M622 1050L1062 1085V1290H622Z',d?'#5f2e26':'#8f4336')+rep(12,i=>L(`M622 ${1066+i*17}L1062 ${1098+i*16}`,d?'#52261f':'#7e392d',2.4))
 +P('M305 495L850 740L1105 1085L612 1045Z',dak)+rep(17,i=>{const t=(i+1)/18;return L(`M${305+307*t} ${495+550*t}L${850+255*t} ${740+345*t}`,dl,3)})
 +[0,1].map(r=>rep(8,c=>paneel(r,c))).join('')+paneel(2,0)+paneel(2,1)+paneel(2,6)+paneel(2,7)
 +P('M752 868L800 866L902 902V972L800 952Z',wit)+P('M806 884L892 910V956L806 940Z',gl)+L('M832 890V946M868 902V952',wit,6)+P('M722 850L795 834L930 878V902L798 864L728 874Z',wit)+P('M728 874L798 864L930 902V910L798 874L734 882Z','#000','opacity=".3"')
 +L('M305 497L850 742',dl,11)+L('M302 500L156 862',dak,17)
 +L('M308 528L612 1044',wit,28)+L('M306 528L170 862',wit,24)
 +P('M606 1040L1106 1080V1104L606 1066Z',wit)
 +raam(330,690,20,84)+raam(384,884,88,86)+raam(462,1112,58,150)+raam(700,1108,42,150)+raam(800,1114,36,130)+raam(994,1122,24,120)
 +[[545,1070],[590,1050],[640,1080],[570,1120],[625,1130],[660,1150],[545,1170],[600,1180]].map(([x,y],i)=>C(x,y,36,i%2?gr:g2)).join('')+'</g>'
 +R(496,287,710,60,gr,8)+R(496,287,710,9,g2,5)+rep(64,i=>C(504+i*11,300+seed(i+3,14),2.6,i%2?g2:(d?'#243a28':'#3f6d37')))}

function svg(donker) {
  const { base, sky } = donker ? DONKER : LICHT;
  // Randen: een strookje van de buitenkant uitgerekt, voor brede schermen.
  const rand = (id, x, naar) =>
    `<clipPath id="${id}"><rect x="${x}" y="-600" width="2" height="1400"></rect></clipPath>
     <g transform="translate(${naar} 0) scale(600 1)"><g clip-path="url(#${id})"><use href="#scene"></use></g></g>`;
  return `<svg aria-hidden="true" preserveAspectRatio="none">
    <defs>${grad("lucht", ...sky)}<linearGradient id="weg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${base}" stop-opacity="0"></stop><stop offset="1" stop-color="${base}"></stop></linearGradient></defs>
    ${rand("links", 0, -1199)}${rand("rechts", BREEDTE - 2, BREEDTE - 1 - (BREEDTE - 2) * 600)}
    <mask id="midden" maskUnits="userSpaceOnUse" x="-1" y="-600" width="${BREEDTE + 2}" height="1400"><rect x="-0.5" y="-600" width="${BREEDTE + 1}" height="1400" fill="#fff"></rect></mask>
    <g mask="url(#midden)"><g id="scene">${R(-10, -600, 1200, 540, sky[0])}${R(-10, -61, 1200, 371, "url(#lucht)")}${teken(donker)}
      ${R(-10, GROND, 1200, 170, "url(#weg)")}${R(-10, 469, 1200, 331, base)}</g></g>
  </svg>`
    // Eigen voorvoegsel, zodat de id's niet botsen met die van het paneel.
    .replace(/id="/g, 'id="ag-').replace(/url\(#/g, "url(#ag-").replace(/href="#/g, 'href="#ag-');
}

const CSS = `
  :host { position: relative; background: var(--ag-basis); }
  .achtergrond { position: absolute; top: 0; left: 0; right: 0; bottom: 0; overflow: hidden; pointer-events: none; }
  .achtergrond svg { display: block; will-change: transform, opacity; }
  .kop, .tabs, .scroll { position: relative; }
  .kop { background: none; color: var(--primary-text-color); }
  .titel { font-weight: 500; }
  .tabs { background: none; border-bottom: none; }
  .tabs button, .kaart, .tegel { background: color-mix(in srgb, var(--${VOORVOEGSEL}-kaart) 94%, transparent); }
  main { padding-top: var(--ag-ruimte); }
  /* Staat op de tekening in plaats van op een kaart. */
  main > .tussenkop:first-child { color: var(--primary-text-color); }
`;

export class Achtergrond {
  // paneel: het paneel zelf, met kop, tabbladen en .scroll al in de shadow root.
  constructor(paneel) {
    this._paneel = paneel;
    const root = paneel.shadowRoot;
    this._scroll = root.querySelector(".scroll");
    const stijl = document.createElement("style");
    stijl.textContent = CSS;
    this._vak = document.createElement("div");
    this._vak.className = "achtergrond";
    root.querySelector(".kop").before(stijl, this._vak);
    this._scroll.addEventListener("scroll", () => this._schuif(), { passive: true });
    new ResizeObserver(() => this._maat()).observe(this._scroll);
  }

  zetDonker(donker) {
    if (donker === this._donker) return;
    this._donker = donker;
    this._paneel.style.setProperty("--ag-basis", (donker ? DONKER : LICHT).base);
    this._vak.innerHTML = svg(donker);
    this._svg = this._vak.firstElementChild;
    this._maat();
  }

  _maat() {
    const breedte = this._vak.clientWidth;
    const hoogte = this._vak.clientHeight;
    if (!this._svg || !breedte || !hoogte) return;
    // Telefoon: 540 van de 1180 in beeld. Heel breed: iets groter. Laag scherm
    // (telefoon liggend): kleiner, zodat de kaarten in beeld blijven.
    const schaal = Math.min(
      breedte < 540 ? breedte / 540 : Math.min(1.25, Math.max(1, breedte / 1400)),
      Math.max(0.4, hoogte / 750),
    );
    const beeld = breedte / schaal;
    const links = beeld >= BREEDTE
      ? (BREEDTE - beeld) / 2
      : FOCUS * Math.min(1, (BREEDTE - beeld) / (BREEDTE - 540));
    const ruimte = Math.round(ZICHTBAAR * schaal);
    this._ruimte = ruimte;
    const grond = this._scroll.offsetTop + ruimte - 4 * schaal;
    const totaal = grond + 170 * schaal;
    this._svg.setAttribute("width", breedte);
    this._svg.setAttribute("height", totaal);
    this._svg.setAttribute("viewBox", `${links} ${GROND - grond / schaal} ${beeld} ${totaal / schaal}`);
    this._paneel.style.setProperty("--ag-ruimte", `${ruimte}px`);
    this._schuif();
  }

  _schuif() {
    if (!this._svg) return;
    const y = Math.max(0, this._scroll.scrollTop);
    this._svg.style.transform = `translateY(${-y}px)`;
    // Vervaagt onderweg, zodat de titel en losse tekst leesbaar blijven.
    this._svg.style.opacity = Math.max(0, 1 - y / (0.6 * this._ruimte)).toFixed(3);
  }
}
