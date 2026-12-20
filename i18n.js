/* DoCombo · idiomas (es / en / fr).
   - Los JSON de datos están en español; en en/fr se carga i18n/<lang>.json y se cambian los nombres por id.
   - La interfaz se traduce en el DOM: texto exacto, reglas con números y fragmentos sueltos.
   Para traducir un texto nuevo de index.html basta con añadir una línea "español|english|français" a T. */
(() => {
const LANGS = { es: 'Español', en: 'English', fr: 'Français' };
const KEY = 'docombo-lang';
const qs = new URLSearchParams(location.search).get('lang');
let L = qs || (() => { try { return localStorage.getItem(KEY) } catch (e) { return null } })() || (navigator.language || 'es').slice(0, 2);
if (!LANGS[L]) L = 'es';
try { if (qs) localStorage.setItem(KEY, L) } catch (e) {}
window.DOCOMBO_LANG = L;
document.documentElement.lang = L;

const FLAGS = {
  es: '<svg viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#c60b1e"/><rect y="5" width="30" height="10" fill="#ffc400"/></svg>',
  en: '<svg viewBox="0 0 60 30" aria-hidden="true"><clipPath id="fgb"><path d="M30,15h30v15zv15h-30zh-30v-15zv-15h30z"/></clipPath><path d="M0,0v30h60v-30z" fill="#012169"/><path d="M0,0 60,30M60,0 0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 60,30M60,0 0,30" clip-path="url(#fgb)" stroke="#c8102e" stroke-width="4"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#c8102e" stroke-width="6"/></svg>',
  fr: '<svg viewBox="0 0 3 2" aria-hidden="true"><rect width="1" height="2" fill="#0055a4"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#ef4135"/></svg>'
};
function selector() {
  const host = document.querySelector('header .in') || document.querySelector('header') || document.body;
  if (document.getElementById('lang')) return;
  const g = document.createElement('div');
  g.id = 'lang'; g.className = 'lang'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', { es: 'Idioma', en: 'Language', fr: 'Langue' }[L]);
  g.innerHTML = Object.entries(LANGS).map(([k, n]) => `<button type="button" data-lang="${k}" aria-pressed="${k === L}" title="${n}" aria-label="${n}">${FLAGS[k]}</button>`).join('');
  g.addEventListener('click', e => {
    const b = e.target.closest('button[data-lang]'); if (!b || b.dataset.lang === L) return;
    try { localStorage.setItem(KEY, b.dataset.lang) } catch (e) {}
    const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); location.replace(u.href) } else location.reload();
  });
  g.dataset.noi18n = '1';
  host.appendChild(g);
}
const st = document.createElement('style');
st.textContent = '.lang{position:absolute;top:10px;right:12px;display:grid;grid-template-columns:repeat(3,auto);gap:6px;z-index:2}.lang button{display:block;padding:3px;margin:0;line-height:0;background:#ffffff14;border:1px solid #ffffff33;border-radius:7px;cursor:pointer;opacity:.6;transition:opacity .15s,border-color .15s}.lang button:hover{opacity:1}.lang button[aria-pressed=true]{opacity:1;border-color:var(--acc,#f0b030);box-shadow:0 0 0 1px var(--acc,#f0b030)}.lang button:focus-visible{outline:2px solid #fff;outline-offset:2px}.lang svg{width:30px;height:20px;border-radius:3px;display:block}';
document.head.appendChild(st);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', selector); else selector();
if (L === 'es') return;

// --- números con el formato del idioma ---
const tls = Number.prototype.toLocaleString;
Number.prototype.toLocaleString = function (loc, o) { return tls.call(this, loc === 'es' ? L : loc, o) };

// --- datos: sustituir nombres al descargar los JSON ---
const ofetch = window.fetch.bind(window);
let ov = null;
const overlay = () => ov || (ov = ofetch('i18n/' + L + '.json?v=' + (window.DOCOMBO_I18N_V || '1')).then(r => r.ok ? r.json() : null).catch(() => null));
function apply(name, d, o) {
  if (name === 'hechizos') {
    const sp = s => { const t = o.s[s.id]; if (t) { if (t[0]) s.n = t[0]; if (t[1]) s.d = t[1] } };
    for (const c of d.clases || []) { if (o.b[c.id]) c.n = o.b[c.id]; (c.spells || []).forEach(sp) }
    (d.comunes || []).forEach(sp);
  } else if (name === 'monstruos') {
    for (const m of d) if (o.m[m[0]]) m[1] = o.m[m[0]];
  } else if (name === 'extra') {
    const k = L === 'en' ? 0 : 1;
    for (const id in d.sp || {}) { const t = d.sp[id].i; if (t && t[k]) d.sp[id].n = t[k] }
    for (const id in d.inv || {}) { const t = d.inv[id].i; if (t && t[k]) d.inv[id].n = t[k] }
  } else if (name === 'equipo') {
    for (const k in d.types || {}) if (o.t[k]) d.types[k] = o.t[k];
    for (const k in d.chars || {}) if (o.c[k]) d.chars[k] = o.c[k];
    for (const r of d.items || []) if (o.i[r[0]]) r[1] = o.i[r[0]];
    for (const s of d.sets || []) if (o.set[s[0]]) s[1] = o.set[s[0]];
  }
  return d;
}
window.fetch = async function (u, opt) {
  const m = typeof u === 'string' && u.match(/(?:^|\/)(hechizos|monstruos|equipo|extra)\.json/);
  if (!m) return ofetch(u, opt);
  const [r, o] = await Promise.all([ofetch(u, opt), overlay()]);
  if (!r.ok || !o) return r;
  const d = apply(m[1], await r.json(), o);
  return new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } });
};

// --- interfaz ---
const T = `
DoCombo · Calculador de daño Dofus|DoCombo · Dofus damage calculator|DoCombo · Calculateur de dégâts Dofus
Calcula el daño de cada hechizo contra un monstruo, busca el combo que más pega con tus PA y pruébalo en el tablero.|Work out each spell's damage against a monster, find the hardest-hitting combo for your AP and try it on the board.|Calcule les dégâts de chaque sort contre un monstre, trouve le combo qui frappe le plus fort avec tes PA et teste-le sur le plateau.
Datos de DofusDB|Data from DofusDB|Données issues de DofusDB
Secciones|Sections|Sections
Daño|Damage|Dégâts
Equipamiento|Equipment|Équipement
Combate|Combat|Combat
Simulador|Simulator|Simulateur
Turno rival|Opponent's turn|Tour adverse
Partida terminada|Match over|Partie terminée
¡Victoria!|Victory!|Victoire !
Derrota|Defeat|Défaite
Tu equipo ganó la partida.|Your team won the match.|Ton équipe a gagné la partie.
El otro equipo ganó la partida.|The other team won the match.|L'autre équipe a gagné la partie.
Volver a las partidas|Back to matches|Retour aux parties
La partida ha terminado.|The match is over.|La partie est terminée.
te toca|your turn|à toi
Partidas|Matches|Parties
Partidas online|Online matches|Parties en ligne
Partida online|Online match|Partie en ligne
Juega contra otros jugadores: crea una sala o entra en una de la lista.|Play against other players: create a room or join one from the list.|Joue contre d'autres joueurs : crée un salon ou rejoins-en un de la liste.
Tu nombre|Your name|Ton nom
Tu clase|Your class|Ta classe
Crear sala|Create room|Créer un salon
Nombre de la sala|Room name|Nom du salon
Modo|Mode|Mode
Acceso|Access|Accès
Abierta|Open|Ouvert
Con clave|Password|Mot de passe
Clave|Password|Mot de passe
Cancelar|Cancel|Annuler
Sala con clave|Password-protected room|Salon protégé
Clave de la sala|Room password|Mot de passe du salon
Entrar|Join|Rejoindre
Todas|All|Tous
Filtrar por modo|Filter by mode|Filtrer par mode
Salas|Rooms|Salons
Anfitrión:|Host:|Hôte :
Anfitrión|Host|Hôte
En partida|In a match|En partie
Llena|Full|Plein
Esperando jugadores|Waiting for players|En attente de joueurs
No hay salas abiertas.|No open rooms.|Aucun salon ouvert.
Crea una y comparte el enlace de la página con tus amigos.|Create one and share the page link with your friends.|Crées-en un et partage le lien de la page avec tes amis.
Equipo azul|Blue team|Équipe bleue
Equipo rojo|Red team|Équipe rouge
Esperando|Waiting|En attente
Preparado|Ready|Prêt
Preparado ✓|Ready ✓|Prêt ✓
Estoy listo|I'm ready|Je suis prêt
Expulsar|Kick|Expulser
Expulsar a este jugador de la sala|Kick this player from the room|Expulser ce joueur du salon
Cambiarme a este equipo|Switch to this team|Passer dans cette équipe
Sitio libre|Free slot|Place libre
Cerrar sala|Close room|Fermer le salon
Salir de la sala|Leave room|Quitter le salon
Eres el anfitrión: puedes expulsar jugadores antes de empezar.|You are the host: you can kick players before the start.|Tu es l'hôte : tu peux expulser des joueurs avant le début.
La partida empieza cuando todos den listo.|The match starts when everyone is ready.|La partie commence quand tout le monde est prêt.
Tiempo por turno|Time per turn|Temps par tour
Sin límite|No limit|Sans limite
Sin límite de tiempo|No time limit|Sans limite de temps
La partida ya no existe.|The match no longer exists.|La partie n'existe plus.
Saliste de la sala.|You left the room.|Tu as quitté le salon.
Colocación: toca una casilla azul para elegir dónde empiezas y pulsa «Estoy listo».|Placement: tap a blue cell to choose where you start and press "I'm ready".|Placement : touche une case bleue pour choisir où tu commences et appuie sur « Je suis prêt ».
Colocación: toca una casilla roja para elegir dónde empiezas y pulsa «Estoy listo».|Placement: tap a red cell to choose where you start and press "I'm ready".|Placement : touche une case rouge pour choisir où tu commences et appuie sur « Je suis prêt ».
Esperando a que los demás estén listos.|Waiting for the others to be ready.|En attente que les autres soient prêts.
Elige una de las casillas de inicio de tu equipo.|Pick one of your team's starting cells.|Choisis une des cases de départ de ton équipe.
Ya diste listo: pulsa «Preparado ✓» para cambiar de sitio.|You are ready: press "Ready ✓" to change your spot.|Tu es prêt : appuie sur « Prêt ✓ » pour changer de place.
Te quedan 10 segundos de turno.|10 seconds left in your turn.|Il te reste 10 secondes de tour.
¡Empieza el combate!|The fight begins!|Le combat commence !
Entrando en la sala…|Joining the room…|Connexion au salon…
Ir a la partida|Go to the match|Aller à la partie
La partida está en curso.|The match is in progress.|La partie est en cours.
Falta 1 jugador para llenar la sala.|1 more player needed to fill the room.|Il manque 1 joueur pour remplir le salon.
Falta que 1 jugador dé listo.|Waiting for 1 player to get ready.|En attente d'1 joueur prêt.
Entendido|OK|Compris
El anfitrión te expulsó de esta sala.|The host kicked you from this room.|L'hôte t'a expulsé de ce salon.
El anfitrión te expulsó de la sala.|The host kicked you from the room.|L'hôte t'a expulsé du salon.
La partida ya empezó.|The match has already started.|La partie a déjà commencé.
La sala está llena.|The room is full.|Le salon est plein.
Ese equipo ya está completo.|That team is already full.|Cette équipe est déjà complète.
Clave incorrecta o la sala ya no existe.|Wrong password or the room no longer exists.|Mot de passe incorrect ou le salon n'existe plus.
El anfitrión cerró la sala.|The host closed the room.|L'hôte a fermé le salon.
No se pudo conectar con el servidor de partidas. Prueba de nuevo en un momento.|Could not connect to the match server. Try again in a moment.|Impossible de se connecter au serveur de parties. Réessaie dans un instant.
tú|you|toi
Cargando datos…|Loading data…|Chargement des données…
Cargando|Loading|Chargement
No se pudieron cargar los datos.|Could not load the data.|Impossible de charger les données.
equipamiento no disponible|equipment unavailable|équipement indisponible
Atacante|Attacker|Attaquant
Clase|Class|Classe
Nivel|Level|Niveau
nivel|level|niveau
Fuerza|Strength|Force
Inteligencia|Intelligence|Intelligence
Suerte|Chance|Chance
Agilidad|Agility|Agilité
Vitalidad|Vitality|Vitalité
Sabiduría|Wisdom|Sagesse
Potencia|Power|Puissance
fuerza|strength|force
inteligencia|intelligence|intelligence
suerte|chance|chance
agilidad|agility|agilité
potencia|power|puissance
potencia (daños generales)|power (general damage)|puissance (dommages généraux)
Usar mi equipamiento|Use my equipment|Utiliser mon équipement
Daños fijos|Fixed damage|Dommages fixes
Daños críticos|Critical damage|Dommages critiques
Daño neutro|Neutral damage|Dommages neutres
Daño tierra|Earth damage|Dommages terre
Daño fuego|Fire damage|Dommages feu
Daño agua|Water damage|Dommages eau
Daño aire|Air damage|Dommages air
% daño hechizos|% spell damage|% dommages aux sorts
% daño c/c|% melee damage|% dommages mêlée
% daño distancia|% ranged damage|% dommages distance
% daños finales|% final damage|% dommages finaux
% Daños finales|% Final damage|% Dommages finaux
% daño armas|% weapon damage|% dommages d'armes
Distancia (casillas)|Distance (cells)|Distance (cases)
Casillas del centro de zona|Cells from area centre|Cases depuis le centre de zone
Estados|States|États
Marca los estados que tienes activos (por ejemplo, Potencia del Yopuka). Sus bonus se suman a tus características y las bajadas de resistencia se aplican al objetivo.|Tick the states you have active (for example, Iop's Power). Their bonuses are added to your characteristics and resistance reductions are applied to the target.|Coche les états actifs (par exemple, Puissance du Iop). Leurs bonus s'ajoutent à tes caractéristiques et les baisses de résistance s'appliquent à la cible.
Esta clase no tiene estados que cambien el daño.|This class has no states that change damage.|Cette classe n'a aucun état qui modifie les dégâts.
Objetivo|Target|Cible
Buscar monstruo|Search monster|Chercher un monstre
Jalató, Tofu, Kralamar…|Gobball, Tofu, Kralove…|Bouftou, Tofu, Kralamoure…
Grado|Grade|Grade
grado|grade|grade
PV|HP|PV
PdV|HP|PV
% PV|% HP|% PV
Elemento|Element|Élément
% res|% res|% rés
Fija|Fixed|Fixe
Res. críticos|Critical res.|Rés. critiques
% res. c/c o distancia|% melee or ranged res.|% rés. mêlée ou distance
Es un jugador (tope 50% de resistencia)|It's a player (50% resistance cap)|C'est un joueur (résistance plafonnée à 50 %)
Sin resultados|No results|Aucun résultat
Sin resultados.|No results.|Aucun résultat.
jefe|boss|boss
niv.|lvl.|niv.
Hechizos de clase|Class spells|Sorts de classe
Hechizos generales|Common spells|Sorts communs
hechizos generales|common spells|sorts communs
Hechizos|Spells|Sorts
Hechizo|Spell|Sort
hechizos|spells|sorts
monstruos|monsters|monstres
objetos|items|objets
clases|classes|classes
Ordenar hechizos|Sort spells|Trier les sorts
Ordenar por daño / PA|Sort by damage / AP|Trier par dégâts / PA
Ordenar por daño esperado|Sort by expected damage|Trier par dégâts espérés
Ordenar por golpes para matar|Sort by hits to kill|Trier par coups pour tuer
Mostrar hechizos sin daño|Show spells without damage|Afficher les sorts sans dégâts
PA|AP|PA
PM|MP|PM
Normal|Normal|Normal
Crítico|Critical|Critique
% CC|% Crit|% CC
Esperado|Expected|Espéré
Daño/PA|Damage/AP|Dégâts/PA
Golpes|Hits|Coups
Toca un hechizo para ver el desglose. Datos de api.dofusdb.fr (Dofus 3). El grado del hechizo es el más alto disponible a tu nivel.|Tap a spell to see the breakdown. Data from api.dofusdb.fr (Dofus 3). The spell grade is the highest available at your level.|Touche un sort pour voir le détail. Données de api.dofusdb.fr (Dofus 3). Le grade du sort est le plus élevé disponible à ton niveau.
Fórmula y supuestos|Formula and assumptions|Formule et hypothèses
bruto = ⌊jet × (100 + característica + Potencia)/100 + daños fijos + daños del elemento (+ daños críticos)⌋, multiplicado por los % de daño del atacante. Después se restan las resistencias fijas (+ res. críticos) y se aplica la resistencia %, con tope del 50% solo en jugadores. En zona se resta un % por casilla según los datos del hechizo.|raw = ⌊roll × (100 + characteristic + Power)/100 + fixed damage + element damage (+ critical damage)⌋, multiplied by the attacker's % damage. Then fixed resistances (+ critical res.) are subtracted and % resistance is applied, capped at 50% for players only. In an area, a % per cell is subtracted according to the spell data.|brut = ⌊jet × (100 + caractéristique + Puissance)/100 + dommages fixes + dommages de l'élément (+ dommages critiques)⌋, multiplié par les % de dommages de l'attaquant. Ensuite on retire les résistances fixes (+ rés. critiques) et on applique la résistance %, plafonnée à 50 % pour les joueurs seulement. En zone, on retire un % par case selon les données du sort.
Supuestos sin confirmar: los % del atacante se multiplican entre sí; c/c = distancia 1; el robo de vida cura la mitad; el daño por % de PV del lanzador no usa características; si la máscara de objetivo no indica enemigos, se toma la primera línea de daño.|Unconfirmed assumptions: the attacker's % multiply together; melee = distance 1; life steal heals half; damage based on the caster's % HP ignores characteristics; if the target mask doesn't mention enemies, the first damage line is used.|Hypothèses non confirmées : les % de l'attaquant se multiplient entre eux ; mêlée = distance 1 ; le vol de vie soigne la moitié ; les dégâts en % des PV du lanceur n'utilisent pas les caractéristiques ; si le masque de cible n'indique pas d'ennemis, on prend la première ligne de dégâts.
Optimizador de combo|Combo optimizer|Optimiseur de combo
Algoritmo genético: avanza solo generación tras generación y se detiene cuando deja de encontrar combos mejores.|Genetic algorithm: it runs generation after generation on its own and stops when it no longer finds better combos.|Algorithme génétique : il avance seul génération après génération et s'arrête quand il ne trouve plus de meilleurs combos.
PA disponibles|Available AP|PA disponibles
Parar tras (s) sin mejora|Stop after (s) without improvement|Arrêter après (s) sans amélioration
Población|Population|Population
Buscar combo|Find combo|Chercher un combo
Respetar variantes (una de cada par)|Respect variants (one of each pair)|Respecter les variantes (une par paire)
Solo hechizos al alcance|Only spells in range|Seulement les sorts à portée
Incluir hechizos generales|Include common spells|Inclure les sorts communs
Parado|Stopped|Arrêté
Detenido|Stopped|Arrêté
Terminado|Finished|Terminé
Detener|Stop|Arrêter
Pausa|Pause|Pause
Reanudar|Resume|Reprendre
En pausa|Paused|En pause
Ejecutándose|Running|En cours
Generación|Generation|Génération
Última mejora hace|Since last improvement:|Dernière amélioration il y a
gen.|gen.|gén.
Tiempo|Time|Temps
Tiempo sin mejora respecto al límite de parada|Time without improvement relative to the stop limit|Temps sans amélioration par rapport à la limite d'arrêt
Mejor daño por generación (eje de generaciones logarítmico)|Best damage per generation (logarithmic generation axis)|Meilleurs dégâts par génération (axe des générations logarithmique)
Pulsa «Buscar combo» para empezar. La búsqueda sigue sola y para cuando lleva el tiempo indicado sin mejorar.|Press "Find combo" to start. The search runs on its own and stops after the set time without improving.|Appuie sur « Chercher un combo » pour commencer. La recherche continue seule et s'arrête après le temps indiqué sans amélioration.
Qué tiene en cuenta|What it takes into account|Ce qui est pris en compte
Cada generación evalúa una población de combos, conserva los mejores y crea nuevos cruzándolos y mutándolos. No hay un número fijo de generaciones: la búsqueda continúa mientras siga mejorando y se detiene sola cuando pasa el tiempo indicado (y al menos 200 generaciones) sin encontrar un combo mejor. Cuando se estanca, sube la mutación para explorar combinaciones nuevas. Puedes pausarla, reanudarla o detenerla. Se respetan el coste en PA, los usos por turno y por objetivo, los hechizos con recarga (una vez por turno), las variantes y el alcance.|Each generation evaluates a population of combos, keeps the best ones and creates new ones by crossing and mutating them. There is no fixed number of generations: the search continues while it keeps improving and stops on its own after the set time (and at least 200 generations) without finding a better combo. When it stalls, mutation goes up to explore new combinations. You can pause, resume or stop it. AP cost, uses per turn and per target, spells with cooldown (once per turn), variants and range are respected.|Chaque génération évalue une population de combos, garde les meilleurs et en crée de nouveaux en les croisant et en les mutant. Il n'y a pas de nombre fixe de générations : la recherche continue tant qu'elle s'améliore et s'arrête seule après le temps indiqué (et au moins 200 générations) sans trouver de meilleur combo. Quand elle stagne, la mutation augmente pour explorer de nouvelles combinaisons. Tu peux la mettre en pause, la reprendre ou l'arrêter. Le coût en PA, les utilisations par tour et par cible, les sorts avec relance (une fois par tour), les variantes et la portée sont respectés.
Los hechizos que lanzas durante el turno aplican sus estados a los hechizos siguientes: características, potencia, daños, % de daños finales, PA extra, bonus de daño del propio hechizo (por ejemplo, Acumulación) y bajadas de resistencia del objetivo. El daño es el esperado (media del jet y probabilidad de crítico).|The spells you cast during the turn apply their states to the following spells: characteristics, power, damage, % final damage, extra AP, the spell's own damage bonus (for example, Accumulation) and target resistance reductions. Damage is the expected value (average roll and critical chance).|Les sorts lancés pendant le tour appliquent leurs états aux sorts suivants : caractéristiques, puissance, dommages, % de dommages finaux, PA en plus, bonus de dommages du sort lui-même (par exemple, Accumulation) et baisses de résistance de la cible. Les dégâts sont les dégâts espérés (moyenne du jet et probabilité de critique).
Supuestos: no se cuentan las penalizaciones de PA del turno siguiente, ni los efectos que dependen de otro estado, empujes o invocaciones. El arma se usa como mucho una vez por turno.|Assumptions: AP penalties for the next turn are not counted, nor effects that depend on another state, pushes or summons. The weapon is used at most once per turn.|Hypothèses : les pénalités de PA du tour suivant ne sont pas comptées, ni les effets qui dépendent d'un autre état, les poussées ou les invocations. L'arme est utilisée au plus une fois par tour.
Optimizador de combate|Combat optimizer|Optimiseur de combat
Busca la mejor partida completa en este tablero: dónde empezar, cuándo moverte y qué hechizo lanzar en qué casilla, turno a turno. Usa el mapa, los muñecos y las opciones de arriba.|Finds the best full fight on this board: where to start, when to move and which spell to cast on which cell, turn by turn. It uses the map, dummies and options above.|Cherche le meilleur combat complet sur ce plateau : où commencer, quand se déplacer et quel sort lancer sur quelle case, tour par tour. Utilise la carte, les poutchs et les options ci-dessus.
Turnos del combate|Fight turns|Tours du combat
Buscar la mejor partida|Find the best fight|Chercher le meilleur combat
Elegir también la casilla de inicio (fase de colocación)|Also choose the starting cell (placement phase)|Choisir aussi la case de départ (phase de placement)
Partidas jugadas|Fights played|Combats joués
Pulsa «Buscar la mejor partida». Cada candidato se juega entero con el motor del Simulador.|Press "Find the best fight". Each candidate is played in full with the Simulator engine.|Appuie sur « Chercher le meilleur combat ». Chaque candidat est joué en entier avec le moteur du Simulateur.
Cómo funciona|How it works|Comment ça marche
Midiendo la mejor partida con azar real…|Measuring the best fight with real randomness…|Mesure du meilleur combat avec un vrai hasard…
Daño esperado|Expected damage|Dégâts espérés
Colocación|Placement|Placement
Moverte|Move|Se déplacer
Ver en el tablero|Watch on the board|Voir sur le plateau
Abre el combate con esta colocación y juega la partida acción por acción.|Opens the fight with this placement and plays it action by action.|Ouvre le combat avec ce placement et joue le combat action par action.
Reproduciendo la mejor partida del optimizador…|Playing the optimizer's best fight…|Lecture du meilleur combat de l'optimiseur…
Fin de la partida del optimizador. Puedes seguir jugando desde aquí.|End of the optimizer's fight. You can keep playing from here.|Fin du combat de l'optimiseur. Tu peux continuer à jouer d'ici.
Un algoritmo genético juega cientos de partidas por segundo con las mismas reglas que el Simulador (alcance, línea de visión, placaje, empujes, glifos, trampas, invocaciones, portales, recargas, usos por turno y por objetivo) y se queda con las que hacen más daño. Cada partida es una lista de acciones por turno: moverte a una casilla o lanzar un hechizo sobre una casilla; las que ya no se pueden hacer se saltan. Si todos los muñecos caen antes del último turno, cada turno que sobra cuenta como un 5 % más de daño.|A genetic algorithm plays hundreds of fights per second with the same rules as the Simulator (range, line of sight, tackle, pushes, glyphs, traps, summons, portals, cooldowns, uses per turn and per target) and keeps the ones that deal the most damage. Each fight is a list of actions per turn: move to a cell or cast a spell on a cell; actions that are no longer possible are skipped. If every dummy falls before the last turn, each spare turn counts as 5 % more damage.|Un algorithme génétique joue des centaines de combats par seconde avec les mêmes règles que le Simulateur (portée, ligne de vue, tacle, poussées, glyphes, pièges, invocations, portails, relances, utilisations par tour et par cible) et garde ceux qui font le plus de dégâts. Chaque combat est une liste d'actions par tour : se déplacer sur une case ou lancer un sort sur une case ; celles qui ne sont plus possibles sont ignorées. Si tous les poutchs tombent avant le dernier tour, chaque tour restant compte comme 5 % de dégâts en plus.
Para comparar partidas sin que mande la suerte, el daño usa el jet medio y reparte los críticos según su probabilidad. Al terminar, la mejor partida se juega 100 veces con azar real y ves la media y el rango. Los muñecos no actúan y tus invocaciones juegan solas.|To compare fights without luck deciding, damage uses the average roll and spreads critical hits according to their chance. When it finishes, the best fight is played 100 times with real randomness and you see the mean and range. Dummies do not act and your summons play on their own.|Pour comparer les combats sans que la chance décide, les dégâts utilisent le jet moyen et répartissent les critiques selon leur probabilité. À la fin, le meilleur combat est joué 100 fois avec un vrai hasard et tu vois la moyenne et l'écart. Les poutchs n'agissent pas et tes invocations jouent seules.
«Ver en el tablero» abre el combate con esa colocación y reproduce la partida acción por acción.|"Watch on the board" opens the fight with that placement and replays it action by action.|« Voir sur le plateau » ouvre le combat avec ce placement et rejoue le combat action par action.
No hay hechizos utilizables con estos ajustes.|No usable spells with these settings.|Aucun sort utilisable avec ces réglages.
Detenido a mano en la generación|Stopped manually at generation|Arrêté manuellement à la génération
Terminado solo:|Finished on its own:|Terminé tout seul :
generaciones|generations|générations
sin encontrar un combo mejor|without finding a better combo|sans trouver de meilleur combo
mejor daño|best damage|meilleurs dégâts
Mejor daño|Best damage|Meilleurs dégâts
hechizos candidatos|candidate spells|sorts candidats
se detendrá tras|will stop after|s'arrêtera après
s sin mejora|s without improvement|s sans amélioration
respecto al anterior mejor|vs the previous best|par rapport au meilleur précédent
daño del combo|combo damage|dégâts du combo
usados|used|utilisés
de la vida del objetivo|of the target's life|de la vie de la cible
daño base acumulado|accumulated base damage|dommages de base cumulés
Aplica:|Applies:|Applique :
al objetivo|to the target|à la cible
daño a|damage to|dommages à
el hechizo|the spell|le sort
turnos|turns|tours
turno|turn|tour
Turno|Turn|Tour
de daño de empuje|pushback damage|dommages de poussée
de daño crítico|critical damage|dommages critiques
de daño|damage|dommages
% crítico|% critical|% critique
% resistencia a la tierra|% earth resistance|% résistance terre
% resistencia al agua|% water resistance|% résistance eau
% resistencia al aire|% air resistance|% résistance air
% resistencia al fuego|% fire resistance|% résistance feu
% resistencia neutral|% neutral resistance|% résistance neutre
de resistencia a los críticos|critical resistance|résistance aux critiques
de resistencia a críticos|critical resistance|résistance aux critiques
% de daños finales|% final damage|% de dommages finaux
% daños CaC|% melee damage|% dommages mêlée
% resistencia CaC|% melee resistance|% résistance mêlée
% daños distancia|% ranged damage|% dommages distance
% resistencia distancia|% ranged resistance|% résistance distance
% daños a los hechizos|% spell damage|% dommages aux sorts
mejor elem.|best elem.|meilleur élém.
robo|steal|vol
Neutro|Neutral|Neutre
Tierra|Earth|Terre
Fuego|Fire|Feu
Agua|Water|Eau
Aire|Air|Air
neutro|neutral|neutre
tierra|earth|terre
fuego|fire|feu
agua|water|eau
aire|air|air
mejor hechizo|best spell|meilleur sort
daño esperado|expected damage|dégâts espérés
daño por PA|damage per AP|dégâts par PA
contra un objetivo sin resistencias|against a target with no resistances|contre une cible sans résistances
cuerpo a cuerpo|melee|corps à corps
a distancia|ranged|à distance
fuera de alcance|out of range|hors de portée
variante:|variant:|variante :
jet|roll|jet
de media|on average|en moyenne
Curación esperada por robo de vida:|Expected healing from life steal:|Soin espéré par vol de vie :
Usos:|Uses:|Utilisations :
por turno|per turn|par tour
por objetivo|per target|par cible
cada|every|tous les
No hay hechizos de daño para este nivel.|No damage spells at this level.|Aucun sort de dégâts à ce niveau.
Principales|Main|Principales
Características|Characteristics|Caractéristiques
Puntos|Points|Points
Total|Total|Total
Pergaminos (+100 en cada una)|Scrolls (+100 in each)|Parchemins (+100 dans chacune)
Puntos de característica:|Characteristic points:|Points de caractéristiques :
te pasas|over the limit|dépassement
Secundarias|Secondary|Secondaires
Equipo|Gear|Équipement
Jet de los objetos|Item rolls|Jets des objets
Jet máximo|Max roll|Jet maximum
Jet medio|Average roll|Jet moyen
Jet mínimo|Min roll|Jet minimum
Vaciar|Clear|Vider
Toca una casilla para elegir el objeto. Nivel y clase se toman de la pestaña Daño; marca «Usar mi equipamiento» allí para calcular con estas características.|Tap a slot to choose the item. Level and class come from the Damage tab; tick "Use my equipment" there to calculate with these characteristics.|Touche un emplacement pour choisir l'objet. Le niveau et la classe viennent de l'onglet Dégâts ; coche « Utiliser mon équipement » là-bas pour calculer avec ces caractéristiques.
Daños|Damage|Dommages
Resistencias|Resistances|Résistances
Otras|Other|Autres
Prospección|Prospecting|Prospection
Iniciativa|Initiative|Initiative
Invocaciones|Summons|Invocations
Alcance|Range|Portée
alcance|range|portée
Huida|Dodge|Fuite
Placaje|Lock|Tacle
Pods|Pods|Pods
Curas|Heals|Soins
Neutrales|Neutral|Neutres
Críticos|Criticals|Critiques
Empuje|Pushback|Poussée
Neutral|Neutral|Neutre
% Crítico|% Critical|% Critique
Esquiva PA|AP Parry|Esquive PA
Retiro PA|AP Reduction|Retrait PA
Esquiva PM|MP Parry|Esquive PM
Retiro PM|MP Reduction|Retrait PM
% Armas|% Weapons|% Armes
% Hechizos|% Spells|% Sorts
% Cuerpo a cuerpo|% Melee|% Mêlée
% Distancia|% Ranged|% Distance
% Neutral|% Neutral|% Neutre
% Tierra|% Earth|% Terre
% Fuego|% Fire|% Feu
% Agua|% Water|% Eau
% Aire|% Air|% Air
Amuleto|Amulet|Amulette
Sombrero|Hat|Chapeau
Capa|Cloak|Cape
Cinturón|Belt|Ceinture
Botas|Boots|Bottes
Anillo|Ring|Anneau
Arma|Weapon|Arme
Escudo|Shield|Bouclier
Montura|Mount|Monture
Mascota|Pet|Familier
Trofeo|Trophy|Trophée
Mascota o montura|Pet or mount|Familier ou monture
Prismaradita, dofus o trofeo|Prysmaradite, dofus or trophy|Prysmaradite, dofus ou trophée
Dofus o trofeo|Dofus or trophy|Dofus ou trophée
Prisma o dofus|Prysma or dofus|Prysma ou dofus
vacío|empty|vide
Bonus de set|Set bonus|Bonus de panoplie
set|set|panoplie
El arma es a dos manos: no se puede llevar escudo.|The weapon is two-handed: you can't carry a shield.|L'arme est à deux mains : impossible de porter un bouclier.
requiere nivel|requires level|nécessite le niveau
piezas|pieces|pièces
sin bonus|no bonus|sans bonus
Sin sets activos.|No active sets.|Aucune panoplie active.
Arma:|Weapon:|Arme :
PdV que te faltan|HP you are missing|PdV qui te manquent
Para los hechizos que pegan según tus PdV faltantes o erosionados|For spells that hit based on your missing or eroded HP|Pour les sorts qui frappent selon tes PdV manquants ou érodés
Puntos de escudo del objetivo: absorben el daño antes que los PdV y no se erosionan|Target's shield points: they absorb damage before HP and are not eroded|Points de bouclier de la cible : ils absorbent les dégâts avant les PdV et ne sont pas érodés
% erosión|% erosion|% érosion
Parte del daño a PdV que se pierde de forma permanente. 10 % de base|Share of HP damage that is lost permanently. 10% by default|Part des dégâts aux PdV perdue définitivement. 10 % de base
Reenvío de daños|Damage reflection|Renvoi de dommages
Daño que el objetivo te devuelve por cada golpe directo|Damage the target sends back to you for each direct hit|Dégâts que la cible te renvoie à chaque coup direct
Contar glifos y trampas|Count glyphs and traps|Compter glyphes et pièges
Contar invocaciones|Count summons|Compter les invocations
glifos e invocaciones|glyphs and summons|glyphes et invocations
Daño que te devuelve el objetivo (reenvío):|Damage the target sends back (reflection):|Dégâts renvoyés par la cible (renvoi) :
Escudo que te da:|Shield it gives you:|Bouclier qu'il te donne :
puntos|points|points
por activación|per trigger|par déclenchement
dura|lasts|dure
de daño por turno|damage per turn|dommages par tour
no ataca|does not attack|n'attaque pas
invocación|summon|invocation
invoca|summons|invoque
Invoca|Summons|Invoque
Invocación:|Summon:|Invocation :
glifo|glyph|glyphe
Glifo|Glyph|Glyphe
Glifo:|Glyph:|Glyphe :
trampa|trap|piège
Trampa|Trap|Piège
Trampa:|Trap:|Piège :
escudo|shield|bouclier
de escudo|shield|de bouclier
Escudo:|Shield:|Bouclier :
% PdV erosionados del objetivo|% of target's eroded HP|% des PdV érodés de la cible
% PdV erosionados propios|% of your eroded HP|% de tes PdV érodés
% PdV que te faltan|% of your missing HP|% de tes PdV manquants
PdV erosionados|eroded HP|PdV érodés
glifos o invocación:|glyphs or summon:|glyphes ou invocation :
te devuelve por reenvío|reflected back to you|renvoyés vers toi
invocas a|you summon|tu invoques
coloca una trampa|places a trap|pose un piège
coloca un glifo|places a glyph|pose un glyphe
no hay casilla libre para invocar|no free cell to summon|aucune case libre pour invoquer
límite de invocaciones|summon limit|limite d'invocations
Límite de invocaciones|Summon limit|Limite d'invocations
activado|triggered|déclenché
el reenvío te quita|reflection costs you|le renvoi te retire
al muñeco|to dummy|au mannequin
Turno de los demás|Others' turn|Tour des autres
Controlar las invocaciones|Control summons|Contrôler les invocations
Controlas a|You control|Tu contrôles
muévela y lanza sus hechizos. «Pasar tu turno» sigue con la siguiente.|move it and cast its spells. "End your turn" moves on to the next one.|déplace-la et lance ses sorts. « Passer ton tour » passe à la suivante.
Turno de|Turn of|Tour de
lanza|casts|lance
le quita|costs it|lui retire
Golpe con el arma equipada|Hit with the equipped weapon|Coup avec l'arme équipée
zona|area|zone
por casilla|per cell|par case
Golpe con el arma equipada.|Hit with the equipped weapon.|Coup avec l'arme équipée.
Catálogo|Catalogue|Catalogue
Cerrar|Close|Fermer
Elige tu clase|Choose your class|Choisis ta classe
Cambiar de clase|Change class|Changer de classe
Tipo de objeto|Item type|Type d'objet
Buscar|Search|Chercher
Buscar objeto o set…|Search item or set…|Chercher un objet ou une panoplie…
Comparar|Compare|Comparer
Comparar con lo equipado|Compare with what's equipped|Comparer avec l'équipement porté
Legendarios|Legendary|Légendaires
Legendario|Legendary|Légendaire
Mostrar solo objetos legendarios|Show legendary items only|Afficher seulement les objets légendaires
Ordenar|Sort|Trier
Filtros|Filters|Filtres
Filtrar por características|Filter by characteristics|Filtrer par caractéristiques
Hasta mi nivel|Up to my level|Jusqu'à mon niveau
Todos|All|Tous
Ocultos|Hidden|Masqués
Elementales|Elemental|Élémentaires
Combate y utilidad|Combat and utility|Combat et utilitaire
Nivel ↓|Level ↓|Niveau ↓
Nivel ↑|Level ↑|Niveau ↑
Nombre A→Z|Name A→Z|Nom A→Z
Nombre Z→A|Name Z→A|Nom Z→A
Mayor en filtro|Highest in filter|Plus haut dans le filtre
Quitar filtros|Clear filters|Retirer les filtres
Mostrar más|Show more|Afficher plus
Pasa el cursor o toca un objeto para ver sus características.|Hover or tap an item to see its characteristics.|Survole ou touche un objet pour voir ses caractéristiques.
a dos manos|two-handed|à deux mains
Comparado con|Compared with|Comparé à
Condiciones:|Conditions:|Conditions :
Mostrar de nuevo|Show again|Afficher à nouveau
Ocultar|Hide|Masquer
Vitalidad: puntos invertidos|Vitality: points invested|Vitalité : points investis
Sabiduría: puntos invertidos|Wisdom: points invested|Sagesse : points investis
Fuerza: puntos invertidos|Strength: points invested|Force : points investis
Inteligencia: puntos invertidos|Intelligence: points invested|Intelligence : points investis
Suerte: puntos invertidos|Chance: points invested|Chance : points investis
Agilidad: puntos invertidos|Agility: points invested|Agilité : points investis
Simulador de combate|Combat simulator|Simulateur de combat
Lanza tus hechizos contra muñecos de entrenamiento, turno a turno.|Cast your spells at training dummies, turn by turn.|Lance tes sorts sur des mannequins d'entraînement, tour par tour.
Sonido: sí|Sound: on|Son : oui
Sonido: no|Sound: off|Son : non
Reiniciar|Restart|Recommencer
Muñeco (sin resistencias)|Dummy (no resistances)|Mannequin (sans résistances)
Monstruo elegido en Daño|Monster chosen in Damage|Monstre choisi dans Dégâts
Muñecos|Dummies|Mannequins
Mapa|Map|Carte
Sexo|Sex|Sexe
Masculino|Male|Masculin
Femenino|Female|Féminin
Entrenamiento|Training|Entraînement
Una variante de cada par|One variant of each pair|Une variante par paire
Colocar muñecos|Place dummies|Placer les mannequins
Listo|Done|Terminé
Toca un muñeco o a tu personaje para elegirlo y después una casilla libre para llevarlo allí (tu personaje solo va a las casillas de tu equipo, si el mapa las tiene). Pulsa «Listo» al terminar.|Tap a dummy or your character to select it, then a free cell to move it there (your character can only go to your team's cells, if the map has them). Press "Done" when finished.|Touche un mannequin ou ton personnage pour le choisir, puis une case libre pour l'y placer (ton personnage ne va que sur les cases de ton équipe, si la carte en a). Appuie sur « Terminé » à la fin.
Tablero de combate|Combat board|Plateau de combat
Pasar tu turno|End your turn|Passer ton tour
Pasar tu turno (barra espaciadora)|End your turn (space bar)|Passer ton tour (barre d'espace)
Orden de turnos|Turn order|Ordre des tours
Placaje de los muñecos|Dummies' lock|Tacle des mannequins
Placaje: pierdes|Lock: you lose|Tacle : tu perds
crítico|critical|critique
Daño esperado|Expected damage|Dégâts attendus
Puntos de acción|Action points|Points d'action
Puntos de movimiento|Movement points|Points de mouvement
Puntos de vida|Health points|Points de vie
pasa|passes|passe
Elige un hechizo y toca una casilla azul para lanzarlo; las grises están a tu alcance pero algo tapa la línea de visión, y al pasar el ratón ves la zona en naranja. Los bloques de piedra y las criaturas cortan la línea de visión y el agua no se puede pisar pero deja ver. Sin hechizo elegido, pasa el ratón por una casilla verde para ver la ruta y los PM que cuesta, y tócala para moverte. Los hechizos sin daño se lanzan sobre ti al pulsarlos. Los muñecos no actúan: solo reciben golpes. Con «Colocar muñecos» puedes ponerlos donde quieras. Tus características y tus PA («PA disponibles» del optimizador) salen de la pestaña Daño, y tus PM y alcance de tu equipo si lo usas (si no, 6 PM), con los estados marcados. Cada golpe tira el jet y el crítico al azar. Atajos: barra espaciadora para pasar el turno, 1–9 para elegir hechizo y Esc para soltarlo.|Pick a spell and tap a blue cell to cast it; grey cells are in range but something blocks line of sight, and hovering shows the area in orange. Stone blocks and creatures cut line of sight; water can't be walked on but you can see across it. With no spell selected, hover a green cell to see the path and its MP cost, and tap it to move. Spells without damage are cast on yourself when you press them. Dummies don't act: they only take hits. With "Place dummies" you can put them wherever you like. Your characteristics and AP ("Available AP" in the optimizer) come from the Damage tab, and your MP and range from your gear if you use it (otherwise 6 MP), with the ticked states. Each hit rolls damage and critical at random. Shortcuts: space bar to end the turn, 1–9 to pick a spell and Esc to drop it.|Choisis un sort et touche une case bleue pour le lancer ; les cases grises sont à portée mais quelque chose bloque la ligne de vue, et au survol la zone s'affiche en orange. Les blocs de pierre et les créatures coupent la ligne de vue ; l'eau ne se traverse pas mais laisse voir. Sans sort choisi, survole une case verte pour voir le chemin et les PM qu'il coûte, et touche-la pour te déplacer. Les sorts sans dégâts se lancent sur toi quand tu appuies dessus. Les mannequins n'agissent pas : ils encaissent seulement. Avec « Placer les mannequins », tu peux les mettre où tu veux. Tes caractéristiques et tes PA (« PA disponibles » de l'optimiseur) viennent de l'onglet Dégâts, et tes PM et ta portée de ton équipement si tu l'utilises (sinon 6 PM), avec les états cochés. Chaque coup tire le jet et le critique au hasard. Raccourcis : barre d'espace pour passer le tour, 1–9 pour choisir un sort et Échap pour le relâcher.
Este turno|This turn|Ce tour
Media por turno|Average per turn|Moyenne par tour
Mejor turno|Best turn|Meilleur tour
Registro|Log|Journal
muñecos sin resistencias|dummies with no resistances|mannequins sans résistances
muñeco|dummy|mannequin
Muñeco|Dummy|Mannequin
Ya usaste la otra variante|You already used the other variant|Tu as déjà utilisé l'autre variante
Disponible en|Available in|Disponible dans
Sin usos este turno|No uses left this turn|Plus d'utilisations ce tour
PA insuficientes|Not enough AP|PA insuffisants
No puedes lanzarlo ahí (alcance, línea o visión).|You can't cast it there (range, line or sight).|Impossible de le lancer ici (portée, ligne ou vue).
Ya no puedes lanzarlo más sobre este muñeco este turno.|You can't cast it on this dummy again this turn.|Tu ne peux plus le lancer sur ce mannequin ce tour-ci.
¡Golpe crítico!|Critical hit!|Coup critique !
Lanzas|You cast|Tu lances
empuja al muñeco|pushes dummy|pousse le mannequin
atrae al muñeco|pulls dummy|attire le mannequin
casillas|cells|cases
casilla|cell|case
empuje contra obstáculo:|collision damage:|dommages de poussée :
choque contra el muñeco|collision with dummy|collision avec le mannequin
choque contra un obstáculo:|collision with an obstacle:|collision avec un obstacle :
robo de vida:|life steal:|vol de vie :
(hasta el máximo)|(up to the maximum)|(jusqu'au maximum)
empuje|pushback|poussée
te teletransportas|you teleport|tu te téléportes
intercambio de sitio con|swap places with|échange de place avec
cruzas los portales|you go through the portals|tu traverses les portails
teletransporta a|teleports|téléporte
coloca un portal|places a portal|pose un portail
desactiva un portal|deactivates a portal|désactive un portail
a través de|through|à travers
portales:|portals:|portails :
explota|explodes|explose
muro sobre|wall on|mur sur
cura|heal|soin
te queda|you get|tu gardes
deja en|leaves on|laisse sur
un efecto|an effect|un effet
que se activa después|that triggers later|qui se déclenche plus tard
se activa|triggers|se déclenche
efecto retardado de|delayed effect of|effet retardé de
intercepta el golpe a|intercepts the hit on|intercepte le coup sur
el daño se reparte entre|the damage is shared among|les dommages sont partagés entre
activa la|activates the|active la
coloca una runa|places a rune|pose une rune
coloca un glifo aura|places an aura glyph|pose un glyphe-aura
Glifo aura:|Aura glyph:|Glyphe-aura :
Runa:|Rune:|Rune :
Bomba:|Bomb:|Bombe :
Portales:|Portals:|Portails :
activos|active|actifs
Muros:|Walls:|Murs :
Retardado:|Delayed:|Différé :
PA de los muñecos|Dummies' AP|PA des mannequins
PM de los muñecos|Dummies' MP|PM des mannequins
Esquiva PA/PM de los muñecos|Dummies' AP/MP dodge|Esquive PA/PM des mannequins
esquivado|dodged|esquivé
esquivados|dodged|esquivés
(robo)|(steal)|(vol)
Esquiva|Dodge|Esquive
retiro PA|AP reduction|retrait PA
retiro PM|MP reduction|retrait PM
esquiva PA|AP dodge|esquive PA
esquiva PM|MP dodge|esquive PM
combo|combo|combo
Portal (desactivado)|Portal (deactivated)|Portail (désactivé)
intercambias el sitio con el|you swap places with the|tu échanges ta place avec le
derrotado|defeated|vaincu
Toca una casilla azul.|Tap a blue cell.|Touche une case bleue.
en línea|in line|en ligne
en diagonal|diagonal|en diagonale
sin línea de visión|no line of sight|sans ligne de vue
No tienes PM suficientes.|You don't have enough MP.|Tu n'as pas assez de PM.
Fin del turno|End of turn|Fin du tour
Empezar combate|Start the fight|Lancer le combat
Colocación|Placement|Placement
Fase de colocación: toca una casilla azul para elegir dónde empiezas y pulsa «Empezar combate».|Placement phase: tap a blue cell to choose where you start, then press “Start the fight”.|Phase de placement : touche une case bleue pour choisir où tu commences, puis appuie sur « Lancer le combat ».
Fase de colocación: toca una casilla azul para elegir dónde empiezas y pulsa «Empezar combate». También puedes tocar un muñeco para moverlo.|Placement phase: tap a blue cell to choose where you start, then press “Start the fight”. You can also tap a dummy to move it.|Phase de placement : touche une case bleue pour choisir où tu commences, puis appuie sur « Lancer le combat ». Tu peux aussi toucher un mannequin pour le déplacer.
Iniciar la simulación|Start the simulation|Lancer la simulation
← Volver|← Back|← Retour
Chat|Chat|Chat
Pantalla completa|Full screen|Plein écran
El combate se abre a pantalla completa, como en el juego. «Volver» te trae aquí sin perder la partida.|The fight opens full screen, like in the game. “Back” brings you here without losing the game.|Le combat s'ouvre en plein écran, comme dans le jeu. « Retour » te ramène ici sans perdre la partie.
de daño.|damage.|dommages.
Tú|You|Toi
estados marcados|states ticked|états cochés
estado marcado|state ticked|état coché
contra|vs|contre
Turnos del combo|Combo turns|Tours du combo
Empezar en el turno 1 del combate (recarga inicial)|Start on turn 1 of the fight (initial cooldown)|Commencer au tour 1 du combat (relance initiale)
Mejores combos encontrados|Best combos found|Meilleurs combos trouvés
Elige uno de los mejores combos|Pick one of the best combos|Choisis un des meilleurs combos
Comparar con|Compare with|Comparer avec
Ninguno|None|Aucun
Copiar texto|Copy text|Copier le texte
Descargar JSON|Download JSON|Télécharger le JSON
Descargar imagen|Download image|Télécharger l'image
Texto copiado.|Text copied.|Texte copié.
No se pudo copiar: el navegador lo bloqueó.|Couldn't copy: the browser blocked it.|Copie impossible : le navigateur l'a bloquée.
JSON descargado.|JSON downloaded.|JSON téléchargé.
Preparando imagen…|Preparing image…|Préparation de l'image…
Imagen descargada.|Image downloaded.|Image téléchargée.
No se pudo crear la imagen.|Couldn't create the image.|Impossible de créer l'image.
Mientras busca guarda los 10 mejores combos distintos que ha encontrado (dos combos con los mismos hechizos en otro orden cuentan como uno, y se queda el mejor orden). Pulsa un número para ver ese combo, elige otro en «Comparar con» para verlos lado a lado y exporta lo que estás viendo como texto, JSON o imagen PNG.|While searching it keeps the 10 best distinct combos it has found (two combos with the same spells in a different order count as one, and the best order is kept). Press a number to view that combo, pick another in "Compare with" to see them side by side, and export what you're viewing as text, JSON or a PNG image.|Pendant la recherche, il garde les 10 meilleurs combos différents trouvés (deux combos avec les mêmes sorts dans un autre ordre comptent pour un, et le meilleur ordre est conservé). Appuie sur un numéro pour voir ce combo, choisis-en un autre dans « Comparer avec » pour les voir côte à côte et exporte ce que tu vois en texte, JSON ou image PNG.
Con varios turnos, el optimizador busca la secuencia completa: cada turno empieza con tus PA, los hechizos con recarga no vuelven a estar disponibles hasta que pasan sus turnos, la variante elegida se mantiene todo el combate y los estados que duran varios turnos siguen activos en los turnos siguientes. Si marcas «Empezar en el turno 1 del combate», también se cuenta la recarga inicial de cada hechizo.|With several turns, the optimizer searches the whole sequence: each turn starts with your AP, spells with a cooldown aren't available again until their turns have passed, the chosen variant is kept for the whole fight, and states that last several turns stay active in the following turns. If you tick "Start on turn 1 of the fight", each spell's initial cooldown is counted too.|Sur plusieurs tours, l'optimiseur cherche la séquence complète : chaque tour commence avec tes PA, les sorts avec relance ne redeviennent disponibles qu'une fois leurs tours écoulés, la variante choisie est gardée tout le combat et les états qui durent plusieurs tours restent actifs les tours suivants. Si tu coches « Commencer au tour 1 du combat », la relance initiale de chaque sort est aussi comptée.
«Solo en este» marca los hechizos que no aparecen en el otro.|"Only in this one" marks spells that don't appear in the other.|« Seulement dans celui-ci » marque les sorts absents de l'autre.
solo en este|only in this one|seulement dans celui-ci
recarga|cooldown|relance
sin hechizos útiles|no useful spells|aucun sort utile
Pulsa un número para verlo|Press a number to view it|Appuie sur un numéro pour le voir
en comparación|being compared|en comparaison
encontrado en la generación|found at generation|trouvé à la génération
generación|generation|génération
media por turno|average per turn|moyenne par tour
El combo|Combo|Le combo
hace|does|fait
respecto al combo|vs combo|par rapport au combo
, con|, with|, avec
frente a combo|vs combo|contre le combo
frente a|vs|contre
DoCombo · Optimizador de combo|DoCombo · Combo optimizer|DoCombo · Optimiseur de combo
PA por turno|AP per turn|PA par tour
distancia|distance|distance
objetivo:|target:|cible :
Diferencia: el combo|Difference: combo|Différence : le combo
de daño más que el combo|more damage than combo|dommages de plus que le combo
Otros combos guardados:|Other saved combos:|Autres combos enregistrés :
daño total|total damage|dégâts totaux
daño base|base damage|dommages de base
Estado|State|État
cayupi.github.io/DoCombo · daño esperado (media del jet y probabilidad de crítico)|cayupi.github.io/DoCombo · expected damage (average roll and critical chance)|cayupi.github.io/DoCombo · dégâts espérés (moyenne du jet et probabilité de critique)
Builds|Builds|Builds
Guardar la build actual|Save the current build|Enregistrer le build actuel
Nombre de la build|Build name|Nom du build
Guardar|Save|Enregistrer
Exportar|Export|Exporter
Código de la build actual|Current build code|Code du build actuel
Copiar código|Copy code|Copier le code
Copiar enlace|Copy link|Copier le lien
Importar|Import|Importer
Pega aquí un código|Paste a code here|Colle un code ici
Código para importar|Code to import|Code à importer
Mis builds|My builds|Mes builds
El código guarda clase, nivel, puntos de característica, pergaminos, jet y los 16 objetos. Las builds se guardan solo en este navegador: exporta el código para pasarlas a otro equipo o compartirlas.|The code stores class, level, characteristic points, scrolls, roll and all 16 items. Builds are saved only in this browser: export the code to move them to another device or share them.|Le code enregistre la classe, le niveau, les points de caractéristiques, les parchemins, le jet et les 16 objets. Les builds sont enregistrés uniquement dans ce navigateur : exporte le code pour les passer sur un autre appareil ou les partager.
Cargar|Load|Charger
Copiar|Copy|Copier
Borrar|Delete|Supprimer
Deshacer|Undo|Annuler
equipada|equipped|équipé
Código no válido|Invalid code|Code invalide
Copiar el código de|Copy the code of|Copier le code de
Aún no has guardado ninguna build.|You have not saved any builds yet.|Tu n'as encore enregistré aucun build.
Build recuperada.|Build restored.|Build restauré.
Escribe un nombre para la build.|Type a name for the build.|Écris un nom pour le build.
El navegador no deja guardar (¿modo privado?). Exporta el código para no perderla.|The browser does not allow saving (private mode?). Export the code so you do not lose it.|Le navigateur ne permet pas d'enregistrer (mode privé ?). Exporte le code pour ne pas le perdre.
Código copiado.|Code copied.|Code copié.
Enlace copiado: quien lo abra verá esta build.|Link copied: whoever opens it will see this build.|Lien copié : qui l'ouvre verra ce build.
No se pudo copiar solo: el código está seleccionado, cópialo con Ctrl+C.|Could not copy automatically: the code is selected, copy it with Ctrl+C.|Copie automatique impossible : le code est sélectionné, copie-le avec Ctrl+C.
Pega primero un código.|Paste a code first.|Colle d'abord un code.
Build importada. Guárdala con un nombre si quieres conservarla.|Build imported. Save it with a name if you want to keep it.|Build importé. Enregistre-le avec un nom si tu veux le garder.
El código no es válido: revisa que esté completo y sin erratas.|The code is not valid: check that it is complete and has no typos.|Le code n'est pas valide : vérifie qu'il est complet et sans faute de frappe.
El código es de una clase que no existe.|The code is for a class that does not exist.|Le code correspond à une classe qui n'existe pas.
DOFUS y sus gráficos, modelos y animaciones son propiedad exclusiva de Ankama Games. DoCombo es un proyecto de fans no oficial, gratuito y sin publicidad, sin relación con Ankama ni aprobado por ella. Datos de|DOFUS and its graphics, models and animations are the exclusive property of Ankama Games. DoCombo is an unofficial, free, ad-free fan project, not affiliated with or endorsed by Ankama. Data from|DOFUS, ses graphismes, modèles et animations sont la propriété exclusive d'Ankama Games. DoCombo est un projet de fan non officiel, gratuit et sans publicité, ni affilié ni approuvé par Ankama. Données issues de
`;
const li = L === 'en' ? 1 : 2;
const D = new Map();
for (const line of T.split('\n')) { const p = line.split('|'); if (p.length === 3 && p[0]) D.set(p[0], p[li]) }
const TAKEN = new Set(D.values());
// reglas con capturas: van antes de los fragmentos
const R = (L === 'en' ? [
  [/^Turno de (.+)\.$/, '$1\'s turn.'],
  [/^Build «(.+)» guardada\.$/, 'Build "$1" saved.'],
  [/^Build «(.+)» actualizada\.$/, 'Build "$1" updated.'],
  [/^Build «(.+)» borrada\.$/, 'Build "$1" deleted.'],
  [/^Build «(.+)» cargada\.$/, 'Build "$1" loaded.'],
  [/^Build «(.+)» cargada\. (\d+) objetos ya no existen y se dejaron vacíos\.$/, 'Build "$1" loaded. $2 items no longer exist and were left empty.'],
  [/^Build importada\. (\d+) objetos no existen en estos datos y se dejaron vacíos\.$/, 'Build imported. $1 items do not exist in this data and were left empty.'],
  [/^Código de «(.+)» copiado\.$/, 'Code of "$1" copied.'],
  [/^Faltan (\d+) jugadores para llenar la sala\.$/, '$1 more players needed to fill the room.'],
  [/^(\d+) s por turno$/, '$1 s per turn'],
  [/^Falta que (\d+) jugadores den listo\.$/, 'Waiting for $1 players to get ready.'],
  [/^Los equipos deben tener (\d+) jugador(?:es)? cada uno\.$/, 'Each team needs $1 player(s).'],
  [/^Todos listos\. La partida empieza en (\d+)…$/, 'Everyone is ready. The match starts in $1…'],
  [/^No hay salas (\d+v\d+) abiertas\.$/, 'No open $1 rooms.'],
  [/^Hechizos de (.+)$/, '$1 spells'],
  [/Puntos de característica: (.+?) de (.+?) usados/, 'Characteristic points: $1 of $2 used'],
  [/(\d) PA usados/, '$1 AP used'],
  [/daño del combo (\d+) en (\d+) turnos/, 'combo $1 damage over $2 turns'],
  [/daño del combo (\d+)/, 'combo $1 damage'],
  [/(\d) en (\d+) turnos/, '$1 over $2 turns'],
  [/(\d+) de (\d+) por ahora/, '$1 of $2 so far'],
  [/^Muñeco (\d+) seleccionado: toca una casilla libre para moverlo \(otro clic cancela\)\.$/, 'Dummy $1 selected: tap a free cell to move it (any other click cancels).'],
] : [
  [/^Turno de (.+)\.$/, 'Tour de $1.'],
  [/^Build «(.+)» guardada\.$/, 'Build « $1 » enregistré.'],
  [/^Build «(.+)» actualizada\.$/, 'Build « $1 » mis à jour.'],
  [/^Build «(.+)» borrada\.$/, 'Build « $1 » supprimé.'],
  [/^Build «(.+)» cargada\.$/, 'Build « $1 » chargé.'],
  [/^Build «(.+)» cargada\. (\d+) objetos ya no existen y se dejaron vacíos\.$/, "Build « $1 » chargé. $2 objets n'existent plus et ont été laissés vides."],
  [/^Build importada\. (\d+) objetos no existen en estos datos y se dejaron vacíos\.$/, "Build importé. $1 objets n'existent pas dans ces données et ont été laissés vides."],
  [/^Código de «(.+)» copiado\.$/, 'Code de « $1 » copié.'],
  [/^Faltan (\d+) jugadores para llenar la sala\.$/, 'Il manque $1 joueurs pour remplir le salon.'],
  [/^(\d+) s por turno$/, '$1 s par tour'],
  [/^Falta que (\d+) jugadores den listo\.$/, 'En attente de $1 joueurs prêts.'],
  [/^Los equipos deben tener (\d+) jugador(?:es)? cada uno\.$/, 'Chaque équipe doit avoir $1 joueur(s).'],
  [/^Todos listos\. La partida empieza en (\d+)…$/, 'Tout le monde est prêt. La partie commence dans $1…'],
  [/^No hay salas (\d+v\d+) abiertas\.$/, 'Aucun salon $1 ouvert.'],
  [/^Hechizos de ([AEIOUYaeiouy].*)$/, "Sorts d'$1"],
  [/^Hechizos de (.+)$/, 'Sorts de $1'],
  [/Puntos de característica: (.+?) de (.+?) usados/, 'Points de caractéristiques : $1 sur $2 utilisés'],
  [/daño del combo (\d+) en (\d+) turnos/, 'dégâts du combo $1 en $2 tours'],
  [/daño del combo (\d+)/, 'dégâts du combo $1'],
  [/(\d) en (\d+) turnos/, '$1 en $2 tours'],
  [/(\d+) de (\d+) por ahora/, "$1 sur $2 pour l'instant"],
  [/^Muñeco (\d+) seleccionado: toca una casilla libre para moverlo \(otro clic cancela\)\.$/, 'Mannequin $1 sélectionné : touche une case libre pour le déplacer (un autre clic annule).'],
]);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keys = [...D.keys()].filter(k => k.length > 1).sort((a, b) => b.length - a.length);
const FR = new RegExp('(?<![\\p{L}])(?:' + keys.map(esc).join('|') + ')(?![\\p{L}])', 'gu');
const cache = new Map();
function tr(s) {
  if (!s || !/\p{L}{2}/u.test(s)) return s;
  let c = cache.get(s); if (c !== undefined) return c;
  const t = s.trim();
  if (D.has(t)) c = s.replace(t, D.get(t));
  else if (TAKEN.has(t)) c = s;
  else {
    c = s; for (const [re, to] of R) c = c.replace(re, to);
    c = c.replace(FR, m => D.get(m));
  }
  if (cache.size > 5000) cache.clear();
  cache.set(s, c); cache.set(c, c);
  return c;
}
const ATTR = ['title', 'placeholder', 'aria-label', 'data-l'];
const skip = el => el && (el.closest('script,style,[data-noi18n]'));
function node(n) {
  if (n.nodeType === 3) { if (skip(n.parentElement)) return; const v = n.nodeValue, w = tr(v); if (w !== v) n.nodeValue = w; return }
  if (n.nodeType !== 1 || skip(n)) return;
  for (const a of ATTR) if (n.hasAttribute(a)) { const v = n.getAttribute(a), w = tr(v); if (w !== v) n.setAttribute(a, w) }
  const it = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let x; while ((x = it.nextNode())) {
    if (x.nodeType === 3) { if (skip(x.parentElement)) continue; const v = x.nodeValue, w = tr(v); if (w !== v) x.nodeValue = w }
    else for (const a of ATTR) if (x.hasAttribute(a)) { const v = x.getAttribute(a), w = tr(v); if (w !== v) x.setAttribute(a, w) }
  }
}
// lienzo (imagen exportada) y portapapeles (texto exportado)
const fT = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { return fT.call(this, typeof t === 'string' ? tr(t) : t, ...a) };
const mT = CanvasRenderingContext2D.prototype.measureText;
CanvasRenderingContext2D.prototype.measureText = function (t) { return mT.call(this, typeof t === 'string' ? tr(t) : t) };
if (navigator.clipboard && navigator.clipboard.writeText) {
  const wt = navigator.clipboard.writeText.bind(navigator.clipboard);
  navigator.clipboard.writeText = t => wt(String(t).split('\n').map(tr).join('\n'));
}
function start() {
  document.title = tr(document.title);
  node(document.body);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') node(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v) { const w = tr(v); if (w !== v) m.target.setAttribute(m.attributeName, w) } }
      else for (const a of m.addedNodes) node(a);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
