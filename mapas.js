/* DoCombo · mapas del simulador de combate (generado por scripts/build_mapas.py; no editar a mano).
   g: filas de la rejilla (y), columnas (x). '.' caminable, '#' obstáculo (corta la visión), '~' foso (no se pisa, deja ver),
   'R'/'B' casillas de colocación del equipo rojo/azul, ' ' fuera del mapa. eq: color del equipo del personaje; me: su inicio; fo: muñecos. */
window.DC_MAPAS={"ent":{"n":"Entrenamiento","g":[".............",".............","...#..B..#...",".............","......B......","...B.....B...",".............","....#...#....",".............","..#.......#..","......R......",".............","............."],"eq":"R","me":[6,10],"fo":[[6,4],[3,5],[9,5],[6,2]]},
"kano":{"n":"Kanojedo","id":99090957,"g":["  ........   ",". ..RRRR.    ","....BBBB.  . ","............ ",".RB.~~~~.BR..",".RB.~#~~.BR..",".RB.~#~~.BR..",".RB.~~~~.BR..","............ ","....BBBB.... "," ...RRRR.... "," ........... "],"eq":"B","me":[6,2],"fo":[[6,10],[5,10],[7,10],[4,10]],"decor":{"src":"mapas/kanojedo-fondo.webp","px":41.5,"py":25,"w":1132,"h":880,"fg":[{"src":"mapas/kanojedo-arbol.webp","x":420,"y":400,"w":180,"h":160,"bx":540,"by":525}]},
"o":[14,1]}};
