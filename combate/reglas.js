/* DoCombo · reglas y fórmulas de daño (lógica pura, compartida por la calculadora, el optimizador y el motor de combate).
   Se carga en el navegador (window.DCR) y en Node (require). */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M; else root.DCR = M;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// característica de cada elemento: neutro y tierra = fuerza, fuego = inteligencia, agua = suerte, aire = agilidad
const ELS=['str','str','int','cha','agi'];
const DMG={100:0,97:1,99:2,96:3,98:4},STEAL={95:0,92:1,94:2,91:3,93:4},PHP={89:0,86:1,88:2,85:3,87:4},BEST=2822;
const ERO={1092:1,1118:1,279:1},MARK={400:'trampa',401:'glifo',402:'glifo',1165:'glifo'},SUMM=new Set([181,1011,1008]),SHL={1020:1,1039:1};
const pBase=(eid,a,d)=>eid in PHP?a.hp:eid===1092?(d.eh||0):eid===1118?Math.floor((a.mf||0)*10/100):eid===279?(a.mf||0):null;
// Daño de un golpe (supuestos S1–S2 de INFORME.md, orden por etapas con redondeo hacia abajo en cada una):
// 1) base × (100 + característica + potencia)/100 + daños fijos (+ daños críticos)   (o un % de PV/PdV: pb)
// 2) − resistencia fija (− reducción crítica)   3) × (100 − res%)/100
// 4) × (1 + %hechizo o %arma) × (1 + %cuerpo a cuerpo o %distancia) × (1 + %finales)   5) × res. cuerpo a cuerpo/distancia y zona
function hit(roll,el,a,d,crit,melee,zs,zm,zd,pb,wpn){
  let raw;
  if(pb!=null){raw=Math.floor(roll*pb/100)}else{
    const st=Math.max(0,a[ELS[el]]);
    raw=Math.floor(roll*(100+st+a.pow)/100+a.dmg+a.el[el]+(crit?a.cdmg:0));
  }
  let rp=d.rp[el];if(d.pj)rp=Math.min(rp,50);
  let x=Math.floor(Math.max(0,raw-d.rf[el]-(crit?d.rc:0))*(100-rp)/100);
  // cada % se aplica y se redondea por separado (medido en DoPoutch: 432 ×1,15 → 496 ×1,2 → 595, no 596)
  if(pb==null){x=Math.floor(x*(100+(wpn?a.pW:a.pS))/100);x=Math.floor(x*(100+(melee?a.pM:a.pR))/100);x=Math.floor(x*(100+a.pF)/100)}
  x=Math.floor(x*(100-d.rm)/100);
  if(zs&&zd)x=Math.floor(x*(100-zs*Math.min(zd,zm))/100);
  return Math.max(0,x);
}

function avg(lo,hi,f){hi=hi||lo;if(hi<lo)hi=lo;let s=0;for(let r=lo;r<=hi;r++)s+=f(r);return s/(hi-lo+1)}
function branch(ef,a,d,crit,melee,g,zd){
  let tot=0,steal=0,ref=0,amb=false,stF=false;const parts=[];
  for(const [eid,lo,hi,val,dur,mask,,delay,tr,fco] of ef){
    // fuera del golpe directo: efectos con disparador (salvo venenos de inicio/fin de turno) y daños «solo cliente» que
    // siguen a un estado «solo cliente» (lo que hace el estado al activarse: Desprendimiento, Moneda Sonante…)
    if(eid===950&&fco)stF=true;
    if(delay||(tr&&tr!=='TB'&&tr!=='TE')||(fco&&stF))continue;const isD=eid in DMG||eid in STEAL||eid in PHP||eid===BEST||eid in ERO;if(!isD)continue;
    const m=mask.split(',');
    if(!m.includes('A')){if(m.includes('a')||m.includes('C')||amb)continue;amb=true}
    if(m.some(t=>/^E\d/.test(t)))continue;
    let el,val2;
    if(eid===BEST){let b=-1;for(let e=0;e<5;e++){const t=avg(lo,hi,r=>hit(r,e,a,d,crit,melee,g.zs,g.zm,zd,null,g.wpn));if(t>b){b=t;el=e}}val2=b}
    else{el=DMG[eid]??STEAL[eid]??PHP[eid]??0;const pb=pBase(eid,a,d);val2=avg(lo,hi,r=>hit(r,el,a,d,crit,melee,g.zs,g.zm,zd,pb,g.wpn))}
    tot+=val2;if(eid in STEAL)steal+=val2/2;if(d.ren>0)ref+=Math.min(d.ren,val2/2);
    parts.push({el,lo,hi:hi||lo,v:val2,k:eid in STEAL?'robo':eid in PHP?'% PV':eid===1092?'% PdV erosionados del objetivo':eid===1118?'% PdV erosionados propios':eid===279?'% PdV que te faltan':eid===BEST?'mejor elem.':''});
  }
  return{tot,steal,ref,parts};
}
const FX={"776":[null,"er",1,"% de erosión"],"414":["pd",null,1,"de daño de empuje"],"111":["pa",null,1,"PA"],"112":["dmg",null,1,"de daño"],"115":["cc",null,1,"% crítico"],"118":["str",null,1,"fuerza"],"119":["agi",null,1,"agilidad"],"123":["cha",null,1,"suerte"],"126":["int",null,1,"inteligencia"],"138":["pow",null,1,"potencia (daños generales)"],"145":["dmg",null,-1,"de daño"],"152":["cha",null,-1,"suerte"],"154":["agi",null,-1,"agilidad"],"155":["int",null,-1,"inteligencia"],"157":["str",null,-1,"fuerza"],"168":["pa",null,-1,"PA"],"171":["cc",null,-1,"% crítico"],"186":["pow",null,-1,"potencia"],"215":[null,"rp1",-1,"% resistencia a la tierra"],"216":[null,"rp3",-1,"% resistencia al agua"],"217":[null,"rp4",-1,"% resistencia al aire"],"218":[null,"rp2",-1,"% resistencia al fuego"],"219":[null,"rp0",-1,"% resistencia neutral"],"418":["cdmg",null,1,"de daño crítico"],"419":["cdmg",null,-1,"de daño crítico"],"420":[null,"rc",1,"de resistencia a los críticos"],"421":[null,"rc",-1,"de resistencia a críticos"],"1079":["pa",null,-1,"PA"],"1171":["pF",null,1,"% de daños finales"],"1172":["pF",null,-1,"% de daños finales"],"2800":["pM",null,1,"% daños CaC"],"2802":[null,"rmM",-1,"% resistencia CaC"],"2803":[null,"rmM",1,"% resistencia CaC"],"2804":["pR",null,1,"% daños distancia"],"2805":["pR",null,-1,"% daños distancia"],"2806":[null,"rmR",-1,"% resistencia distancia"],"2812":["pS",null,1,"% daños a los hechizos"]};
function buffsOf(g){
  if(g._b)return g._b;const b={self:[],foe:[],ap:0,boost:[],dur:0};
  for(const [eid,lo,hi,val,dur,mask,,delay,tr] of g.e){
    const m=mask.split(',');if(delay||dur===0||(tr&&tr!=='I')||m.some(t=>t.length>1))continue;
    const me=m.some(t=>t==='a'||t==='c'||t==='C'),foe=m.includes('A');
    if(eid===293){if(me){b.boost.push([lo,val]);b.dur=Math.max(b.dur,dur)}continue}
    const f=FX[eid];if(!f)continue;const x=f[2]*(hi>lo?(lo+hi)/2:lo);
    if(f[0]&&me){if(f[0]==='pa'){if(x>0)b.ap+=x}else b.self.push([f[0],x,f[3]]);b.dur=Math.max(b.dur,dur)}
    if(f[1]&&foe){b.foe.push([f[1],x,f[3]]);b.dur=Math.max(b.dur,dur)}
  }
  return g._b=b;
}
const hasB=b=>b.self.length||b.foe.length||b.ap||b.boost.length;
function applyB(a,d,b,melee){
  for(const [k,x] of b.self){if(k[0]==='e'&&k[1]==='l')a.el[+k[2]]+=x;else a[k]=(a[k]||0)+x}
  for(const [k,x] of b.foe){if(k[0]==='r'&&k[1]==='p')d.rp[+k[2]]+=x;else if(k==='rc')d.rc+=x;else if(k==='er')d.er=(d.er||0)+x;else if(k==='rmM'){if(melee)d.rm+=x}else if(k==='rmR'){if(!melee)d.rm+=x}}
}
function dmgG(g,a,d,melee,zd,boost){
  let G=g;
  if(boost){const add=ef=>ef.map(e=>(e[0] in DMG||e[0] in STEAL||e[0]===BEST)?[e[0],e[1]+boost,(e[2]||e[1])+boost,...e.slice(3)]:e);G={...g,e:add(g.e),c:add(g.c.length?g.c:g.e)}}
  const p=Math.min(100,Math.max(0,G.cc+(G.cc>0?a.cc:0)))/100;
  return (1-p)*branch(G.e,a,d,false,melee,G,zd).tot+p*branch(G.c.length?G.c:G.e,a,d,true,melee,G,zd).tot;
}
const RAT=r=>r>1?r/100:r;
function invStats(m,gi,a){
  const g=m.gr[Math.min(Math.max(1,gi||1),m.gr.length)-1]||m.gr[0],cr={};for(const [k,r] of m.cr||[])cr[k]=RAT(r);const q=k=>cr[k]||0;
  return{n:m.n,lvl:a.lvl,hp:Math.max(1,Math.round(g[1]+q(0)*a.hp)),ap:g[2],pm:g[3],str:Math.round(g[4]+q(10)*a.str),int:Math.round(g[5]+q(15)*a.int),cha:Math.round(g[6]+q(13)*a.cha),agi:Math.round(g[7]+q(14)*a.agi),pow:Math.round((g[14]||0)+q(25)*a.pow),dmg:g[13]||0,cdmg:0,cc:0,el:[0,0,0,0,0],pS:0,pM:0,pR:0,pF:0,pW:0,mf:0,slot:m.slot};
}
function condOk(m,states){for(const t of m){const k=t[0],n=+t.slice(1);if(t.length<2||!n)continue;if(k==='E'&&!states.has(n))return false;if(k==='e'&&states.has(n))return false}return true}
const BESTS=2828; // robo de vida con el mejor elemento (torretas del Steamer)
const isDmg=eid=>eid in DMG||eid in STEAL||eid in PHP||eid===BEST||eid===BESTS||eid in ERO;
// efectos que necesitan una casilla objetivo (si un hechizo no tiene ninguno, se lanza sobre uno mismo)
// 8 intercambio · 1104/1105/1106 teletransportes simétricos · 1181-1183 portales · 2022/2023 runas · 1009 detonar bomba
// 1091 glifo aura · 1160/792/2160/2794/2960/1017/1019 lanzan un subhechizo sobre el objetivo · 1041/1042 retroceso/acercamiento
const ACT=new Set([4,5,6,8,950,1104,1105,1106,1181,1182,1183,2022,2023,1009,1091,1160,792,2160,2794,2960,1017,1019,1041,1042]);
const actsOn=g=>g.e.some(e=>!e[7]&&(isDmg(e[0])||ACT.has(e[0])||e[0] in MARK||SUMM.has(e[0])));
return {DMG,STEAL,PHP,BEST,BESTS,ERO,MARK,SUMM,SHL,pBase,hit,avg,branch,FX,buffsOf,hasB,applyB,dmgG,RAT,invStats,condOk,ELS,isDmg,actsOn,ACT};
});
