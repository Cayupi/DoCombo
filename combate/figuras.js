// Figuras propias de cada clase para el tablero de combate (dibujo original de DoCombo, sin arte de Ankama).
// DCF.svg(id) devuelve el SVG de la figura con los pies en (0,0) y la cabeza hacia y=-60.
// Uso: <g transform="translate(X,Y)"><g class="idle">${DCF.svg(id)}</g></g>
(function(root){
  // colores: c1 túnica clara, c2 túnica oscura, k contorno, p piel, a acento
  const P={
    1:{n:'Feca',c1:'#5fa8d3',c2:'#2c5d8a',a:'#e8c25a',p:'#f2c9a0'},
    2:{n:'Osamodas',c1:'#8fb35a',c2:'#4d6b2a',a:'#c98b4a',p:'#e9b98f'},
    3:{n:'Anutrof',c1:'#c79a4b',c2:'#7a5520',a:'#f0d060',p:'#f0c39a'},
    4:{n:'Sram',c1:'#5b4a7a',c2:'#2a2140',a:'#c9c2d8',p:'#ece6d6'},
    5:{n:'Xelor',c1:'#3d4f9c',c2:'#1d2659',a:'#e3b94a',p:'#e8e2cf'},
    6:{n:'Zurcarák',c1:'#e8e0d0',c2:'#b03a3a',a:'#f0b030',p:'#f3d3a8'},
    7:{n:'Aniripsa',c1:'#f2a7c3',c2:'#b4527d',a:'#ffffff',p:'#f6d2b6'},
    8:{n:'Yopuka',c1:'#d9543a',c2:'#7c2414',a:'#f0b030',p:'#f0c39a'},
    9:{n:'Ocra',c1:'#7cae5a',c2:'#3d5f2a',a:'#d9b27a',p:'#f2cfa6'},
    10:{n:'Sadida',c1:'#5e9b4a',c2:'#2f5a22',a:'#a3d36a',p:'#c99a6a'},
    11:{n:'Sacrógrito',c1:'#a8323a',c2:'#4f0f15',a:'#e9e2d0',p:'#e8a98a'},
    12:{n:'Pandawa',c1:'#e9e4da',c2:'#3a3a3a',a:'#7cae5a',p:'#f2d0aa'},
    13:{n:'Tymador',c1:'#4d4a56',c2:'#24222b',a:'#e8743a',p:'#efc49c'},
    14:{n:'Zobal',c1:'#d98a3a',c2:'#7a3f12',a:'#f4efe4',p:'#e9b58e'},
    15:{n:'Steamer',c1:'#4a7f86',c2:'#1f454b',a:'#c9933a',p:'#efc49c'},
    16:{n:'Selotrop',c1:'#3fb3a8',c2:'#1b5f5a',a:'#9ff0e4',p:'#f2cfa6'},
    17:{n:'Hipermago',c1:'#6a5ac8',c2:'#2d2470',a:'#f0b030',p:'#f0cba4'},
    18:{n:'Uginak',c1:'#9a6a3e',c2:'#4f3218',a:'#e9dcc4',p:'#c7956a'},
    20:{n:'Forjalanza',c1:'#8a96a8',c2:'#3f4a5c',a:'#d9a441',p:'#f0c39a'},
    21:{n:'Belíade',c1:'#c06ad0',c2:'#5e2a70',a:'#f0d060',p:'#f3d3b0'}
  };
  const K='#1f1a3d';
  const eyes=(c='#222')=>`<circle cx="-3.5" cy="-40" r="1.6" fill="${c}"/><circle cx="3.5" cy="-40" r="1.6" fill="${c}"/>`;
  // partes por clase: b detrás del cuerpo, h sobre la cabeza, w en la mano (derecha), f cara (si no, ojos normales), l mano izquierda
  const X={
    1:c=>({h:`<path d="M-11,-41 Q-10,-60 0,-63 Q10,-60 11,-41 Q6,-49 0,-50 Q-6,-49 -11,-41 Z" fill="${c.c2}" stroke="${K}" stroke-width="1"/><circle cx="0" cy="-56" r="2" fill="${c.a}"/>`,
      l:`<path d="M-22,-30 L-13,-33 L-11,-21 L-17,-13 L-23,-21 Z" fill="${c.a}" stroke="#7a5313" stroke-width="1.2"/><path d="M-17,-29 v10" stroke="#7a5313" stroke-width="1.5"/>`,
      w:`<path d="M13,-6 L19,-52" stroke="#8a5a36" stroke-width="2.5" stroke-linecap="round"/><circle cx="19.5" cy="-54" r="4" fill="${c.c1}" stroke="${K}"/>`}),
    2:c=>({b:`<path d="M-8,-8 Q-22,-6 -24,-18 Q-22,-14 -14,-14" fill="none" stroke="${c.c2}" stroke-width="3" stroke-linecap="round"/>`,
      h:`<path d="M-7,-47 Q-14,-56 -9,-62 Q-9,-54 -3,-49 Z M7,-47 Q14,-56 9,-62 Q9,-54 3,-49 Z" fill="#efe6d0" stroke="#6b5a3a"/>`,
      w:`<path d="M13,-20 Q24,-30 20,-42 Q28,-34 26,-22" fill="none" stroke="#6b4a2a" stroke-width="2" stroke-linecap="round"/>`}),
    3:c=>({h:`<path d="M-12,-43 Q-11,-55 0,-56 Q11,-55 12,-43 Z" fill="${c.c2}" stroke="${K}"/><rect x="-14" y="-45" width="28" height="3.5" rx="1.5" fill="${c.c2}" stroke="${K}" stroke-width=".8"/>`,
      f:`${eyes()}<path d="M-9,-37 Q-8,-25 0,-23 Q8,-25 9,-37 Q4,-33 0,-34 Q-4,-33 -9,-37 Z" fill="#f4f1ea" stroke="#9a948a" stroke-width=".8"/>`,
      w:`<path d="M13,-8 L20,-44" stroke="#8a5a36" stroke-width="2.5" stroke-linecap="round"/><path d="M16,-46 Q20,-56 25,-46 Q20,-42 16,-46 Z" fill="#b9c2cc" stroke="#555"/>`,
      l:`<circle cx="-14" cy="-14" r="5" fill="${c.a}" stroke="#8a6a10"/><text x="-14" y="-11.5" font-size="7" text-anchor="middle" fill="#8a6a10" font-weight="700">K</text>`}),
    4:c=>({h:`<path d="M-12,-36 Q-13,-56 0,-58 Q13,-56 12,-36 Q8,-48 0,-49 Q-8,-48 -12,-36 Z" fill="${c.c2}" stroke="${K}"/>`,
      f:`<ellipse cx="-3.6" cy="-40" rx="2.6" ry="3" fill="#2a2140"/><ellipse cx="3.6" cy="-40" rx="2.6" ry="3" fill="#2a2140"/><path d="M-3,-33 h6 M-1.5,-34.5 v3 M1.5,-34.5 v3" stroke="#2a2140" stroke-width=".9"/>`,
      w:`<path d="M13,-20 L22,-36" stroke="#d8dde4" stroke-width="3" stroke-linecap="round"/><path d="M11,-17 L16,-22" stroke="#4a3a2a" stroke-width="3" stroke-linecap="round"/>`}),
    5:c=>({h:`<path d="M-10,-45 h20 M-10,-41 h20 M-9.5,-37 h19 M-8,-33 h16" stroke="#cfc6ad" stroke-width="1.2"/><path d="M-6,-46 Q0,-58 6,-46" fill="${c.c2}" stroke="${K}"/>`,
      f:`<rect x="-7" y="-42" width="14" height="4" rx="2" fill="#1d2659"/><circle cx="-3.5" cy="-40" r="1.2" fill="#9fd0ff"/><circle cx="3.5" cy="-40" r="1.2" fill="#9fd0ff"/>`,
      l:`<circle cx="0" cy="-20" r="6" fill="${c.a}" stroke="#7a5313"/><path d="M0,-24 V-20 L3,-18" stroke="#3a2a10" stroke-width="1.2" fill="none"/>`,
      w:`<path d="M13,-8 L19,-40" stroke="#6b4a2a" stroke-width="2.5" stroke-linecap="round"/><rect x="13" y="-48" width="13" height="8" rx="2" fill="${c.a}" stroke="#7a5313"/>`}),
    6:c=>({b:`<path d="M10,-8 Q26,-10 22,-30 Q20,-36 24,-40" fill="none" stroke="${c.c2}" stroke-width="3" stroke-linecap="round"/>`,
      h:`<path d="M-10,-44 L-11,-56 L-3,-49 Z M10,-44 L11,-56 L3,-49 Z" fill="${c.p}" stroke="#8a5a36"/><path d="M-9,-46 L-9.5,-52 L-5.5,-48.5 Z M9,-46 L9.5,-52 L5.5,-48.5 Z" fill="#f2a7c3"/>`,
      f:`${eyes()}<path d="M-12,-36 h6 M-12,-34 l6,-1 M12,-36 h-6 M12,-34 l-6,-1" stroke="#555" stroke-width=".6"/><path d="M-1.5,-36 h3 l-1.5,1.5 Z" fill="#b03a3a"/>`,
      w:`<g transform="rotate(18 19 -30)"><rect x="14" y="-38" width="10" height="14" rx="1.5" fill="#fff" stroke="${K}"/><path d="M19,-34 l2.5,3 l-2.5,3 l-2.5,-3 Z" fill="#b03a3a"/></g>`}),
    7:c=>({b:`<path d="M-6,-30 Q-24,-46 -22,-28 Q-20,-20 -8,-22 Z M6,-30 Q24,-46 22,-28 Q20,-20 8,-22 Z" fill="#fff" stroke="#b4527d" stroke-width="1"/>`,
      h:`<path d="M-10,-44 Q-12,-54 0,-53 Q12,-54 10,-44 Q4,-49 0,-48 Q-4,-49 -10,-44 Z" fill="#f2d070" stroke="#a07a20" stroke-width=".8"/>`,
      w:`<path d="M13,-18 L20,-40" stroke="#f4efe4" stroke-width="2" stroke-linecap="round"/><path d="M20,-48 l2,4 4.5,.6 -3.3,3 .8,4.4 -4,-2.1 -4,2.1 .8,-4.4 -3.3,-3 4.5,-.6 Z" fill="#f2a7c3" stroke="#b4527d" stroke-width=".8"/>`}),
    8:c=>({h:`<path d="M-11,-42 L-15,-52 L-7,-49 L-6,-60 L0,-51 L5,-61 L7,-50 L15,-54 L11,-42 Q0,-48 -11,-42 Z" fill="#e04a2a" stroke="#7c2414" stroke-width="1"/>`,
      w:`<path d="M15,-12 L26,-56 L29,-55 L19,-11 Z" fill="#dfe4ea" stroke="#6b7280"/><path d="M10,-15 L22,-11" stroke="${c.a}" stroke-width="3.5" stroke-linecap="round"/><path d="M15,-13 L13,-5" stroke="#5a3a1a" stroke-width="3" stroke-linecap="round"/>`}),
    9:c=>({b:`<rect x="-16" y="-38" width="6" height="22" rx="2" fill="#8a5a36" transform="rotate(-18 -13 -27)"/><path d="M-17,-42 l1,-6 M-14,-41 l2,-6 M-11,-40 l3,-5" stroke="#e8e0d0" stroke-width="1.5"/>`,
      h:`<path d="M-10,-40 L-17,-46 L-11,-36 Z M10,-40 L17,-46 L11,-36 Z" fill="${c.p}" stroke="#8a5a36" stroke-width=".8"/><path d="M-10,-45 Q0,-55 10,-45 Q4,-48 -10,-45 Z" fill="#e8d27a" stroke="#a08a2a" stroke-width=".8"/><path d="M7,-48 Q16,-46 15,-32" fill="none" stroke="#e8d27a" stroke-width="3" stroke-linecap="round"/>`,
      w:`<path d="M20,-50 Q30,-30 20,-8" fill="none" stroke="#8a5a36" stroke-width="2.5"/><path d="M20,-50 L20,-8" stroke="#ddd" stroke-width=".7"/>`}),
    10:c=>({h:`<path d="M-11,-42 Q-16,-50 -9,-53 Q-8,-60 0,-58 Q8,-60 9,-53 Q16,-50 11,-42 Q0,-49 -11,-42 Z" fill="${c.a}" stroke="#2f5a22"/><path d="M-4,-56 q4,-8 9,-4 q-5,1 -9,4 Z" fill="#7cc04a" stroke="#2f5a22" stroke-width=".7"/>`,
      w:`<path d="M13,-6 Q16,-26 21,-48" fill="none" stroke="#6b4a2a" stroke-width="3" stroke-linecap="round"/><path d="M21,-48 q-6,-6 -2,-10 q4,4 2,10 Z M21,-48 q6,-5 9,-1 q-5,3 -9,1 Z" fill="#7cc04a" stroke="#2f5a22" stroke-width=".7"/>`}),
    11:c=>({h:`<path d="M-10,-44 Q-6,-54 0,-52 Q6,-54 10,-44 Q4,-48 0,-46 Q-4,-48 -10,-44 Z" fill="#3a1a14"/>`,
      f:`${eyes('#4f0f15')}<path d="M-8,-44 l3,4 M8,-44 l-3,4 M-6,-33 l2,-3 M6,-33 l-2,-3" stroke="#a8323a" stroke-width="1.3" stroke-linecap="round"/>`,
      l:`<path d="M-16,-26 q-4,6 0,10 q4,4 0,10" fill="none" stroke="#9aa3ad" stroke-width="2" stroke-dasharray="3 1.5"/>`,
      w:`<path d="M16,-26 q4,6 0,10 q-4,4 0,10" fill="none" stroke="#9aa3ad" stroke-width="2" stroke-dasharray="3 1.5"/>`}),
    12:c=>({h:`<circle cx="-9" cy="-48" r="4.5" fill="#2a2a2a"/><circle cx="9" cy="-48" r="4.5" fill="#2a2a2a"/>`,
      f:`<ellipse cx="-4" cy="-40" rx="3" ry="2.4" fill="#2a2a2a"/><ellipse cx="4" cy="-40" rx="3" ry="2.4" fill="#2a2a2a"/><circle cx="-3.5" cy="-40.3" r=".9" fill="#fff"/><circle cx="4.5" cy="-40.3" r=".9" fill="#fff"/><ellipse cx="0" cy="-35.5" rx="1.6" ry="1.1" fill="#2a2a2a"/>`,
      w:`<path d="M16,-34 q-3,-4 0,-6 q3,2 0,6 Z" fill="#c98b4a"/><path d="M16,-34 q-6,4 -4,12 q4,6 8,0 q2,-8 -4,-12 Z" fill="#c98b4a" stroke="#6b4a2a"/><path d="M11,-27 h10" stroke="#a33" stroke-width="1.5"/>`}),
    13:c=>({h:`<path d="M-11,-43 Q0,-54 11,-43 L10,-46 Q0,-50 -10,-46 Z" fill="${c.a}" stroke="#7a3a14" stroke-width=".8"/><path d="M-11,-44 Q-20,-46 -18,-40 M-11,-44 Q-18,-50 -20,-46" fill="none" stroke="${c.a}" stroke-width="2.2" stroke-linecap="round"/>`,
      f:`${eyes()}<path d="M-9,-36 Q0,-31 9,-36 L9,-33 Q0,-27 -9,-33 Z" fill="#24222b"/>`,
      w:`<circle cx="20" cy="-22" r="6.5" fill="#1b1b22" stroke="#000"/><circle cx="18" cy="-24" r="1.8" fill="#666"/><path d="M23,-27 q3,-4 6,-3" stroke="#8a5a36" stroke-width="1.5" fill="none"/><circle cx="29.5" cy="-30" r="1.8" fill="#f0b030"/>`}),
    14:c=>({f:`<path d="M-11,-44 Q0,-52 11,-44 L10,-36 Q0,-26 -10,-36 Z" fill="${c.a}" stroke="#7a3f12" stroke-width="1"/><path d="M-7,-42 l4,2 -4,2 Z M7,-42 l-4,2 4,2 Z" fill="#222"/><path d="M-5,-34 Q0,-31 5,-34" stroke="#c0392b" stroke-width="1.6" fill="none"/><path d="M-11,-44 L-14,-52 L-6,-47 M11,-44 L14,-52 L6,-47" stroke="#7a3f12" fill="${c.a}"/>`,
      l:`<ellipse cx="-16" cy="-22" rx="6" ry="9" fill="${c.c2}" stroke="#3a1a08"/><circle cx="-16" cy="-22" r="2.2" fill="${c.a}"/>`}),
    15:c=>({h:`<circle cx="0" cy="-41" r="12.5" fill="#c9933a" stroke="#6b4a10" stroke-width="1.2"/><circle cx="0" cy="-40" r="7" fill="#9fd0e0" stroke="#6b4a10" stroke-width="1.4"/><path d="M-3,-43 q2,-2 5,-1" stroke="#fff" stroke-width="1.2" fill="none"/><circle cx="-10" cy="-40" r="1.5" fill="#6b4a10"/><circle cx="10" cy="-40" r="1.5" fill="#6b4a10"/>`,
      f:'',
      w:`<path d="M13,-10 L24,-52" stroke="#5a4a3a" stroke-width="2.2" stroke-linecap="round"/><path d="M24,-52 l-4,4 M24,-52 l1,5.5 M23,-48 l-3,3" stroke="#b9c2cc" stroke-width="2" stroke-linecap="round"/>`}),
    16:c=>({h:`<path d="M-12,-42 Q-12,-56 0,-57 Q12,-56 12,-42 Q6,-48 0,-48 Q-6,-48 -12,-42 Z" fill="${c.c2}" stroke="${K}"/><path d="M-12,-44 h24" stroke="${c.a}" stroke-width="1.5"/>`,
      w:`<ellipse cx="22" cy="-26" rx="6" ry="10" fill="none" stroke="${c.a}" stroke-width="2.5"/><ellipse cx="22" cy="-26" rx="3" ry="6.5" fill="#3fb3a855"/>`}),
    17:c=>({h:`<path d="M-13,-44 Q0,-48 13,-44 Q4,-46 2,-58 L-2,-70 Q-6,-56 -13,-44 Z" fill="${c.c2}" stroke="${K}"/><path d="M-12,-44 Q0,-49 12,-44" stroke="${c.a}" stroke-width="1.6" fill="none"/>`,
      w:`<circle cx="18" cy="-46" r="2.6" fill="#8a5a2a"/><circle cx="25" cy="-38" r="2.6" fill="#e0442b"/><circle cx="22" cy="-28" r="2.6" fill="#3d8fe0"/><circle cx="15" cy="-34" r="2.6" fill="#4fae8a"/>`}),
    18:c=>({h:`<path d="M-9,-46 Q-17,-48 -15,-34 Q-11,-40 -8,-42 Z M9,-46 Q17,-48 15,-34 Q11,-40 8,-42 Z" fill="${c.c2}" stroke="#2a1a08" stroke-width=".8"/>`,
      f:`${eyes()}<ellipse cx="0" cy="-34.5" rx="4.5" ry="3.2" fill="${c.a}"/><ellipse cx="0" cy="-36" rx="1.8" ry="1.2" fill="#222"/>`,
      w:`<path d="M15,-24 L25,-36" stroke="#f4efe4" stroke-width="3"/><circle cx="14.5" cy="-25.5" r="2" fill="#f4efe4"/><circle cx="16" cy="-22" r="2" fill="#f4efe4"/><circle cx="24" cy="-37.5" r="2" fill="#f4efe4"/><circle cx="26" cy="-34.5" r="2" fill="#f4efe4"/>`,
      b:`<path d="M8,-8 Q20,-10 20,-20" fill="none" stroke="${c.c2}" stroke-width="3.5" stroke-linecap="round"/>`}),
    20:c=>({h:`<path d="M-11,-38 Q-12,-54 0,-55 Q12,-54 11,-38 L7,-38 L7,-44 L-7,-44 L-7,-38 Z" fill="#b9c2cc" stroke="#4a5260"/><path d="M0,-55 q2,-6 7,-7" stroke="${c.a}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
      w:`<path d="M14,-4 L20,-62" stroke="#6b4a2a" stroke-width="2.5" stroke-linecap="round"/><path d="M20,-71 L23,-62 L20,-60 L17,-62 Z" fill="#dfe4ea" stroke="#6b7280"/><path d="M17,-58 h6" stroke="${c.a}" stroke-width="2"/>`}),
    21:c=>({h:`<path d="M-11,-43 Q-12,-54 0,-53 Q12,-54 11,-43 Q12,-36 13,-30 Q8,-40 0,-48 Q-8,-40 -13,-30 Q-12,-36 -11,-43 Z" fill="#5e2a70" stroke="#2a0f35" stroke-width=".8"/>`,
      l:`<ellipse cx="-15" cy="-19" rx="6" ry="7.5" fill="#c98b4a" stroke="#6b4a2a"/><circle cx="-15" cy="-19" r="2" fill="#3a2410"/><path d="M-15,-26 L-12,-42" stroke="#6b4a2a" stroke-width="2.2"/>`,
      w:`<path d="M20,-40 v-8 l6,-2 v8" fill="none" stroke="${c.a}" stroke-width="1.6"/><circle cx="18.6" cy="-40" r="2" fill="${c.a}"/><circle cx="24.6" cy="-42" r="2" fill="${c.a}"/>`})
  };
  function svg(id){
    const c=P[id]||P[1],x=(X[id]||X[1])(c);
    return (x.b||'')+
      `<path d="M-6,-6 v5 M6,-6 v5" stroke="${c.c2}" stroke-width="4" stroke-linecap="round"/>`+
      `<path d="M-13,-4 L-9,-30 Q0,-36 9,-30 L13,-4 Q0,0 -13,-4 Z" fill="${c.c1}" stroke="${K}" stroke-width="1.5"/>`+
      `<path d="M2,-33 L9,-30 L13,-4 Q7,-2 3,-2.5 Z" fill="${c.c2}" opacity=".55"/>`+
      `<path d="M-10,-16 Q0,-13 10,-16" stroke="${c.a}" stroke-width="2.5" fill="none"/>`+
      `<circle cx="-11" cy="-20" r="3" fill="${c.p}" stroke="#8a5a36" stroke-width=".8"/><circle cx="12" cy="-20" r="3" fill="${c.p}" stroke="#8a5a36" stroke-width=".8"/>`+
      (x.l||'')+
      `<circle cx="0" cy="-40" r="10" fill="${c.p}" stroke="#8a5a36"/>`+
      (x.f!==undefined?x.f:eyes())+(x.h||'')+(x.w||'');
  }
  // retrato pequeño (cabeza y torso) para la línea de turnos
  const mini=id=>`<svg viewBox="-22 -64 44 44" aria-hidden="true">${svg(id)}</svg>`;
  const api={svg,mini,P};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DCF=api;
})(typeof window!=='undefined'?window:globalThis);
