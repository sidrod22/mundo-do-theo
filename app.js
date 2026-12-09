'use strict';
/* Mundo do Theo — jogos educativos (4 anos). Tudo offline, sem anúncios, sem coleta de dados. */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const rnd = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- preferências (ficam só no tablet) ---------- */
function load(k, d) { try { const v = localStorage.getItem('theo_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem('theo_' + k, JSON.stringify(v)); } catch (e) {} }
const state = { stars: load('stars', 0), voice: load('voice', true), sound: load('sound', true), limite: load('limite', 0),
  prog: load('prog', {}),     // vitórias por jogo: { cores: 3, ... }
  dific: load('dific', 0) };  // 0 = automática (sobe sozinha); 1, 2, 3 = fixa

/* ---------- voz ---------- */
// No app Android (APK) a fala usa o TTS nativo do tablet; no navegador, a Web Speech API.
const CAP = window.Capacitor;
const NATIVO = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const TTS = NATIVO ? ((CAP.Plugins && CAP.Plugins.TextToSpeech) || (CAP.registerPlugin && CAP.registerPlugin('TextToSpeech'))) : null;
let vozPt = null;
function escolherVoz() {
  const vs = speechSynthesis.getVoices();
  vozPt = vs.find(v => /pt[-_]BR/i.test(v.lang)) || vs.find(v => /^pt/i.test(v.lang)) || null;
}
if (!TTS && 'speechSynthesis' in window) { escolherVoz(); speechSynthesis.onvoiceschanged = escolherVoz; }

/* Voz gravada pelo pai: cada frase fica no tablet (IndexedDB), chave = texto exato da frase. */
const vozes = new Map();   // texto -> URL do áudio
let dbVoz = null;
function idb() {
  return dbVoz || (dbVoz = new Promise((res, rej) => {
    const r = indexedDB.open('theo_voz', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('frases');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
function vozCarregar() {
  return idb().then(db => new Promise(res => {
    const c = db.transaction('frases').objectStore('frases').openCursor();
    c.onsuccess = () => { const k = c.result; if (!k) return res(); vozes.set(k.key, URL.createObjectURL(k.value)); k.continue(); };
    c.onerror = () => res();
  })).catch(() => {});
}
function vozGravar(txt, blob) {
  return idb().then(db => new Promise((res, rej) => {
    const t = db.transaction('frases', 'readwrite');
    if (blob) t.objectStore('frases').put(blob, txt); else t.objectStore('frases').delete(txt);
    t.oncomplete = () => {
      if (vozes.has(txt)) URL.revokeObjectURL(vozes.get(txt));
      if (blob) vozes.set(txt, URL.createObjectURL(blob)); else vozes.delete(txt);
      res();
    };
    t.onerror = () => rej(t.error);
  }));
}
vozCarregar();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

let tocando = null;
function pararFala() {
  if (tocando) { tocando.pause(); tocando = null; }
  if (TTS) TTS.stop().catch(() => {}); else if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function tocarGravacao(txt) {
  const url = vozes.get(txt); if (!url) return false;
  pararFala(); tocando = new Audio(url); tocando.play().catch(() => {});
  return true;
}
function falar(txt) {
  if (!state.voice) return;
  if (tocarGravacao(txt)) return;
  if (tocando) { tocando.pause(); tocando = null; }
  if (TTS) { TTS.stop().catch(() => {}).then(() => TTS.speak({ text: txt, lang: 'pt-BR', rate: 0.9, pitch: 1.15 })).catch(() => {}); return; }
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(txt);
  u.lang = 'pt-BR'; if (vozPt) u.voice = vozPt;
  u.rate = 0.9; u.pitch = 1.15;
  speechSynthesis.speak(u);
}

/* ---------- sons sintetizados (sem arquivos) ---------- */
let ctx = null;
function audio() { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } if (ctx && ctx.state === 'suspended') ctx.resume(); return ctx; }
function tom(freq, dur = .15, quando = 0, tipo = 'sine', vol = .2, forcar = false, freqFim = 0) {
  if (!state.sound && !forcar) return; const c = audio(); if (!c) return;
  const t = c.currentTime + quando, o = c.createOscillator(), g = c.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, t);
  if (freqFim) o.frequency.exponentialRampToValueAtTime(freqFim, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
}
const som = {
  acerto() { [523, 659, 784, 1047].forEach((f, i) => tom(f, .2, i * .09, 'triangle')); },
  erro() { tom(330, .18, 0, 'sine', .12); tom(262, .25, .15, 'sine', .12); },
  pop() { tom(500 + Math.random() * 500, .09, 0, 'square', .07); },
  clique() { tom(880, .06, 0, 'sine', .1); },
  vitoria() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tom(f, .25, i * .13, 'triangle', .18)); }
};

const PARABENS = ['Muito bem, Theo!', 'Isso aí!', 'Você é demais!', 'Uhuu! Acertou!', 'Mandou bem!', 'Que inteligente!'];
const QUASE = ['Quase! Tenta de novo.', 'Opa! Tenta outra vez.', 'Hmm... tenta de novo!'];

/* ---------- personagem original: Dino Teco ---------- */
const DINO = `<svg class="dino" viewBox="0 0 200 165" aria-hidden="true">
  <path d="M52 112 Q14 118 6 84 Q30 100 58 92 Z" fill="#5cd68c"/>
  <path d="M62 74 l10 -16 l10 14 l10 -18 l10 16 l10 -16 l8 18" fill="#ffa94d"/>
  <ellipse cx="95" cy="108" rx="50" ry="38" fill="#5cd68c"/>
  <ellipse cx="98" cy="118" rx="30" ry="22" fill="#c3f5d5"/>
  <rect x="70" y="128" width="17" height="28" rx="8" fill="#47c27a"/>
  <rect x="106" y="128" width="17" height="28" rx="8" fill="#47c27a"/>
  <ellipse cx="128" cy="86" rx="20" ry="26" fill="#5cd68c"/>
  <circle cx="146" cy="58" r="34" fill="#5cd68c"/>
  <circle cx="156" cy="50" r="10" fill="#fff"/><circle cx="158" cy="51" r="6" fill="#2b2b2b"/><circle cx="160" cy="48" r="2" fill="#fff"/>
  <circle cx="166" cy="70" r="6" fill="#ffb3c1"/>
  <path d="M150 76 Q164 86 176 72" stroke="#2b8a6e" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M140 102 q12 6 18 -4" stroke="#47c27a" stroke-width="8" fill="none" stroke-linecap="round"/>
</svg>`;

/* ---------- dados ---------- */
const CORES = [
  { n: 'vermelho', c: '#fa3c3c' }, { n: 'azul', c: '#3b82f6' }, { n: 'amarelo', c: '#ffd43b' },
  { n: 'verde', c: '#40c057' }, { n: 'laranja', c: '#ff922b' }, { n: 'roxo', c: '#9c36b5' }, { n: 'rosa', c: '#f783ac' }
];
const ANIMAIS = [
  { e: '🐶', n: 'o cachorro', s: 'au au au' }, { e: '🐱', n: 'o gato', s: 'miau' },
  { e: '🐄', n: 'a vaca', s: 'muuuu' }, { e: '🦆', n: 'o pato', s: 'quá quá quá' },
  { e: '🐔', n: 'a galinha', s: 'có có có' }, { e: '🐷', n: 'o porco', s: 'óinc óinc' },
  { e: '🐑', n: 'a ovelha', s: 'mééé' }, { e: '🐸', n: 'o sapo', s: 'croac croac' },
  { e: '🦁', n: 'o leão', s: 'roooar' }, { e: '🦖', n: 'o dinossauro', s: 'ROOOOAAAR' },
  { e: '🐴', n: 'o cavalo', s: 'iiirrí' }, { e: '🐤', n: 'o passarinho', s: 'piu piu' },
  { e: '🐘', n: 'o elefante' }, { e: '🦒', n: 'a girafa' }, { e: '🐰', n: 'o coelho' },
  { e: '🐢', n: 'a tartaruga' }, { e: '🦋', n: 'a borboleta' }, { e: '🦕', n: 'o dinossauro pescoçudo' }
];
const PALAVRAS = [
  { l: 'T', f: 'tê', p: 'THEO', e: '👦' }, { l: 'A', f: 'á', p: 'ABELHA', e: '🐝' },
  { l: 'B', f: 'bê', p: 'BOLA', e: '⚽' }, { l: 'C', f: 'cê', p: 'CACHORRO', e: '🐶' },
  { l: 'D', f: 'dê', p: 'DINOSSAURO', e: '🦖' }, { l: 'E', f: 'é', p: 'ELEFANTE', e: '🐘' },
  { l: 'G', f: 'gê', p: 'GATO', e: '🐱' }, { l: 'M', f: 'eme', p: 'MACACO', e: '🐵' },
  { l: 'O', f: 'ó', p: 'OVO', e: '🥚' }, { l: 'P', f: 'pê', p: 'PATO', e: '🦆' },
  { l: 'S', f: 'esse', p: 'SAPO', e: '🐸' }, { l: 'U', f: 'u', p: 'UVA', e: '🍇' }, { l: 'V', f: 'vê', p: 'VACA', e: '🐄' }
];
const QUEBRA = [
  { n: 'o Dino Teco', svg: true, cols: 2, rows: 1 },
  { n: 'o cachorrinho', e: '🐶', cols: 2, rows: 2 }, { n: 'o dinossauro', e: '🦖', cols: 2, rows: 2 },
  { n: 'a tartaruga', e: '🐢', cols: 2, rows: 2 }, { n: 'o leão', e: '🦁', cols: 2, rows: 2 },
  { n: 'o dinossauro pescoçudo', e: '🦕', cols: 2, rows: 2 }
];
const MAMAES = [
  { f: '🐶', m: '🐕', q: 'Cadê a mamãe do cachorrinho?', ok: 'Achou! A mamãe cachorra!' },
  { f: '🐱', m: '🐈', q: 'Cadê a mamãe do gatinho?', ok: 'Achou! A mamãe gata!' },
  { f: '🐣', m: '🐔', q: 'Cadê a mamãe do pintinho?', ok: 'Achou! A mamãe galinha!' },
  { f: '🐮', m: '🐄', q: 'Cadê a mamãe do bezerrinho?', ok: 'Achou! A mamãe vaca!' },
  { f: '🐷', m: '🐖', q: 'Cadê a mamãe do porquinho?', ok: 'Achou! A mamãe porca!' },
  { f: '🐴', m: '🐎', q: 'Cadê a mamãe do potrinho?', ok: 'Achou! A mamãe égua!' },
  { f: '🐵', m: '🐒', q: 'Cadê a mamãe do macaquinho?', ok: 'Achou! A mamãe macaca!' },
  { f: '🐰', m: '🐇', q: 'Cadê a mamãe do coelhinho?', ok: 'Achou! A mamãe coelha!' },
  { f: '🐛', m: '🦋', q: 'Cadê a mamãe da lagartinha?', ok: 'Achou! A mamãe borboleta!' },
  { f: '🥚', m: '🦖', q: 'De quem é esse ovinho?', ok: 'Achou! A mamãe dinossauro!' }
];
const ACHAR = [
  { e: '🦴', n: 'o osso' }, { e: '⚽', n: 'a bola' }, { e: '🔑', n: 'a chave' }, { e: '🧸', n: 'o ursinho' },
  { e: '🍎', n: 'a maçã' }, { e: '👟', n: 'o tênis' }, { e: '🥕', n: 'a cenoura' }, { e: '🍌', n: 'a banana' },
  { e: '🐞', n: 'a joaninha' }, { e: '🍄', n: 'o cogumelo' }, { e: '🎈', n: 'o balão' }, { e: '🧦', n: 'a meia' }
];
const CENARIO = ['🌳', '🌲', '🌷', '🌼', '🌻', '🍂', '🌿', '🌵'];
const COMIDAS = [
  { a: '🐰', n: 'o coelho', c: '🥕', cn: 'cenoura' }, { a: '🐶', n: 'o cachorro', c: '🦴', cn: 'osso' },
  { a: '🐵', n: 'o macaco', c: '🍌', cn: 'banana' }, { a: '🐱', n: 'o gato', c: '🐟', cn: 'peixe' },
  { a: '🐭', n: 'o ratinho', c: '🧀', cn: 'queijo' }, { a: '🐄', n: 'a vaca', c: '🌾', cn: 'capim' },
  { a: '🐼', n: 'o panda', c: '🎋', cn: 'bambu' }, { a: '🐔', n: 'a galinha', c: '🌽', cn: 'milho' },
  { a: '🐻', n: 'o urso', c: '🍯', cn: 'mel' }, { a: '🐿️', n: 'o esquilo', c: '🌰', cn: 'castanha' }
];
/* Pares parecidos para o nível difícil do "Qual é diferente?". */
const PARECIDOS = [['🐶', '🐕'], ['🐱', '🐈'], ['🍎', '🍏'], ['🦖', '🦕'], ['🌸', '🌷'], ['🚗', '🚙'], ['⚽', '🏀'], ['🐔', '🐤'], ['🌞', '🌝'], ['🐢', '🐊']];
const FIGURAS = ['🦖', '🐶', '🍎', '⭐', '🦴', '🎈', '🌸', '🐱', '🚗', '🍌', '🐸', '🧸', '🍓', '🚀', '🐝'];
/* Álbum: um adesivo novo a cada 3 estrelas. */
const POR_ADESIVO = 3;
const ADESIVOS = [
  { e: '🦖', n: 'Dinossauro rex' }, { e: '🐶', n: 'Cachorrinho' }, { e: '🦕', n: 'Dinossauro pescoçudo' }, { e: '🥚', n: 'Ovo de dinossauro' },
  { e: '🐕‍🦺', n: 'Cachorro ajudante' }, { e: '🌋', n: 'Vulcão' }, { e: '🦴', n: 'Osso' }, { e: '🚀', n: 'Foguete' },
  { e: '🐢', n: 'Tartaruga' }, { e: '🌈', n: 'Arco-íris' }, { e: '🦁', n: 'Leão' }, { e: '🚒', n: 'Caminhão de bombeiro' },
  { e: '🐙', n: 'Polvo' }, { e: '⚽', n: 'Bola' }, { e: '🦄', n: 'Unicórnio' }, { e: '🐳', n: 'Baleia' },
  { e: '🚂', n: 'Trem' }, { e: '🦒', n: 'Girafa' }, { e: '🍦', n: 'Sorvete' }, { e: '🐧', n: 'Pinguim' },
  { e: '🚁', n: 'Helicóptero' }, { e: '🦈', n: 'Tubarão' }, { e: '🐘', n: 'Elefante' }, { e: '🏰', n: 'Castelo' },
  { e: '🦜', n: 'Papagaio' }, { e: '🚜', n: 'Trator' }, { e: '🐊', n: 'Jacaré' }, { e: '🌙', n: 'Lua' },
  { e: '🦉', n: 'Coruja' }, { e: '🏆', n: 'Troféu' }
];

/* ---------- frases: as mesmas usadas nos jogos e na tela "Gravar minha voz" ---------- */
const nomeP = w => w.p === 'THEO' ? 'Theo' : w.p.toLowerCase();
const F = {
  oi: 'Oi, Theo! Eu sou o Dino Teco. Vamos brincar?',
  oiHome: 'Oi, Theo! Eu sou o Dino Teco! Escolhe um jogo!',
  vitoria: 'Parabéns, Theo! Você ganhou uma estrela!',
  descanso: 'Hora de descansar, Theo! O Dino Teco também vai dormir. Até mais tarde!',
  vozLigada: 'Voz ligada!',
  corPergunta: c => `Cadê a cor ${c.n}? Toque nela!`,
  corCerto: c => `Isso! ${cap(c.n)}!`,
  contarIntro: 'Quantos dinossauros tem aqui? Toque em cada um para contar!',
  contarPergunta: 'Quantos dinossauros?',
  contarCerto: q => `Isso! ${q === 1 ? 'Um dinossauro' : q + ' dinossauros'}!`,
  memoria: 'Vire as cartas e ache os pares iguais!',
  sombraIntro: 'O Detetive Bolinha precisa da sua ajuda! De quem é essa sombra?',
  sombraPergunta: 'De quem é essa sombra?',
  sombraCerto: a => `Isso, detetive! É ${a.n}!`,
  letraPergunta: w => `${w.f}, de ${nomeP(w)}! Toque na letra ${w.f}.`,
  letraCerto: w => `Isso! ${w.f}, de ${nomeP(w)}!`,
  animaisIntro: 'Toque nos bichos para ouvir o som deles!',
  animalSom: a => `${cap(a.n)} faz: ${a.s}!`,
  baloes: 'Estoure os balões! Vamos contar até dez!',
  quebraIntro: 'Arraste as peças para o lugar certo e monte a figura!',
  quebraCerto: p => `Uhuu! Você montou ${p.n}!`,
  bandaIntro: 'Escuta o Dino Teco e toca igual!',
  bandaVez: 'Sua vez!',
  bandaDeNovo: 'Escuta de novo!',
  acharPergunta: o => `O Detetive Bolinha perdeu ${o.n}! Me ajuda a achar?`,
  acharCerto: o => `Achou ${o.n}! Muito bem, detetive!`,
  pintarIntro: 'Escolha uma cor e toque no desenho para pintar!',
  pintarFim: 'Que lindo! Você é um artista!',
  cuidarBanho: 'O Dino Teco está sujinho! Esfregue para dar banho!',
  cuidarLimpo: 'Que cheiroso!',
  cuidarDentes: 'Agora vamos escovar os dentes! Esfregue os dentes do Dino!',
  cuidarDentesOk: 'Dentes brilhando!',
  cuidarComida: 'O Dino está com fome! Toque na comida para dar para ele!',
  nham: 'Nham nham!',
  labIntro: 'Leve o Bolinha até o osso! Arraste com o dedo.',
  labCerto: 'Achou o osso! Au au!',
  formasIntro: 'Arraste cada forma para o buraco certo!',
  formaNome: f => `${cap(f.n)}!`,
  seqPergunta: 'O que vem depois?',
  tamGrande: 'Toque no grande!',
  tamPequeno: 'Toque no pequeno!',
  tamGrandeOk: 'Isso! O grande!',
  tamPequenoOk: 'Isso! O pequeno!',
  numPergunta: q => `Cadê o número ${q}?`,
  numCerto: q => `Isso! O número ${q}!`,
  difPergunta: 'Qual é diferente? Toque nele!',
  difCerto: 'Achou o diferente!',
  comidaPergunta: c => `O que ${c.n} come?`,
  comidaCerto: c => `Isso! ${cap(c.n)} come ${c.cn}!`,
  ossosPergunta: q => `Dê ${q === 1 ? 'um osso' : q + ' ossos'} para o Bolinha! Depois toque em pronto.`,
  ossosCerto: 'Au au! Obrigado, Theo!',
  ossosFalta: 'Falta osso! Conta de novo.',
  ossosSobra: 'Tem osso demais! Tira um.',
  nivelSobe: 'Você subiu de nível! Agora ficou mais difícil!',
  adesivoNovo: 'Você ganhou um adesivo novo para o seu álbum!',
  album: 'Esse é o seu álbum de adesivos! Ganhe estrelas para conseguir mais!',
  adesivoNome: a => `${a.n}!`
};
function catalogo() {
  const grupos = [
    { t: 'Essenciais (comece por aqui)', f: [F.oi, F.oiHome, F.vitoria, ...PARABENS, ...QUASE,
      ...Array.from({ length: 10 }, (_, i) => String(i + 1)), F.contarPergunta, F.sombraPergunta, F.bandaVez, F.bandaDeNovo, F.descanso, F.vozLigada] },
    { t: 'Começo dos jogos', f: [F.contarIntro, F.memoria, F.sombraIntro, F.animaisIntro, F.baloes, F.quebraIntro, F.bandaIntro] },
    { t: 'Cores', f: CORES.flatMap(c => [F.corPergunta(c), F.corCerto(c)]) },
    { t: 'Estrelas, níveis e álbum', f: [F.nivelSobe, F.adesivoNovo, F.album, ...ADESIVOS.map(F.adesivoNome)] },
    { t: 'Contar', f: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(F.contarCerto) },
    { t: 'Letras', f: PALAVRAS.flatMap(w => [F.letraPergunta(w), F.letraCerto(w)]) },
    { t: 'Animais', f: ANIMAIS.filter(a => a.s).map(F.animalSom) },
    { t: 'Detetive (sombras)', f: ANIMAIS.map(F.sombraCerto) },
    { t: 'Quebra-cabeça', f: QUEBRA.map(F.quebraCerto) },
    { t: 'Mamães', f: MAMAES.flatMap(p => [p.q, p.ok]) },
    { t: 'Achar (Detetive Bolinha)', f: ACHAR.flatMap(o => [F.acharPergunta(o), F.acharCerto(o)]) },
    { t: 'Pintar', f: [F.pintarIntro, F.pintarFim] },
    { t: 'Cuidar do Dino', f: [F.cuidarBanho, F.cuidarLimpo, F.cuidarDentes, F.cuidarDentesOk, F.cuidarComida, F.nham] },
    { t: 'Labirinto', f: [F.labIntro, F.labCerto] },
    { t: 'Formas', f: [F.formasIntro, ...FORMAS.map(F.formaNome)] },
    { t: 'O que vem depois?', f: [F.seqPergunta] },
    { t: 'Grande e pequeno', f: [F.tamGrande, F.tamPequeno, F.tamGrandeOk, F.tamPequenoOk] },
    { t: 'Números', f: Array.from({ length: 10 }, (_, i) => i + 1).flatMap(q => [F.numPergunta(q), F.numCerto(q)]) },
    { t: 'Qual é diferente?', f: [F.difPergunta, F.difCerto] },
    { t: 'Comida dos bichos', f: COMIDAS.flatMap(c => [F.comidaPergunta(c), F.comidaCerto(c)]) },
    { t: 'Ossinhos do Bolinha', f: [...Array.from({ length: 10 }, (_, i) => F.ossosPergunta(i + 1)), F.ossosCerto, F.ossosFalta, F.ossosSobra] }
  ];
  const vistos = new Set();
  grupos.forEach(g => { g.f = g.f.filter(t => !vistos.has(t) && vistos.add(t)); });
  return grupos;
}

/* ---------- infraestrutura de telas ---------- */
let limpezas = [], travado = false, jogoAtual = null, emDescanso = false, inicioSessao = Date.now();
function aoSair(fn) { limpezas.push(fn); }
function depois(fn, ms) { const t = setTimeout(fn, ms); aoSair(() => clearTimeout(t)); }
function tela(html, cls = '') {
  limpezas.forEach(f => f()); limpezas = [];
  pararFala();
  $$('.confete').forEach(c => c.remove());
  app.innerHTML = `<div class="tela ${cls}">${html}</div>`;
  return app.firstElementChild;
}
const topo = t => `<div class="topo"><button class="btn-casa" aria-label="Início">🏠</button><div class="titulo">${t}</div><div class="estrelas">⭐ ${state.stars}</div></div>`;
function ligarCasa(el) { const b = $('.btn-casa', el); if (b) b.onclick = () => { som.clique(); home(); }; }

function confete(qtd = 30) {
  const cores = ['#ff6b6b', '#ffd43b', '#4cc9a0', '#4dabf7', '#f783ac', '#9775fa', '#ff922b'];
  for (let i = 0; i < qtd; i++) {
    const c = document.createElement('div');
    c.className = 'confete';
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = rnd(cores);
    c.style.setProperty('--d', (1.2 + Math.random() * 1.4) + 's');
    c.style.setProperty('--x', (Math.random() * 200 - 100) + 'px');
    c.style.animationDelay = Math.random() * .3 + 's';
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 3200);
  }
}

/* Jogo em rodadas: monta uma pergunta por vez e termina com a vitória. */
function rodadas(total, montar) {
  let n = 0;
  const prox = () => { n++; if (n > total) { vitoria(); return; } travado = false; montar(n, prox); };
  prox();
}
function montarEscolha(o) {
  const el = tela(topo(o.titulo) +
    `<div class="pergunta">${o.pergunta}<button class="btn-ouvir" aria-label="Ouvir de novo">🔊</button></div>` +
    (o.palco || '') +
    `<div class="opcoes">${o.ops.map((op, i) => `<button class="opcao" data-i="${i}">${o.render(op)}</button>`).join('')}</div>`);
  ligarCasa(el);
  const ouvir = () => falar(o.fala);
  $('.btn-ouvir', el).onclick = ouvir;
  depois(ouvir, 350);
  $$('.opcao', el).forEach(b => b.onclick = () => {
    if (travado) return;
    if (o.certo(o.ops[b.dataset.i])) {
      travado = true; b.classList.add('certo'); som.acerto(); confete(18);
      falar(o.falaCerto || rnd(PARABENS));
      depois(o.prox, 2300);
    } else {
      som.erro(); b.classList.add('balanca'); setTimeout(() => b.classList.remove('balanca'), 500);
      falar(rnd(QUASE));
    }
  });
  return el;
}

/* ---------- telas ---------- */
function inicio() {
  const el = tela(`<div class="splash">${DINO}<h1>Mundo do Theo</h1><button class="btn play">▶ Vamos brincar!</button></div>`);
  $('.play', el).onclick = () => {
    audio(); som.clique(); telaCheia();
    home();
    falar(F.oi);
  };
}

const JOGOS = [
  { id: 'cores', nome: 'Cores', emoji: '🎨', cor: '#ff6b6b', fn: jogoCores },
  { id: 'contar', nome: 'Contar', emoji: '🦕', cor: '#40c057', fn: jogoContar },
  { id: 'memoria', nome: 'Memória', emoji: '🃏', cor: '#7b6cff', fn: jogoMemoria },
  { id: 'detetive', nome: 'Detetive', emoji: '🔍', cor: '#ff922b', fn: jogoSombras },
  { id: 'letras', nome: 'Letras', emoji: '🔤', cor: '#4dabf7', fn: jogoLetras },
  { id: 'animais', nome: 'Animais', emoji: '🐶', cor: '#f783ac', fn: jogoAnimais, livre: true },
  { id: 'baloes', nome: 'Balões', emoji: '🎈', cor: '#22b8cf', fn: jogoBaloes },
  { id: 'quebra', nome: 'Montar', emoji: '🧩', cor: '#12b886', fn: jogoQuebra },
  { id: 'mamae', nome: 'Mamães', emoji: '🐣', cor: '#f59f00', fn: jogoMamae },
  { id: 'banda', nome: 'Banda', emoji: '🥁', cor: '#e64980', fn: jogoBanda },
  { id: 'achar', nome: 'Achar', emoji: '🔎', cor: '#845ef7', fn: jogoAchar },
  { id: 'pintar', nome: 'Pintar', emoji: '🖍️', cor: '#fd7e14', fn: jogoPintar, livre: true },
  { id: 'cuidar', nome: 'Cuidar', emoji: '🛁', cor: '#3bc9db', fn: jogoCuidar, livre: true },
  { id: 'labirinto', nome: 'Labirinto', emoji: '🦴', cor: '#94d82d', fn: jogoLabirinto },
  { id: 'formas', nome: 'Formas', emoji: '🔺', cor: '#f06595', fn: jogoFormas },
  { id: 'sequencia', nome: 'Depois?', emoji: '❓', cor: '#5c7cfa', fn: jogoSequencia },
  { id: 'tamanho', nome: 'Tamanho', emoji: '🐘', cor: '#868e96', fn: jogoTamanho },
  { id: 'numeros', nome: 'Números', emoji: '🔢', cor: '#fab005', fn: jogoNumeros },
  { id: 'diferente', nome: 'Diferente', emoji: '👀', cor: '#be4bdb', fn: jogoDiferente },
  { id: 'comida', nome: 'Comida', emoji: '🥕', cor: '#fd7e14', fn: jogoComida },
  { id: 'ossos', nome: 'Ossinhos', emoji: '🦴', cor: '#a9773f', fn: jogoOssos }
];

/* ---------- progressão: cada jogo sobe de nível a cada 2 vitórias (até 3) ---------- */
const nivelDe = id => state.dific || Math.min(3, 1 + Math.floor((state.prog[id] || 0) / 2));
const nivel = () => nivelDe(jogoAtual ? jogoAtual.id : '');
const pelo = (nv, a, b, c) => [a, b, c][nv - 1];   // escolhe o valor do nível 1, 2 ou 3
const adesivosGanhos = () => Math.min(ADESIVOS.length, Math.floor(state.stars / POR_ADESIVO));
const estrelinhas = nv => `<span class="card-nivel">${'★'.repeat(nv)}<i>${'★'.repeat(3 - nv)}</i></span>`;

function home() {
  jogoAtual = null;
  const el = tela(`
    <div class="topo"><button class="btn-pais" aria-label="Área dos pais">⚙️</button><div class="titulo">Mundo do Theo</div><button class="estrelas btn-album" aria-label="Álbum de adesivos">⭐ ${state.stars} 📒</button></div>
    <div class="hero">${DINO}<div class="balao-fala">Oi, Theo! Vamos brincar?</div></div>
    <div class="grade">${JOGOS.map(j => `<button class="card" data-id="${j.id}" style="--c:${j.cor}"><span class="card-emoji">${j.emoji}</span><span class="card-nome">${j.nome}</span>${j.livre ? '' : estrelinhas(nivelDe(j.id))}</button>`).join('')}</div>`, 'home');
  $$('.card', el).forEach(b => b.onclick = () => { som.clique(); abrir(JOGOS.find(j => j.id === b.dataset.id)); });
  $('.hero', el).onclick = () => falar(F.oiHome);
  $('.btn-album', el).onclick = () => { som.clique(); album(); };
  segurar($('.btn-pais', el), areaPais);
}
function abrir(j) { jogoAtual = j; j.fn(); }

function vitoria() {
  const j = jogoAtual;
  const nvAntes = nivelDe(j.id), adAntes = adesivosGanhos();
  state.stars++; save('stars', state.stars);
  state.prog[j.id] = (state.prog[j.id] || 0) + 1; save('prog', state.prog);
  const subiu = nivelDe(j.id) > nvAntes, novo = adesivosGanhos() > adAntes ? ADESIVOS[adesivosGanhos() - 1] : null;
  const el = tela(`<div class="vitoria">${DINO}<h1>Parabéns, Theo!</h1><div class="estrela-grande">⭐</div>
    <p class="sub">Você ganhou uma estrela! Agora tem ${state.stars}.</p>
    ${subiu ? `<p class="sub nivel-sobe">⬆️ Subiu de nível! ${estrelinhas(nivelDe(j.id))}</p>` : ''}
    ${novo ? `<button class="adesivo-novo" aria-label="Ver álbum"><span>${novo.e}</span>Adesivo novo!</button>` : ''}
    <div class="botoes"><button class="btn de-novo">🔁 De novo</button><button class="btn sec casa">🏠 Início</button></div></div>`);
  som.vitoria(); confete(60);
  depois(() => falar(F.vitoria), 300);
  if (novo) depois(() => falar(F.adesivoNovo), 3300);
  else if (subiu) depois(() => falar(F.nivelSobe), 3300);
  if (novo) $('.adesivo-novo', el).onclick = () => { som.clique(); album(); };
  $('.de-novo', el).onclick = () => { som.clique(); abrir(j); };
  $('.casa', el).onclick = () => { som.clique(); home(); };
}

function album() {
  const n = adesivosGanhos(), falta = POR_ADESIVO - state.stars % POR_ADESIVO;
  const el = tela(topo('Meu álbum') + `<div class="album">${ADESIVOS.map((a, i) => i < n
      ? `<button class="adesivo" data-i="${i}">${a.e}</button>`
      : `<div class="adesivo vazio">❔</div>`).join('')}</div>
    <p class="sub">${n >= ADESIVOS.length ? 'Álbum completo! 🏆' : `Mais ${falta} ⭐ para o próximo adesivo!`}</p>`);
  ligarCasa(el);
  depois(() => falar(F.album), 300);
  $$('.adesivo[data-i]', el).forEach(b => b.onclick = () => {
    b.classList.remove('pula'); void b.offsetWidth; b.classList.add('pula');
    som.pop(); falar(F.adesivoNome(ADESIVOS[b.dataset.i]));
  });
}

/* ---------- jogos ---------- */
function jogoCores() {
  const nv = nivel();
  rodadas(5, (n, prox) => {
    const ops = shuffle(CORES).slice(0, pelo(nv, 3, n < 3 ? 3 : 4, n < 3 ? 4 : 5));
    const alvo = rnd(ops);
    montarEscolha({
      titulo: 'Cores', prox, ops,
      pergunta: `Cadê o <b style="color:${alvo.c}">${alvo.n.toUpperCase()}</b>?`,
      fala: F.corPergunta(alvo),
      render: c => `<span class="cor" style="--c:${c.c}"></span>`,
      certo: c => c === alvo,
      falaCerto: F.corCerto(alvo)
    });
  });
}

function jogoContar() {
  const nv = nivel();
  rodadas(5, (n, prox) => {
    const max = pelo(nv, Math.min(1 + n, 5), Math.min(2 + n, 8), Math.min(5 + n, 10));
    const q = 1 + Math.floor(Math.random() * max);
    const nums = new Set([q]);
    while (nums.size < 3) nums.add(1 + Math.floor(Math.random() * Math.max(max, 4)));
    const bichos = Array.from({ length: q }, () => rnd(['🦕', '🦖']));
    const el = montarEscolha({
      titulo: 'Contar', prox, ops: shuffle([...nums]),
      pergunta: 'Quantos dinossauros?',
      fala: n === 1 ? F.contarIntro : F.contarPergunta,
      palco: `<div class="palco">${bichos.map(b => `<span class="bicho">${b}</span>`).join('')}</div>`,
      render: x => `<span class="num">${x}</span>`,
      certo: x => x === q,
      falaCerto: F.contarCerto(q)
    });
    let c = 0;
    $$('.bicho', el).forEach(b => b.onclick = () => {
      if (b.classList.contains('contado')) return;
      c++; b.classList.add('contado'); b.dataset.n = c; som.pop(); falar(String(c));
    });
  });
}

function jogoMemoria() {
  const pares0 = pelo(nivel(), 3, 4, 6);
  const figs = shuffle(['🐶', '🦖', '🦕', '🦴', '🥚', '🌋', '🐕', '🌳']).slice(0, pares0);
  const cartas = shuffle([...figs, ...figs]);
  const colunas = pares0 === 3 ? 3 : pares0 === 6 && innerWidth > innerHeight ? 6 : 4;
  const el = tela(topo('Memória') + `<div class="memoria" style="grid-template-columns:repeat(${colunas}, 1fr);max-width:min(${colunas * 205}px, ${colunas === 6 ? 150 : 115}vh)">${cartas.map((f, i) =>
    `<button class="carta" data-i="${i}"><div class="carta-in"><div class="face verso">🐾</div><div class="face frente">${f}</div></div></button>`).join('')}</div>`);
  ligarCasa(el);
  depois(() => falar(F.memoria), 300);
  let abertas = [], pares = 0, ocupado = false;
  $$('.carta', el).forEach(c => c.onclick = () => {
    if (ocupado || c.classList.contains('virada')) return;
    som.clique(); c.classList.add('virada'); abertas.push(c);
    if (abertas.length < 2) return;
    const [a, b] = abertas; abertas = [];
    if (cartas[a.dataset.i] === cartas[b.dataset.i]) {
      pares++;
      depois(() => {
        a.classList.add('par'); b.classList.add('par'); som.acerto(); confete(12); falar(rnd(PARABENS));
        if (pares === figs.length) depois(vitoria, 1800);
      }, 450);
    } else {
      ocupado = true;
      depois(() => { a.classList.remove('virada'); b.classList.remove('virada'); ocupado = false; }, 1100);
    }
  });
}

function jogoSombras() {
  const seq = shuffle(ANIMAIS).slice(0, 5), extras = pelo(nivel(), 2, 2, 3);
  rodadas(5, (n, prox) => {
    const alvo = seq[n - 1];
    const ops = shuffle([alvo, ...shuffle(ANIMAIS.filter(a => a.e !== alvo.e)).slice(0, extras)]);
    montarEscolha({
      titulo: 'Detetive', prox, ops,
      pergunta: 'De quem é essa sombra?',
      fala: n === 1 ? F.sombraIntro : F.sombraPergunta,
      palco: `<div class="palco-sombra"><span class="detetive">🐶🔍</span><span class="sombra">${alvo.e}</span></div>`,
      render: a => `<span class="emoji-op">${a.e}</span>`,
      certo: a => a === alvo,
      falaCerto: F.sombraCerto(alvo)
    });
  });
}

function jogoLetras() {
  const seq = [PALAVRAS[0], ...shuffle(PALAVRAS.slice(1)).slice(0, 4)];  // começa sempre com T de Theo
  const extras = pelo(nivel(), 2, 2, 3);
  rodadas(5, (n, prox) => {
    const w = seq[n - 1];
    const ops = shuffle([w, ...shuffle(PALAVRAS.filter(x => x.l !== w.l)).slice(0, extras)]);
    montarEscolha({
      titulo: 'Letras', prox, ops,
      pergunta: `Cadê a letra <b class="destaque">${w.l}</b>?`,
      fala: F.letraPergunta(w),
      palco: `<div class="palco-letra"><span class="emoji-grande">${w.e}</span><span class="palavra"><b>${w.p[0]}</b>${w.p.slice(1)}</span></div>`,
      render: x => `<span class="letra">${x.l}</span>`,
      certo: x => x === w,
      falaCerto: F.letraCerto(w)
    });
  });
}

function jogoAnimais() {
  const lista = ANIMAIS.filter(a => a.s);
  const el = tela(topo('Animais') + `<div class="pergunta">Que som eles fazem?</div>` +
    `<div class="animais">${lista.map((a, i) => `<button class="animal" data-i="${i}"><span>${a.e}</span><span>${cap(a.n.split(' ').slice(1).join(' '))}</span></button>`).join('')}</div>`);
  ligarCasa(el);
  depois(() => falar(F.animaisIntro), 300);
  $$('.animal', el).forEach(b => b.onclick = () => {
    const a = lista[b.dataset.i];
    b.classList.remove('fala'); void b.offsetWidth; b.classList.add('fala');
    som.pop(); falar(F.animalSom(a));
  });
}

function jogoBaloes() {
  const meta = 10, nv = nivel(); let estourados = 0;
  const el = tela(topo('Balões') + `<div class="pergunta">Estoure os balões! <span class="contador">0</span></div><div class="ceu"></div>`);
  ligarCasa(el);
  depois(() => falar(F.baloes), 300);
  const ceu = $('.ceu', el), cont = $('.contador', el);
  const cria = () => {
    const b = document.createElement('button');
    b.className = 'balao';
    b.style.setProperty('--c', rnd(CORES).c);
    b.style.left = (4 + Math.random() * 80) + '%';
    b.style.setProperty('--d', (pelo(nv, 6, 5, 3.8) + Math.random() * pelo(nv, 3, 3, 2)) + 's');
    b.addEventListener('animationend', () => b.remove());
    b.addEventListener('pointerdown', () => {
      if (estourados >= meta) return;
      const r = b.getBoundingClientRect(), rc = ceu.getBoundingClientRect();
      const p = document.createElement('span');
      p.className = 'puf'; p.textContent = '💥';
      p.style.left = (r.left - rc.left) + 'px'; p.style.top = (r.top - rc.top) + 'px';
      ceu.appendChild(p); setTimeout(() => p.remove(), 450);
      b.remove(); som.pop();
      estourados++; cont.textContent = estourados; falar(String(estourados));
      if (estourados >= meta) { clearInterval(iv); depois(vitoria, 1300); }
    });
    ceu.appendChild(b);
  };
  cria();
  const iv = setInterval(cria, 900);
  aoSair(() => clearInterval(iv));
}

/* Quebra-cabeça: arrastar as peças até o lugar certo (encaixe generoso). */
function jogoQuebra() {
  const seq = [QUEBRA[0], ...shuffle(QUEBRA.slice(1)).slice(0, 2)], nv = nivel();
  rodadas(3, (n, prox) => {
    const base = seq[n - 1];
    // nível 1: 2 peças (Dino) / 4 peças; nível 2: 4 / 6; nível 3: 6 / 9
    const p = { ...base, cols: base.svg ? pelo(nv, 2, 2, 3) : pelo(nv, 2, 3, 3), rows: base.svg ? pelo(nv, 1, 2, 2) : pelo(nv, 2, 2, 3) };
    const el = tela(topo('Montar') + `<div class="quebra"><div class="tabuleiro"></div><div class="bandeja"></div></div>`);
    ligarCasa(el);
    if (n === 1) depois(() => falar(F.quebraIntro), 350);
    const tab = $('.tabuleiro', el), band = $('.bandeja', el);
    const paisagem = innerWidth > innerHeight;
    const S = Math.floor(paisagem ? Math.min(innerHeight * 0.6, innerWidth * 0.42) : Math.min(innerWidth * 0.78, innerHeight * 0.36));
    const w = S / p.cols, h = S / p.rows;
    const arte = (x, y) => `<div class="arte" style="width:${S}px;height:${S}px;left:${x}px;top:${y}px">${p.svg ? DINO.replace('class="dino"', 'class="arte-svg"') : `<span style="font-size:${Math.round(S * 0.8)}px">${p.e}</span>`}</div>`;
    tab.style.width = tab.style.height = S + 'px';
    let html = `<div class="fantasma">${arte(0, 0)}</div>`;
    const pecas = [];
    for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
      html += `<div class="slot" style="left:${c * w}px;top:${r * h}px;width:${w}px;height:${h}px"></div>`;
      pecas.push({ r, c });
    }
    tab.innerHTML = html;
    band.style.maxWidth = (S + 40) + 'px';
    let feitas = 0;
    shuffle(pecas).forEach(({ r, c }) => {
      const pc = document.createElement('div');
      pc.className = 'peca';
      pc.style.width = w + 'px'; pc.style.height = h + 'px';
      pc.innerHTML = arte(-c * w, -r * h);
      band.appendChild(pc);
      pc.addEventListener('pointerdown', e => {
        if (pc.classList.contains('encaixada') || travado) return;
        e.preventDefault(); audio();
        try { pc.setPointerCapture(e.pointerId); } catch (_) {}
        const b = pc.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top;
        pc.classList.add('arrastando'); pc.style.left = b.left + 'px'; pc.style.top = b.top + 'px';
        som.clique();
        const move = ev => { pc.style.left = (ev.clientX - dx) + 'px'; pc.style.top = (ev.clientY - dy) + 'px'; };
        const solta = () => {
          pc.removeEventListener('pointermove', move); pc.removeEventListener('pointerup', solta); pc.removeEventListener('pointercancel', solta);
          const t = tab.getBoundingClientRect(), pr = pc.getBoundingClientRect();
          pc.classList.remove('arrastando'); pc.style.left = pc.style.top = '';
          if (Math.hypot(pr.left - (t.left + c * w), pr.top - (t.top + r * h)) < Math.max(w, h) * 0.5) {
            pc.classList.add('encaixada'); pc.style.left = c * w + 'px'; pc.style.top = r * h + 'px';
            tab.appendChild(pc); som.acerto(); feitas++;
            if (feitas === pecas.length) {
              travado = true; tab.classList.add('pronto'); confete(40);
              depois(() => falar(F.quebraCerto(p)), 500);
              depois(prox, 3000);
            }
          } else tom(300, .12, 0, 'sine', .1);
        };
        pc.addEventListener('pointermove', move); pc.addEventListener('pointerup', solta); pc.addEventListener('pointercancel', solta);
      });
    });
  });
}

/* Cadê a mamãe? Ligar o filhote à mãe. */
function jogoMamae() {
  const seq = shuffle(MAMAES).slice(0, 5), extras = pelo(nivel(), 2, 2, 3);
  rodadas(5, (n, prox) => {
    const p = seq[n - 1];
    const ops = shuffle([p, ...shuffle(MAMAES.filter(x => x !== p)).slice(0, extras)]);
    montarEscolha({
      titulo: 'Mamães', prox, ops,
      pergunta: p.q,
      fala: p.q,
      palco: `<div class="palco-mamae"><span class="filhote">${p.f}</span><span class="coracao">❓</span></div>`,
      render: x => `<span class="emoji-op">${x.m}</span>`,
      certo: x => x === p,
      falaCerto: p.ok
    });
  });
}

/* Banda do Dino: o Dino toca uma sequência e o Theo repete. */
const PADS = [
  { e: '🥁', c: '#ff6b6b', toca: () => { tom(180, .35, 0, 'sine', .55, true, 50); tom(90, .2, 0, 'triangle', .3, true, 40); } },
  { e: '🔔', c: '#fcc419', toca: () => { tom(1319, .9, 0, 'sine', .22, true); tom(2637, .5, 0, 'sine', .06, true); } },
  { e: '🎺', c: '#4dabf7', toca: () => { tom(392, .45, 0, 'sawtooth', .09, true); tom(784, .45, 0, 'square', .03, true); } },
  { e: '🎹', c: '#51cf66', toca: () => { tom(523, .5, 0, 'triangle', .3, true); tom(1046, .3, 0, 'sine', .08, true); } }
];
function jogoBanda() {
  const el = tela(topo('Banda do Dino') + `<div class="pergunta banda-msg">🦕 Escuta...</div>
    <div class="banda">${PADS.map((p, i) => `<button class="pad" data-i="${i}" style="--c:${p.c}">${p.e}</button>`).join('')}</div>`);
  ligarCasa(el);
  const pads = $$('.pad', el), msg = $('.banda-msg', el);
  const tamanhos = pelo(nivel(), [1, 1, 2, 2, 3], [1, 2, 2, 3, 3], [2, 3, 3, 4, 4]);
  let rodada = 0, seq = [], pos = 0, ouvindo = true;
  const acende = i => { PADS[i].toca(); const b = pads[i]; b.classList.remove('aceso'); void b.offsetWidth; b.classList.add('aceso'); };
  const tocarSeq = atraso => {
    ouvindo = true; msg.textContent = '🦕 Escuta...';
    seq.forEach((i, k) => depois(() => acende(i), atraso + k * 800));
    depois(() => { ouvindo = false; pos = 0; msg.textContent = '👉 Sua vez!'; falar(F.bandaVez); }, atraso + seq.length * 800 + 150);
  };
  const nova = () => {
    if (rodada >= tamanhos.length) { vitoria(); return; }
    seq = Array.from({ length: tamanhos[rodada] }, () => Math.floor(Math.random() * PADS.length));
    tocarSeq(600);
  };
  pads.forEach(b => b.addEventListener('pointerdown', e => {
    e.preventDefault(); audio();
    const i = +b.dataset.i; acende(i);
    if (ouvindo) return;
    if (i === seq[pos]) {
      pos++;
      if (pos === seq.length) {
        ouvindo = true; rodada++;
        depois(() => { som.acerto(); confete(16); falar(rnd(PARABENS)); }, 450);
        depois(nova, 2600);
      }
    } else {
      ouvindo = true;
      depois(() => { falar(F.bandaDeNovo); tocarSeq(1300); }, 450);
    }
  }));
  depois(() => falar(F.bandaIntro), 300);
  depois(nova, 2600);
}

/* Achar: o Detetive Bolinha perdeu um objeto escondido na cena. */
function jogoAchar() {
  const seq = shuffle(ACHAR).slice(0, 5), extra = pelo(nivel(), -3, 0, 3);
  rodadas(5, (n, prox) => {
    const alvo = seq[n - 1];
    const paisagem = innerWidth > innerHeight;
    const cols = paisagem ? 6 : 4, linhas = paisagem ? 3 : 5;
    const total = Math.min(cols * linhas, 8 + n * 2 + extra);
    const outros = shuffle(ACHAR.filter(a => a !== alvo)).slice(0, Math.max(2, Math.min(3 + n + extra, 10))).map(a => a.e);
    const itens = shuffle([alvo.e, ...outros, ...Array.from({ length: total - 1 - outros.length }, () => rnd(CENARIO))]);
    const celulas = shuffle([...Array(cols * linhas).keys()]).slice(0, total);
    const el = tela(topo('Achar') +
      `<div class="pergunta">🐶🔍 Ache: <span class="alvo-achar">${alvo.e}</span><button class="btn-ouvir" aria-label="Ouvir de novo">🔊</button></div>
       <div class="cena">${itens.map((e, k) => {
         const cel = celulas[k], c = cel % cols, r = Math.floor(cel / cols);
         return `<button class="item" data-ok="${e === alvo.e ? 1 : 0}" style="left:${(c + .5) / cols * 100 + Math.random() * 6 - 3}%;top:${(r + .5) / linhas * 100 + Math.random() * 10 - 5}%;--r:${Math.round(Math.random() * 30 - 15)}deg">${e}</button>`;
       }).join('')}</div>`);
    ligarCasa(el);
    const ouvir = () => falar(F.acharPergunta(alvo));
    $('.btn-ouvir', el).onclick = ouvir;
    depois(ouvir, 350);
    $$('.item', el).forEach(b => b.onclick = () => {
      if (travado) return;
      if (b.dataset.ok === '1') {
        travado = true; b.classList.add('achou'); som.acerto(); confete(20);
        falar(F.acharCerto(alvo));
        depois(prox, 2600);
      } else {
        som.erro(); b.classList.remove('nao'); void b.offsetWidth; b.classList.add('nao');
      }
    });
  });
}

/* Arrastar com o dedo: a peça segue o dedo e, ao soltar, soltou(retângulo) decide se encaixa. */
function arrastavel(pc, soltou) {
  pc.classList.add('arrastavel');
  pc.addEventListener('pointerdown', e => {
    if (pc.classList.contains('encaixada') || travado) return;
    e.preventDefault(); audio();
    try { pc.setPointerCapture(e.pointerId); } catch (_) {}
    const b = pc.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top;
    pc.style.width = b.width + 'px'; pc.style.height = b.height + 'px';
    pc.classList.add('arrastando'); pc.style.left = b.left + 'px'; pc.style.top = b.top + 'px';
    som.clique();
    const move = ev => { pc.style.left = (ev.clientX - dx) + 'px'; pc.style.top = (ev.clientY - dy) + 'px'; };
    const solta = () => {
      pc.removeEventListener('pointermove', move); pc.removeEventListener('pointerup', solta); pc.removeEventListener('pointercancel', solta);
      const pr = pc.getBoundingClientRect();
      pc.classList.remove('arrastando'); pc.style.left = pc.style.top = '';
      soltou(pr);
    };
    pc.addEventListener('pointermove', move); pc.addEventListener('pointerup', solta); pc.addEventListener('pointercancel', solta);
  });
}
const centro = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const distancia = (a, b) => { const p = centro(a), q = centro(b); return Math.hypot(p.x - q.x, p.y - q.y); };

/* Pintar: escolher a cor e tocar nas partes do desenho. Sem certo ou errado. */
const DESENHOS = [
  `<svg viewBox="0 0 200 170">
    <path class="area" d="M52 112 Q14 118 6 84 Q30 100 58 92 Z"/>
    <path class="area" d="M62 74 l10 -16 l10 14 l10 -18 l10 16 l10 -16 l8 18 Z"/>
    <ellipse class="area" cx="95" cy="108" rx="50" ry="38"/>
    <ellipse class="area" cx="98" cy="118" rx="30" ry="22"/>
    <rect class="area" x="70" y="128" width="17" height="28" rx="8"/>
    <rect class="area" x="106" y="128" width="17" height="28" rx="8"/>
    <ellipse class="area" cx="128" cy="86" rx="20" ry="26"/>
    <circle class="area" cx="146" cy="58" r="34"/>
    <circle cx="156" cy="50" r="10" fill="#fff" stroke="#3d2c1e" stroke-width="2"/><circle cx="158" cy="51" r="6" fill="#2b2b2b"/>
    <circle class="area" cx="167" cy="70" r="7"/>
    <path d="M150 76 Q164 86 176 72" stroke="#3d2c1e" stroke-width="4" fill="none" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 200 200">
    <path class="area" d="M150 150 Q190 140 182 100 Q170 125 148 132 Z"/>
    <ellipse class="area" cx="100" cy="155" rx="56" ry="38"/>
    <rect class="area" x="66" y="170" width="20" height="26" rx="9"/>
    <rect class="area" x="114" y="170" width="20" height="26" rx="9"/>
    <circle class="area" cx="100" cy="82" r="50"/>
    <ellipse class="area" cx="50" cy="78" rx="18" ry="40" transform="rotate(18 50 78)"/>
    <ellipse class="area" cx="150" cy="78" rx="18" ry="40" transform="rotate(-18 150 78)"/>
    <circle class="area" cx="122" cy="62" r="14"/>
    <ellipse class="area" cx="100" cy="106" rx="26" ry="20"/>
    <rect class="area" x="62" y="126" width="76" height="12" rx="6"/>
    <circle cx="82" cy="74" r="7" fill="#2b2b2b"/><circle cx="118" cy="74" r="7" fill="#2b2b2b"/>
    <ellipse cx="100" cy="97" rx="10" ry="7" fill="#2b2b2b"/>
    <path d="M90 112 Q100 120 110 112" stroke="#3d2c1e" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 200 160">
    <rect class="area" x="2" y="2" width="196" height="156" rx="12"/>
    <circle class="area" cx="166" cy="32" r="17"/>
    <ellipse class="area" cx="48" cy="30" rx="26" ry="11"/>
    <path class="area" d="M24 146 L82 52 L118 52 L176 146 Z"/>
    <path class="area" d="M82 52 Q86 30 100 20 Q114 30 118 52 Q110 72 104 60 Q98 80 92 62 Q88 72 82 52 Z"/>
    <rect class="area" x="2" y="138" width="196" height="20" rx="6"/>
    <path class="area" d="M150 138 l6 -22 l6 22 Z"/>
    <circle class="area" cx="40" cy="132" r="7"/>
  </svg>`
];
const TINTAS = [...CORES.map(c => c.c), '#8d5524', '#ffffff', '#343a40'];
function jogoPintar() {
  let idx = Math.floor(Math.random() * DESENHOS.length), cor = TINTAS[1];
  const el = tela(topo('Pintar') + `<div class="pintar"><div class="tela-desenho"></div>
    <div class="tintas">${TINTAS.map((c, i) => `<button class="tinta ${i === 1 ? 'sel' : ''}" style="--c:${c}" data-c="${c}"></button>`).join('')}</div></div>
    <div class="botoes"><button class="btn sec outro">🔄 Outro desenho</button><button class="btn pronto">⭐ Pronto!</button></div>`);
  ligarCasa(el);
  const quadro = $('.tela-desenho', el);
  const mostra = () => {
    quadro.innerHTML = DESENHOS[idx];
    $$('.area', quadro).forEach(a => a.addEventListener('pointerdown', () => { a.style.fill = cor; som.pop(); }));
  };
  mostra();
  $$('.tinta', el).forEach(b => b.onclick = () => {
    $$('.tinta', el).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); cor = b.dataset.c; som.clique();
  });
  $('.outro', el).onclick = () => { som.clique(); idx = (idx + 1) % DESENHOS.length; mostra(); };
  $('.pronto', el).onclick = () => { confete(40); falar(F.pintarFim); depois(vitoria, 2200); };
  depois(() => falar(F.pintarIntro), 300);
}

/* Cuidar do Dino: banho (esfregar), dentes (esfregar) e comida (tocar). */
function jogoCuidar() {
  const el = tela(topo('Cuidar do Dino') + `<div class="pergunta cuidar-msg"></div>
    <div class="cuidar"><div class="cuidar-dino">${DINO}<div class="sujeira"></div></div><div class="comidas"></div></div>`);
  ligarCasa(el);
  const msg = $('.cuidar-msg', el), palco = $('.cuidar-dino', el), suj = $('.sujeira', el), comidas = $('.comidas', el);
  for (let i = 0; i < 8; i++) {
    const s = document.createElement('span'); s.className = 'lama';
    s.style.left = (20 + Math.random() * 60) + '%'; s.style.top = (25 + Math.random() * 55) + '%';
    suj.appendChild(s);
  }
  let etapa = 'banho', esfregou = 0, ultimo = 0;
  const META = { banho: 30, dentes: 22 };
  const esfrega = e => {
    if (etapa !== 'banho' && etapa !== 'dentes') return;
    const agora = Date.now(); if (agora - ultimo < 70) return; ultimo = agora;
    const r = palco.getBoundingClientRect();
    const b = document.createElement('span'); b.className = 'bolha';
    b.textContent = etapa === 'banho' ? rnd(['🫧', '🫧', '💧']) : '✨';
    b.style.left = (e.clientX - r.left) + 'px'; b.style.top = (e.clientY - r.top) + 'px';
    palco.appendChild(b); setTimeout(() => b.remove(), 900);
    esfregou++;
    if (etapa === 'banho') { suj.style.opacity = Math.max(0, 1 - esfregou / META.banho); if (esfregou % 6 === 0) som.pop(); }
    else if (esfregou % 5 === 0) tom(1500 + Math.random() * 400, .08, 0, 'sine', .06);
    if (esfregou >= META[etapa]) proxima();
  };
  palco.addEventListener('pointerdown', e => { e.preventDefault(); audio(); try { palco.setPointerCapture(e.pointerId); } catch (_) {} esfrega(e); });
  palco.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') esfrega(e); });
  const proxima = () => {
    if (etapa === 'banho') {
      etapa = 'pausa'; som.acerto(); confete(16); falar(F.cuidarLimpo); palco.classList.remove('com-espuma');
      depois(() => { etapa = 'dentes'; esfregou = 0; msg.textContent = '🪥 Escove os dentes!'; palco.classList.add('escovar'); falar(F.cuidarDentes); }, 2200);
    } else if (etapa === 'dentes') {
      etapa = 'pausa'; som.acerto(); confete(16); falar(F.cuidarDentesOk); palco.classList.remove('escovar');
      depois(() => {
        etapa = 'comida'; msg.textContent = '🍎 Dê comida para o Dino!'; falar(F.cuidarComida);
        let comeu = 0;
        comidas.innerHTML = shuffle(['🍎', '🥦', '🍌', '🥕', '🍗', '🍉']).slice(0, 3).map(c => `<button class="comida">${c}</button>`).join('');
        $$('.comida', comidas).forEach(b => b.onclick = () => {
          if (b.classList.contains('comeu')) return;
          b.classList.add('comeu'); som.pop(); falar(F.nham); comeu++;
          palco.classList.remove('mastiga'); void palco.offsetWidth; palco.classList.add('mastiga');
          if (comeu === 3) { travado = true; depois(vitoria, 1800); }
        });
      }, 2200);
    }
  };
  msg.textContent = '🧽 Dê banho no Dino!';
  palco.classList.add('com-espuma');
  depois(() => falar(F.cuidarBanho), 300);
}

/* Labirinto: levar o Bolinha até o osso arrastando o dedo de casa em casa. */
function gerarLabirinto(L, C) {
  const cel = Array.from({ length: L * C }, () => ({ n: 1, s: 1, l: 1, o: 1, v: 0 }));
  const pilha = [0]; cel[0].v = 1;
  while (pilha.length) {
    const i = pilha[pilha.length - 1], r = Math.floor(i / C), c = i % C;
    const viz = [[r - 1, c, 'n', 's'], [r + 1, c, 's', 'n'], [r, c - 1, 'o', 'l'], [r, c + 1, 'l', 'o']]
      .filter(([a, b]) => a >= 0 && a < L && b >= 0 && b < C && !cel[a * C + b].v);
    if (!viz.length) { pilha.pop(); continue; }
    const [a, b, d, o] = rnd(viz), j = a * C + b;
    cel[i][d] = 0; cel[j][o] = 0; cel[j].v = 1; pilha.push(j);
  }
  return cel;
}
function jogoLabirinto() {
  const paisagem = innerWidth > innerHeight;
  const tam = paisagem ? [[3, 4], [4, 6], [5, 7], [6, 8], [7, 10]] : [[4, 3], [6, 4], [7, 5], [8, 6], [10, 7]];
  const nv = nivel();
  rodadas(3, (n, prox) => {
    const [L, C] = tam[n - 1 + nv - 1];
    const cel = gerarLabirinto(L, C);
    const el = tela(topo('Labirinto') + `<div class="pergunta">🐶 ➜ 🦴</div><div class="lab-area"><div class="labirinto"></div></div>`);
    ligarCasa(el);
    if (n === 1) depois(() => falar(F.labIntro), 350);
    const area = $('.lab-area', el), lab = $('.labirinto', el);
    const ar = area.getBoundingClientRect();
    const T = Math.floor(Math.min(ar.width / C, ar.height / L, 150));
    lab.style.gridTemplateColumns = `repeat(${C}, ${T}px)`;
    lab.style.gridTemplateRows = `repeat(${L}, ${T}px)`;
    lab.innerHTML = cel.map((k, i) => {
      const r = Math.floor(i / C), c = i % C;
      const cls = ['casa', k.n && 'pn', k.o && 'po', c === C - 1 && k.l && 'pl', r === L - 1 && k.s && 'ps'].filter(Boolean).join(' ');
      return `<div class="${cls}" data-i="${i}">${i === L * C - 1 ? '<span class="osso">🦴</span>' : ''}</div>`;
    }).join('') + `<span class="cao" style="width:${T}px;height:${T}px;font-size:${Math.round(T * .68)}px">🐶</span>`;
    const cao = $('.cao', lab), casas = $$('.casa', lab);
    let pos = 0;
    const poe = () => { cao.style.transform = `translate(${(pos % C) * T}px, ${Math.floor(pos / C) * T}px)`; casas[pos].classList.add('rastro'); };
    poe();
    const tenta = e => {
      if (travado) return;
      const b = lab.getBoundingClientRect();
      const c = Math.floor((e.clientX - b.left) / T), r = Math.floor((e.clientY - b.top) / T);
      if (c < 0 || c >= C || r < 0 || r >= L) return;
      const pr = Math.floor(pos / C), pc = pos % C, k = cel[pos];
      let alvo = -1;
      if (r === pr - 1 && c === pc && !k.n) alvo = pos - C;
      else if (r === pr + 1 && c === pc && !k.s) alvo = pos + C;
      else if (c === pc - 1 && r === pr && !k.o) alvo = pos - 1;
      else if (c === pc + 1 && r === pr && !k.l) alvo = pos + 1;
      if (alvo < 0) return;
      pos = alvo; poe(); tom(600 + Math.random() * 200, .05, 0, 'sine', .06);
      if (pos === L * C - 1) {
        travado = true; som.acerto(); confete(30); falar(F.labCerto);
        depois(prox, 2600);
      }
    };
    lab.addEventListener('pointerdown', e => { e.preventDefault(); audio(); try { lab.setPointerCapture(e.pointerId); } catch (_) {} tenta(e); });
    lab.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') tenta(e); });
  });
}

/* Formas: arrastar cada forma até o buraco com o mesmo formato. */
const FORMAS = [
  { n: 'círculo', c: '#fa5252', d: '<circle cx="50" cy="50" r="44"/>' },
  { n: 'quadrado', c: '#4dabf7', d: '<rect x="8" y="8" width="84" height="84" rx="6"/>' },
  { n: 'triângulo', c: '#40c057', d: '<polygon points="50,6 96,92 4,92"/>' },
  { n: 'estrela', c: '#fcc419', d: '<polygon points="50,4 62,37 97,37 69,58 80,93 50,72 20,93 31,58 3,37 38,37"/>' },
  { n: 'coração', c: '#f06595', d: '<path d="M50 92 C18 68 2 46 16 24 C29 6 47 13 50 28 C53 13 71 6 84 24 C98 46 82 68 50 92 Z"/>' }
];
function jogoFormas() {
  const qtd = pelo(nivel(), [2, 3], [3, 4], [4, 5]);
  rodadas(2, (n, prox) => {
    const fs = shuffle(FORMAS).slice(0, qtd[n - 1]);
    const svg = (f, cor) => `<svg viewBox="0 0 100 100"><g fill="${cor}">${f.d}</g></svg>`;
    const el = tela(topo('Formas') + `<div class="formas">
      <div class="buracos">${shuffle(fs).map(f => `<div class="buraco" data-n="${f.n}">${svg(f, 'rgba(61,44,30,.28)')}</div>`).join('')}</div>
      <div class="pecas-formas">${shuffle(fs).map(f => `<div class="forma" data-n="${f.n}">${svg(f, f.c)}</div>`).join('')}</div></div>`);
    ligarCasa(el);
    if (n === 1) depois(() => falar(F.formasIntro), 350);
    let feitas = 0;
    $$('.forma', el).forEach(pc => arrastavel(pc, pr => {
      const buracos = $$('.buraco:not(.cheio)', el);
      let perto = null, melhor = Infinity;
      buracos.forEach(b => { const d = distancia(pr, b.getBoundingClientRect()); if (d < melhor) { melhor = d; perto = b; } });
      if (!perto || melhor > perto.getBoundingClientRect().width * 0.7) return;
      if (perto.dataset.n === pc.dataset.n) {
        perto.classList.add('cheio'); pc.classList.add('encaixada'); pc.style.width = pc.style.height = '';
        perto.appendChild(pc); som.acerto(); feitas++;
        falar(F.formaNome(FORMAS.find(f => f.n === pc.dataset.n)));
        if (feitas === fs.length) { travado = true; confete(40); depois(prox, 2400); }
      } else {
        som.erro(); falar(rnd(QUASE));
        perto.classList.remove('balanca'); void perto.offsetWidth; perto.classList.add('balanca');
      }
    }));
  });
}

/* O que vem depois? Completar a sequência. */
function jogoSequencia() {
  const FIGS = FIGURAS;
  const modelos = pelo(nivel(), ['AB', 'AB', 'AB', 'ABC', 'AB'], ['AB', 'AB', 'ABC', 'AAB', 'ABB'], ['ABC', 'AAB', 'ABB', 'ABAC', 'AABB']);
  rodadas(5, (n, prox) => {
    const m = modelos[n - 1];
    const usadas = shuffle(FIGS).slice(0, 3);
    const mapa = { A: usadas[0], B: usadas[1], C: usadas[2] };
    const tam = m.length === 2 ? 5 : Math.min(2 * m.length, 7);
    const seq = Array.from({ length: tam + 1 }, (_, i) => mapa[m[i % m.length]]);
    const certo = seq.pop();
    const ops = shuffle([...new Set([certo, ...usadas.filter(u => u !== certo), rnd(FIGS.filter(f => !usadas.includes(f)))])]).slice(0, 3);
    if (!ops.includes(certo)) ops[0] = certo;
    montarEscolha({
      titulo: 'O que vem depois?', prox, ops: shuffle(ops),
      pergunta: F.seqPergunta, fala: F.seqPergunta,
      palco: `<div class="sequencia">${seq.map(s => `<span>${s}</span>`).join('')}<span class="vazio">❓</span></div>`,
      render: x => `<span class="emoji-op">${x}</span>`,
      certo: x => x === certo
    });
  });
}

/* Grande e pequeno. */
function jogoTamanho() {
  const BICHOS = ['🐘', '🐶', '🦖', '🐱', '🐢', '🦁', '🐰', '🐻', '🚗', '🎈', '⚽', '🍎'];
  const seq = shuffle(BICHOS).slice(0, 6), nv = nivel();
  rodadas(6, (n, prox) => {
    const b = seq[n - 1], grande = nv === 3 ? Math.random() < .5 : n % 2 === 1;
    const tamanhos = nv === 1 || (nv === 2 && n <= 2) ? ['g', 'p'] : ['g', 'm', 'p'];
    const px = { g: 'clamp(96px, 14vw, 150px)', m: 'clamp(62px, 9vw, 96px)', p: 'clamp(34px, 5vw, 54px)' };
    montarEscolha({
      titulo: 'Grande e pequeno', prox, ops: shuffle(tamanhos),
      pergunta: grande ? 'Cadê o <b class="destaque">GRANDE</b>?' : 'Cadê o <b class="destaque">pequeno</b>?',
      fala: grande ? F.tamGrande : F.tamPequeno,
      render: t => `<span class="emoji-tam" style="font-size:${px[t]}">${b}</span>`,
      certo: t => t === (grande ? 'g' : 'p'),
      falaCerto: grande ? F.tamGrandeOk : F.tamPequenoOk
    });
  });
}

/* Números: reconhecer o número escrito (nos níveis 1 e 2 aparecem as maçãs para ajudar). */
function jogoNumeros() {
  const nv = nivel(), max = pelo(nv, 5, 9, 10), extras = pelo(nv, 2, 2, 3);
  const seq = shuffle(Array.from({ length: max }, (_, i) => i + 1)).slice(0, 5);
  rodadas(5, (n, prox) => {
    const q = seq[n - 1];
    const ops = new Set([q]);
    while (ops.size < extras + 1) ops.add(1 + Math.floor(Math.random() * max));
    montarEscolha({
      titulo: 'Números', prox, ops: shuffle([...ops]),
      pergunta: `Cadê o número <b class="destaque">${q}</b>?`,
      fala: F.numPergunta(q),
      palco: nv < 3 ? `<div class="palco macas">${'<span>🍎</span>'.repeat(q)}</div>` : '',
      render: x => `<span class="num">${x}</span>`,
      certo: x => x === q,
      falaCerto: F.numCerto(q)
    });
  });
}

/* Qual é diferente? Várias figuras iguais e uma diferente. */
function jogoDiferente() {
  const nv = nivel(), qtd = pelo(nv, 3, 4, 5);
  rodadas(5, (n, prox) => {
    let igual, dif;
    if (nv === 3 || (nv === 2 && n > 3)) [igual, dif] = shuffle(rnd(PARECIDOS));
    else [igual, dif] = shuffle(FIGURAS).slice(0, 2);
    const ops = shuffle([{ e: dif, d: true }, ...Array.from({ length: qtd - 1 }, () => ({ e: igual }))]);
    montarEscolha({
      titulo: 'Qual é diferente?', prox, ops,
      pergunta: 'Qual é <b class="destaque">diferente</b>?',
      fala: F.difPergunta,
      render: x => `<span class="emoji-op">${x.e}</span>`,
      certo: x => !!x.d,
      falaCerto: F.difCerto
    });
  });
}

/* Comida dos bichos: o que cada bicho come? */
function jogoComida() {
  const seq = shuffle(COMIDAS).slice(0, 5), extras = pelo(nivel(), 2, 2, 3);
  rodadas(5, (n, prox) => {
    const a = seq[n - 1];
    const ops = shuffle([a, ...shuffle(COMIDAS.filter(x => x !== a)).slice(0, extras)]);
    montarEscolha({
      titulo: 'Comida dos bichos', prox, ops,
      pergunta: `O que ${a.n.startsWith('a ') ? 'ela' : 'ele'} come?`,
      fala: F.comidaPergunta(a),
      palco: `<div class="palco-mamae"><span class="filhote">${a.a}</span><span class="coracao">😋</span></div>`,
      render: x => `<span class="emoji-op">${x.c}</span>`,
      certo: x => x === a,
      falaCerto: F.comidaCerto(a)
    });
  });
}

/* Ossinhos: dar a quantidade certa de ossos para o Bolinha e tocar em "Pronto". */
function jogoOssos() {
  const nv = nivel(), [mn, mx] = pelo(nv, [1, 3], [2, 6], [4, 10]);
  rodadas(5, (n, prox) => {
    const q = mn + Math.floor(Math.random() * (mx - mn + 1));
    const total = Math.min(q + 3, 12);
    const el = tela(topo('Ossinhos') + `
      <div class="pergunta">Dê <b class="destaque">${q}</b> ${q === 1 ? 'osso' : 'ossos'} 🦴<button class="btn-ouvir" aria-label="Ouvir de novo">🔊</button></div>
      <div class="ossos">
        <div class="pote-area"><span class="bolinha">🐶</span><div class="pote"></div><span class="conta-pote">0</span></div>
        <div class="monte">${'<button class="osso-b">🦴</button>'.repeat(total)}</div>
        <button class="btn pronto">✔ Pronto</button>
      </div>`);
    ligarCasa(el);
    const ouvir = () => falar(F.ossosPergunta(q));
    $('.btn-ouvir', el).onclick = ouvir;
    depois(ouvir, 350);
    const pote = $('.pote', el), monte = $('.monte', el), conta = $('.conta-pote', el);
    const qtd = () => pote.children.length;
    $$('.osso-b', el).forEach(o => o.onclick = () => {
      if (travado) return;
      if (o.parentNode === monte) { pote.appendChild(o); som.pop(); falar(String(qtd())); }
      else { monte.appendChild(o); tom(300, .1, 0, 'sine', .1); }
      conta.textContent = qtd();
    });
    $('.pronto', el).onclick = () => {
      if (travado) return;
      if (qtd() === q) {
        travado = true; som.acerto(); confete(30); $('.bolinha', el).classList.add('feliz');
        falar(F.ossosCerto); depois(prox, 2600);
      } else {
        som.erro(); falar(qtd() < q ? F.ossosFalta : F.ossosSobra);
        pote.classList.remove('balanca'); void pote.offsetWidth; pote.classList.add('balanca');
      }
    };
  });
}

/* ---------- gravar a voz do pai ---------- */
function telaGravar() {
  const grupos = catalogo();
  const lista = grupos.flatMap(g => g.f);
  let i = 0;
  const el = tela(`<div class="topo"><button class="btn-casa" aria-label="Voltar">⬅️</button><div class="titulo">Gravar minha voz</div><div class="estrelas prog"></div></div>
    <div class="gravar">
      <p class="dica">Toque em 🎙️, fale a frase com calma e toque em ⏹️ para terminar (para sozinho em 12 s). Depois ouça no ▶️; se não gostar, grave de novo. Frase sem gravação continua com a voz do robô. As gravações ficam só neste tablet.</p>
      ${grupos.map(g => `<h3>${g.t}</h3>` + g.f.map(t => `<div class="frase" data-i="${i++}"><span class="txt">${t}</span><button class="b-ouvir" aria-label="Ouvir">▶️</button><button class="b-gravar" aria-label="Gravar">🎙️</button><button class="b-apagar" aria-label="Apagar">🗑️</button></div>`).join('')).join('')}
    </div>`);
  $('.btn-casa', el).onclick = () => { som.clique(); areaPais(); };
  const prog = $('.prog', el);
  const atualizar = () => {
    prog.textContent = `🎙️ ${lista.filter(t => vozes.has(t)).length}/${lista.length}`;
    $$('.frase', el).forEach(r => r.classList.toggle('tem', vozes.has(lista[r.dataset.i])));
  };
  atualizar();

  let stream = null, rec = null;
  aoSair(() => { if (rec && rec.state !== 'inactive') rec.stop(); if (stream) stream.getTracks().forEach(t => t.stop()); });
  async function gravar(row) {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    if (!window.MediaRecorder || !navigator.mediaDevices) { alert('Este aparelho não permite gravar áudio aqui.'); return; }
    try {
      if (!stream) stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      alert('Não consegui usar o microfone. Libere o microfone para o app Mundo do Theo nas configurações do Android e tente de novo.');
      return;
    }
    pararFala();
    const txt = lista[row.dataset.i], btn = $('.b-gravar', row), partes = [];
    const r = new MediaRecorder(stream); rec = r;
    r.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
    r.onstop = () => {
      clearTimeout(lim); row.classList.remove('gravando'); btn.textContent = '🎙️';
      if (!partes.length) return;
      vozGravar(txt, new Blob(partes, { type: r.mimeType || 'audio/webm' }))
        .then(() => { atualizar(); tocarGravacao(txt); })
        .catch(() => alert('Não consegui salvar a gravação.'));
    };
    r.start();
    row.classList.add('gravando'); btn.textContent = '⏹️';
    const lim = setTimeout(() => { if (r.state === 'recording') r.stop(); }, 12000);
  }
  $$('.frase', el).forEach(row => {
    const txt = lista[row.dataset.i];
    $('.b-gravar', row).onclick = () => gravar(row);
    $('.b-ouvir', row).onclick = () => tocarGravacao(txt);
    $('.b-apagar', row).onclick = () => { if (confirm('Apagar esta gravação?')) vozGravar(txt, null).then(atualizar); };
  });
}

/* ---------- área dos pais (segurar 3 s) ---------- */
function segurar(btn, acao) {
  let t = null;
  const fim = () => { clearTimeout(t); btn.classList.remove('segurando'); };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.classList.add('segurando'); t = setTimeout(() => { fim(); acao(); }, 3000); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, fim));
  btn.addEventListener('contextmenu', e => e.preventDefault());
}

function areaPais() {
  const onoff = k => `<button class="tg ${state[k] ? '' : 'off'}" data-k="${k}">${state[k] ? 'Ligado' : 'Desligado'}</button>`;
  const el = tela(`<div class="topo"><button class="btn-casa" aria-label="Início">🏠</button><div class="titulo">Área dos pais</div><div style="width:68px"></div></div>
    <div class="pais">
      <div class="linha"><span>🗣️ Voz</span>${onoff('voice')}</div>
      <div class="linha"><span>🎵 Sons</span>${onoff('sound')}</div>
      <div class="linha"><span>🎙️ Minha voz (${vozes.size} frases)</span><button class="tg" id="gravar">Gravar</button></div>
      <div class="linha"><span>⏱️ Limite de tempo</span><select id="lim">${[0, 15, 20, 30, 45, 60].map(m => `<option value="${m}" ${state.limite == m ? 'selected' : ''}>${m ? m + ' min' : 'Sem limite'}</option>`).join('')}</select></div>
      <div class="linha"><span>📈 Dificuldade</span><select id="dific">${['Automática', 'Fácil', 'Médio', 'Difícil'].map((t, i) => `<option value="${i}" ${state.dific == i ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="linha"><span>⭐ Estrelas: ${state.stars} · 📒 Adesivos: ${adesivosGanhos()}/${ADESIVOS.length}</span><button class="tg" id="zerar">Zerar</button></div>
      <div class="linha"><span>📺 Tela cheia</span><button class="tg" id="cheia">Ativar</button></div>
      <p class="dica">Dificuldade automática: cada jogo sobe um nível (★) a cada 2 vitórias, até o nível 3. A cada ${POR_ADESIVO} estrelas o Theo ganha um adesivo no álbum (botão ⭐ 📒 da tela inicial).</p>
      <h3 class="prog-tit">Progresso por jogo</h3>
      <div class="prog-lista">${JOGOS.filter(j => !j.livre).map(j => `<div class="prog-item"><span>${j.emoji} ${j.nome}</span><span>${state.prog[j.id] || 0} ${(state.prog[j.id] || 0) === 1 ? 'vitória' : 'vitórias'} · ${estrelinhas(nivelDe(j.id))}</span></div>`).join('')}</div>
      <p class="dica">Para abrir esta área, segure o ⚙️ da tela inicial por 3 segundos. Quando o limite de tempo acaba, o app mostra a tela "Hora de descansar"; segure o 🔒 por 3 segundos para liberar.</p>
    </div>`);
  ligarCasa(el);
  $$('.tg[data-k]', el).forEach(b => b.onclick = () => {
    const k = b.dataset.k; state[k] = !state[k]; save(k, state[k]);
    b.textContent = state[k] ? 'Ligado' : 'Desligado'; b.classList.toggle('off', !state[k]);
    if (k === 'voice' && state.voice) falar(F.vozLigada);
    if (k === 'sound') som.acerto();
  });
  $('#lim', el).onchange = e => { state.limite = +e.target.value; save('limite', state.limite); inicioSessao = Date.now(); };
  $('#dific', el).onchange = e => { state.dific = +e.target.value; save('dific', state.dific); areaPais(); };
  $('#zerar', el).onclick = () => {
    if (!confirm('Zerar estrelas, adesivos e níveis de todos os jogos?')) return;
    state.stars = 0; save('stars', 0); state.prog = {}; save('prog', {}); areaPais();
  };
  $('#cheia', el).onclick = telaCheia;
  $('#gravar', el).onclick = () => { som.clique(); telaGravar(); };
}

function descanso() {
  emDescanso = true;
  const el = tela(`<div class="descanso">${DINO}<div class="zzz">💤</div><h1>Hora de descansar, Theo!</h1>
    <p class="sub">O Dino Teco também vai dormir. Até mais tarde!</p>
    <button class="btn-pais" aria-label="Liberar (pais)">🔒</button></div>`);
  depois(() => falar(F.descanso), 300);
  segurar($('.btn-pais', el), () => { emDescanso = false; inicioSessao = Date.now(); home(); });
}
setInterval(() => {
  if (state.limite > 0 && !emDescanso && Date.now() - inicioSessao > state.limite * 60000) descanso();
}, 15000);

/* ---------- tela cheia, botão voltar, offline ---------- */
function telaCheia() {
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  if (!NATIVO && !standalone && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
}
// O botão "voltar" do Android volta para o início em vez de fechar o app.
history.pushState(null, '', location.href);
addEventListener('popstate', () => { history.pushState(null, '', location.href); if (!emDescanso && !$('.splash')) home(); });
addEventListener('contextmenu', e => e.preventDefault());

if (!NATIVO && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

inicio();
