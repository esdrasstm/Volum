/* =========================================================
   Volum — ilha (island.html). Textos e formatação vêm do shared.js (window.Volum).
   Fala com o C# (IslandForm.cs) por mensagens JSON:
     C# -> JS : settings | mode | media | water | battery | notice
     JS -> C# : ready | height | hover | playPause | next | prev | openMixer | waterAdd | noticeAction | noticeClose
   ========================================================= */
(() => {
  'use strict';

  const V = window.Volum;
  const $ = (id) => document.getElementById(id);
  const post = (msg) => window.chrome.webview.postMessage(msg);
  const island = $('island');

  let lang = 'pt';
  const t = (key) => V.t(lang, key);
  let mode = 'closed';
  let modeSeq = 0;   // número da última troca de estado (volta no "animDone")
  let media = null;
  let water = { enabled: false, goalMl: 2000, cupMl: 250, todayMl: 0 };
  let battery = { present: false, percent: 100, charging: false };
  let soundOn = false;   // tem som saindo agora (o C# lê o medidor do Windows)

  /* ---------------- Hora e data (atualiza só na virada do minuto) ---------------- */
  // Data curta sem pontos, como "qua 4 nov 2026"
  function shortDate(d) {
    const parts = new Intl.DateTimeFormat(V.langTag(lang), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      .formatToParts(d).filter((p) => p.type !== 'literal').map((p) => p.value.replace('.', ''));
    return parts.join(' ');
  }

  // Data bem curta para a ilha fechada que aparece com o mouse (S4): dia da semana + dia, como "seg 30" / "30日(月)"
  function peekDate(d) {
    return new Intl.DateTimeFormat(V.langTag(lang), { weekday: 'short', day: 'numeric' }).format(d)
      .replace(/[.,،]/g, '').replace(' ngày ', ' ').replace(/\s+/g, ' ').trim();   // vietnamita: "Thứ 2 30"
  }

  let clockTimer = 0;
  function tickClock() {
    clearTimeout(clockTimer);
    const now = new Date();
    const time = now.toLocaleTimeString(V.langTag(lang), { hour: '2-digit', minute: '2-digit' });
    $('clock').textContent = time;
    $('time').textContent = time;
    $('date').textContent = shortDate(now);
    $('clock').dataset.date = peekDate(now);   // 0.11.0 (S4): data curta ao lado da hora, só com a classe .peek
    clockTimer = setTimeout(tickClock, (60 - now.getSeconds()) * 1000 + 50);
  }

  /* ---------------- Bateria ---------------- */
  // Bateria (só notebook): o raio no meio e a borda verde, que diminui conforme descarrega (vermelha com 20% ou menos)
  function batterySvg() {
    // Cor pela carga, passando aos poucos: verde (100%) → amarelo-laranja (~50%) → vermelho (20% ou menos)
    const hue = Math.round(Math.max(0, Math.min(1, (battery.percent - 20) / 80)) * 110);
    const c = 'hsl(' + hue + ', 88%, ' + (hue > 60 ? 52 : 56) + '%)';
    const cr = 2 * Math.PI * 10;
    const bolt = battery.charging ? c : '#3f3f3f';   // raio colorido só carregando; fora da tomada, cinza (não parece que está carregando)
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="rgba(135,135,135,.4)" stroke-width="1.8"/>' +
      '<circle cx="12" cy="12" r="10" fill="none" stroke="' + c + '" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-dasharray="' + (cr * battery.percent / 100).toFixed(2) + ' ' + cr.toFixed(2) + '" transform="rotate(-90 12 12)"/>' +
      '<path d="M13.2 5.2 7.6 13.1h3.9l-1 5.7 5.7-8h-4z" fill="' + bolt + '" stroke="' + bolt + '" stroke-width=".6" stroke-linejoin="round"/></svg>';
  }

  function showBattery() {
    const svg = batterySvg();   // feito aqui só com números: nada de fora entra no HTML
    for (const el of [$('battery'), $('miniBattery')]) el.innerHTML = svg;
    setHidden($('battery'), !battery.present);
    showMini();
  }

  // Esconder/mostrar só se mudou: gravar o mesmo valor ainda conta como mudança para o observador da ilha fechada,
  // que refaz as medidas (a cada posição da música, por exemplo)
  const setHidden = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  // Fechada, à esquerda: o anel do Pomodoro (rodando), a capa (com música), o mascote (ilha ociosa) ou a bateria
  function showMini() {
    const ring = false;   // Pomodoro: bolha ao lado da ilha (pomoBubble), não mais o anel à esquerda
    const pet = !ring && idle;   // ociosa: só o mascote (a capa seria de uma música parada)
    const cover = !pet && !!(media && media.cover);   // com o Pomodoro rodando, aparecem os dois (anel e capa)
    $('miniRing').toggleAttribute('hidden', !ring);   // é um <svg>: a propriedade .hidden não vale nele
    setHidden($('miniCover'), !cover);
    setHidden($('miniMascot'), !pet);
    setHidden($('miniBattery'), pet || !battery.present);
  }

  /* ---------------- Mascote ----------------
     O desenho do Esdras (rosto branco com os olhos em degradê, sem os cílios). Pisca sozinho (CSS);
     ao dar oi quando o PC liga, também pula e balança. */
  const MASCOT =
    '<svg class="mascot" viewBox="8 92 441 272" aria-hidden="true">' +
    '<rect class="m-face" x="12.26" y="97.78" width="432.3" height="261.24" rx="35.2" fill="#f9f9f9"/>' +
    '<g class="m-eyes">' +
      // Olhos normais (piscam) e olhos felizes em arquinho (^ ^): o CSS alterna entre os dois
      '<g class="m-normal">' +
      '<rect class="m-eye" x="80.94" y="149.37" width="49.87" height="111.03" rx="13.53" fill="url(#mEyeL)"/>' +
      '<rect class="m-eye" x="318.05" y="149.37" width="49.87" height="111.03" rx="13.53" fill="url(#mEyeR)"/></g>' +
      '<g class="m-happy"><path d="M78 222Q105.9 166 133.8 222"/><path d="M315 222Q343 166 371 222"/></g>' +
    '</g></svg>';
  /* ---------------- Pixel art (estilo 16 bits) ----------------
     Os desenhos são mapas de caracteres: cada letra é um pixel de uma cor da paleta e "." é vazio.
     Viram <rect> num SVG com bordas retas (crispEdges); a animação troca quadros inteiros (steps),
     como nos jogos antigos. As animações do mascote ficam no mascot.css. PIXEL_ART = false volta para o mascote vetorial acima. */
  const PIXEL_ART = true;

  // O desenho do mascote e a função de pixels ficam no shared.js (o mixer usa o mesmo mascote)
  const pixels = V.pixels, MASCOT_PX = V.MASCOT_PX;

  // Cena do aviso de levantar: mesa com monitor, cadeira e o bonequinho (cabelo, pele, camiseta, calça, tênis)
  const W_PAL = { H: '#5a3a28', S: '#f1c58f', E: '#1d1d1d', T: '#4f86c6', t: '#3a6aa3', P: '#3b3f58', K: '#8d8d99',
                  M: '#9aa3ad', B: '#5fa8e8', D: '#a0703f', d: '#7a5230', C: '#6c6c78', Z: '#ffffff',
                  Y: '#ffd34d', y: '#f2a93b', G: '#4caf50', g: '#2e7d32' };
  const HEAD_R = ['...HHHH...', '..HHHHHH..', '..HSSSSH..', '..SSSSES..', '..SSSSSS..', '...SSSS...'];   // olhando para a direita
  const HEAD_L = ['...HHHH...', '..HHHHHH..', '..HSSSSH..', '..SESSSS..', '..SSSSSS..', '...SSSS...'];   // para a esquerda
  const HEAD_Y = ['...HHHH...', '..HHHHHH..', '..HSSSSH..', '..SEESSE..', '..SSEESS..', '...SSSS...'];   // bocejando
  const W_FIG = {
    // Sentado olhando a mesa (à esquerda), mãos no teclado (dois quadros: digitando)
    sit1: [...HEAD_L, '..TTTTTT..', 'STTTTTTT..', '.tTTTTTT..', '..TTTTTT..', '..TTTTTT..', 'PPPPPPPP..', 'PPPPPPPP..', 'PP........', 'PP........', 'KKK.......'],
    sit2: [...HEAD_L, '..TTTTTT..', '.tTTTTTT..', 'STTTTTTT..', '..TTTTTT..', '..TTTTTT..', 'PPPPPPPP..', 'PPPPPPPP..', 'PP........', 'PP........', 'KKK.......'],
    // Levantando: ainda agachado, joelhos dobrados
    rise: ['..........', '..........', ...HEAD_R, '..TTTTTT..', '.TTTTTTTT.', '.STTTTTTS.', '..TTTTTT..', '..PPPPPP..', '.PP....PP.', '.PP....PP.', 'KKK....KKK'],
    stand: [...HEAD_R, '..TTTTTT..', '.TTTTTTTT.', '.tTTTTTTt.', '.STTTTTTS.', '..TTTTTT..', '..PPPPPP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '.KKK..KKK.'],
    // Espreguiçando: braços abrindo (up0), lá em cima (up1) e bocejando (up2)
    up0: [...HEAD_R, 'SttTTTTttS', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..PPPPPP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '.KKK..KKK.'],
    up1: ['.S.HHHH.S.', '.tHHHHHHt.', '.THSSSSHT.', '.TSSSSEST.', '..SSSSSS..', '...SSSS...', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..PPPPPP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '.KKK..KKK.'],
    up2: ['S..HHHH..S', 't.HHHHHH.t', '.THSSSSHT.', '.TSEESSET.', '..SSEESS..', '...SSSS...', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..TTTTTT..', '..PPPPPP..', '..PP..PP..', '..PP..PP..', '..PP..PP..', '.KKK..KKK.'],
    // Andando: passada aberta, junta, aberta trocada, junta (a cabeça desce 1 pixel na junta)
    w1: [...HEAD_R, '..TTTTTT..', '.TTTTTTTT.', 'StTTTTTT..', '..TTTTTTS.', '..TTTTTT..', '..PPPPPP..', '.PPP..PPP.', 'PP......PP', 'PP......PP', 'KK......KK'],
    w2: ['..........', ...HEAD_R, '..TTTTTT..', '.TTTTTTT..', '.tTTTTTS..', '..TTTTTT..', '..PPPPPP..', '...PPPP...', '...PPPP...', '...PPPP...', '...KKKKK..'],
    w3: [...HEAD_R, '..TTTTTT..', '.TTTTTTTT.', '..TTTTTTtS', '.STTTTTT..', '..TTTTTT..', '..PPPPPP..', '.PPP..PPP.', 'PP......PP', 'PP......PP', 'KK......KK'],
  };
  const W_DESK = [
    '...MMMMMMMMM....', '...MBBBBBBBM....', '...MBBZBBBBM....', '...MBBBBBBBM....', '...MMMMMMMMM....', '.......MM.......',
    'DDDDDDDDDDDDDDDD', 'd..............d', 'd..............d', 'd..............d',
  ];
  // Sol (para onde ele vai andar, "tomar um sol") e um pouco de grama no chão
  const W_SUN = ['....y....', '.y..Y..y.', '...YYY...', '..YYYYY..', 'yYYYYYYYy', '..YYYYY..', '...YYY...', '.y..Y..y.', '....y....'];
  const W_GRASS = ['.G...G.....G..G...G....', 'gGG.gGG..GgG.GGg.gGG.Gg'];
  const W_CHAIR = ['.....C', '.....C', '.....C', '.....C', 'CCCCCC', 'C....C', 'C....C', 'C....C', 'C....C', 'C....C'];
  const FIG_PX = Object.fromEntries(Object.entries(W_FIG).map(([k, rows]) => [k, pixels(rows, W_PAL)]));
  // Escala 2: cada pixel vira 2×2 na ilha (54 px de altura = 27 pixels de cena; chão na linha 25)
  const WALK_PX =
    '<svg class="walk-scene px" id="walkScene" viewBox="0 0 200 27" aria-hidden="true">' +
    `<g class="w-props">${pixels(W_DESK, W_PAL, 4, 15)}${pixels(W_CHAIR, W_PAL, 22, 15)}` +
    `${pixels(W_SUN, W_PAL, 110, 2)}${pixels(W_GRASS, W_PAL, 88, 23)}</g>` +
    '<g id="wFig"></g></svg>';

  $('miniMascot').innerHTML = PIXEL_ART ? MASCOT_PX : MASCOT;   // desenhos fixos daqui: nada de fora entra no HTML
  if (PIXEL_ART) $('walkScene').outerHTML = WALK_PX;

  /* Roteiro da cena de levantar, tocado quadro a quadro (só enquanto o aviso está na tela):
     cada trecho tem quanto dura, onde ele está (x) e quais quadros mostra, em quantos quadros por segundo.
     Um só quadro na tela por vez (nada de duas poses juntas) e ele anda 1 pixel por vez. */
  const WALK_SCRIPT = [
    { ms: 1400, x: 17, frames: ['sit1', 'sit2'], fps: 4 },                                       // digitando
    { ms: 260, x: 18, frames: ['rise'] },                                                         // levantando
    { ms: 320, x: 18, frames: ['stand'] },
    { ms: 1700, x: 18, seq: [['up0', 160], ['up1', 300], ['up2', 560], ['up1', 280], ['up0', 160], ['stand', 240]] },   // espreguiça
    { ms: 4000, x: 18, to: 98, frames: ['w1', 'w2', 'w3', 'w2'], fps: 8 },                       // anda devagar até o sol
    { ms: 2000, x: 98, seq: [['stand', 420], ['up0', 120], ['up1', 700], ['up0', 120], ['stand', 640]] },               // curte o sol
  ];
  let walkRaf = 0;
  function playWalk() {
    cancelAnimationFrame(walkRaf);
    const bar = $('notice'), figEl = $('wFig');
    bar.classList.remove('scene-done');
    const t0 = performance.now();
    let last = '';
    const step = (now) => {
      if (bar.dataset.kind !== 'walk' || bar.hidden) return;   // o aviso fechou: para
      let t = now - t0, seg = null;
      for (const s of WALK_SCRIPT) { if (t < s.ms) { seg = s; break; } t -= s.ms; }
      if (!seg) { bar.classList.add('scene-done'); return; }    // acabou: some a cena e entram o texto e o botão
      let frame;
      if (seg.seq) {
        let u = t;
        frame = seg.seq[seg.seq.length - 1][0];
        for (const [k, d] of seg.seq) { if (u < d) { frame = k; break; } u -= d; }
      } else {
        frame = seg.frames[Math.floor(t / (1000 / (seg.fps || 1))) % seg.frames.length];
      }
      const x = seg.to ? Math.round(seg.x + (seg.to - seg.x) * (t / seg.ms)) : seg.x;
      const key = frame + '@' + x;
      if (key !== last) {   // só redesenha quando muda o quadro ou a posição
        last = key;
        figEl.setAttribute('transform', `translate(${x} 9)`);
        figEl.innerHTML = FIG_PX[frame];
      }
      walkRaf = requestAnimationFrame(step);
    };
    walkRaf = requestAnimationFrame(step);
  }

  // Mascote: quem decide quando ele aparece é o C# (mensagem "pet"): com o PC parado há 10 min (fica até
  // alguém mexer) e numa passadinha rápida a cada 30 min. Também logo depois do "bom dia".
  // Com ele na tela, a ilha desce um pouco (o C# muda o tamanho ao receber "idle").
  let idle = false, petTimer = 0;
  function rest(ms) {
    clearTimeout(petTimer);
    if (idle || pomoActive() || soundOn || mode !== 'closed') return;   // ilha ocupada: fica para a próxima
    idle = true;
    showMini();
    post({ type: 'idle', on: true });
    if (ms) petTimer = setTimeout(wake, ms);
  }

  // Alguma atividade na ilha (abriu, aviso, som, Pomodoro): o mascote sai e a ilha volta ao normal
  function wake() {
    clearTimeout(petTimer);
    if (idle) { idle = false; showMini(); post({ type: 'idle', on: false }); }
  }
  /* ---------------- Onda de áudio: só aparece (e anda) com som saindo de verdade ---------------- */
  function showWave() {
    for (const w of [$('wave'), $('miniWave')]) {
      setHidden(w, !soundOn);
      w.classList.toggle('playing', soundOn);
    }
    if (soundOn) wake();   // som tocando: a ilha não está ociosa
  }

  /* ---------------- Onda ao vivo ----------------
     Com som saindo, o C# manda o nível (~10 por segundo). Cada barrinha tem um alvo (nível × peso próprio, com um
     pouco de acaso) e anda até ele quadro a quadro, sempre suave: sobe rápido e desce devagar (como um medidor de
     verdade). Se o nível parar de chegar, as barras descem devagar até o repouso, sem pular para outra animação.
     O requestAnimationFrame só roda enquanto alguma barra está se mexendo. */
  const WAVE_SHAPE = [0.45, 0.8, 1, 0.7, 0.9, 0.5];
  const WAVE_REST = 0.3;                      // altura das barras parada (fração da altura cheia)
  const waveCur = WAVE_SHAPE.map(() => WAVE_REST), waveTgt = WAVE_SHAPE.map(() => WAVE_REST);
  let liveTimer = 0, waveRaf = 0, waveT = 0;
  function onLevel(v) {
    const lvl = Math.min(1, Math.sqrt(v) * 1.15);   // raiz: sons baixos ainda mexem a onda
    WAVE_SHAPE.forEach((w, i) => { waveTgt[i] = Math.min(1, WAVE_REST + lvl * w * (0.65 + Math.random() * 0.45)); });
    for (const w of [$('wave'), $('miniWave')]) w.classList.add('live');
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => waveTgt.fill(WAVE_REST), 450);   // o nível parou de chegar: volta ao repouso, devagar
    if (!waveRaf) { waveT = performance.now(); waveRaf = setTimeout(() => waveStep(performance.now()), WAVE_MS); }
  }
  // ~33 quadros/s (era um por quadro da tela: 120–165 Hz no notebook) e só a onda que está à vista: barrinhas de 3 px
  // não mudam a olho e a ilha gasta bem menos com música tocando
  const WAVE_MS = 30;
  const waveBars = { wave: [...$('wave').children], miniWave: [...$('miniWave').children] };
  function waveStep(now) {
    // nunca negativo: o 1º quadro pode trazer um carimbo de antes do performance.now() que ligou a onda,
    // e com intervalo negativo as barras andavam para longe do alvo (davam um pulo)
    const dt = Math.max(0, Math.min(0.05, (now - waveT) / 1000));
    waveT = now;
    let moving = false;
    for (let i = 0; i < waveCur.length; i++) {
      const d = waveTgt[i] - waveCur[i];
      const k = 1 - Math.exp(-(d > 0 ? 22 : 9) * dt);   // sobe rápido, desce devagar (independe da taxa de quadros)
      waveCur[i] += d * k;
      if (Math.abs(d) > 0.004) moving = true;
    }
    const id = mode === 'open' ? 'wave' : 'miniWave';
    if (!$(id).hidden) waveBars[id].forEach((bar, i) => { bar.style.transform = 'scaleY(' + waveCur[i].toFixed(3) + ')'; });
    waveRaf = moving ? setTimeout(() => waveStep(performance.now()), WAVE_MS) : 0;
  }

  /* ---------------- Cor da música (tirada da capa) ----------------
     Lê a capa num quadradinho de 12×12 e pega a cor mais viva; deixa clara o bastante para aparecer no preto.
     Capa sem cor (preto e branco): volta ao branco. Roda uma vez por capa. */
  let tintFor = '';
  function tintFromCover(src) {
    if (!src || src === tintFor) return;
    tintFor = src;
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 12;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 12, 12);
        const d = g.getImageData(0, 0, 12, 12).data;
        let best = null, bestScore = 0;
        for (let i = 0; i < d.length; i += 4) {
          const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
          const score = s * (1 - Math.abs(l - 0.5) * 1.6);   // vivo e nem muito escuro nem muito claro
          if (score > bestScore) { bestScore = score; best = [h, s, l]; }
        }
        if (!best || bestScore < 0.12) { island.style.removeProperty('--tint'); island.classList.remove('tinted'); return; }
        const [h, s] = best;
        island.style.setProperty('--tint', `hsl(${Math.round(h * 360)} ${Math.round(Math.max(0.55, s) * 100)}% 68%)`);
        island.classList.add('tinted');
      } catch { /* capa de outro endereço: fica branco */ }
    };
    img.src = src;
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const dd = max - min, s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
    const h = max === r ? (g - b) / dd + (g < b ? 6 : 0) : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
    return [h / 6, s, l];
  }

  /* ---------------- Agenda ----------------
     O C# manda os compromissos do mês passado até daqui a 3 meses (horário local, em ms) e o 1º dia da semana.
     Página: o mês (bolinha nos dias com compromisso; clique num dia) e os compromissos do dia escolhido.
     Montado com textContent: o título vem da agenda da pessoa e nunca vira HTML. */
  let agendaOn = false, agenda = [], calMonth = [], calFdow = 0;
  let calView = null, calSel = null;   // mês à vista (dia 1) e dia escolhido (null = hoje)
  const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // compromissos que tocam um dia (os de dia inteiro terminam à meia-noite do dia seguinte)
  function eventsOn(day) {
    const a = startOfDay(day).getTime(), b = a + 86400000;
    return calMonth.filter((e) => e.s < b && (e.e > a || e.s >= a));
  }
  function showAgenda() {
    const today = startOfDay(new Date());
    if (!calView) calView = new Date(today.getFullYear(), today.getMonth(), 1);
    const sel = calSel || today;
    const tag = V.langTag(lang);
    const mt = calView.toLocaleDateString(tag, { month: 'long', year: 'numeric' });
    $('calTitle').textContent = mt.charAt(0).toLocaleUpperCase(tag) + mt.slice(1);
    // nomes dos dias (letra só), a partir do 1º dia da semana do Windows
    const wd = [];
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span');
      s.textContent = new Date(2023, 0, 1 + (calFdow + i) % 7).toLocaleDateString(tag, { weekday: 'narrow' });   // 01/01/2023 foi domingo
      wd.push(s);
    }
    $('calWd').replaceChildren(...wd);
    // dias com compromisso (uma passada só pela lista)
    const has = new Set();
    for (const e of calMonth) {
      const end = e.e > e.s ? e.e - 1 : e.s;
      for (let d = startOfDay(new Date(e.s)); d.getTime() <= end && has.size < 5000; d.setDate(d.getDate() + 1)) has.add(dayKey(d));
    }
    const first = new Date(calView);
    first.setDate(1 - (first.getDay() - calFdow + 7) % 7);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
      const b = document.createElement('button');
      b.textContent = d.getDate();
      if (d.getMonth() !== calView.getMonth()) b.classList.add('out');
      if (has.has(dayKey(d))) b.classList.add('has');
      if (dayKey(d) === dayKey(today)) b.classList.add('today');
      if (dayKey(d) === dayKey(sel)) b.classList.add('sel');
      b.setAttribute('aria-label', d.toLocaleDateString(tag, { day: 'numeric', month: 'long' }));
      b.addEventListener('click', () => {
        calSel = dayKey(d) === dayKey(today) ? null : d;
        if (d.getMonth() !== calView.getMonth()) calView = new Date(d.getFullYear(), d.getMonth(), 1);
        showAgenda();
      });
      cells.push(b);
    }
    $('calDays').replaceChildren(...cells);
    // o dia escolhido: nome e data em cima, compromissos embaixo
    const isToday = dayKey(sel) === dayKey(today);
    const tomorrow = dayKey(sel) === dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
    const name = isToday ? t('agendaToday') : tomorrow ? t('agendaTomorrow') : sel.toLocaleDateString(tag, { weekday: 'long' });
    $('calDayName').textContent = name.charAt(0).toLocaleUpperCase(tag) + name.slice(1);
    $('calDayDate').textContent = sel.toLocaleDateString(tag, { day: 'numeric', month: 'short' });
    const now = Date.now();
    const fmt = (ms) => new Date(ms).toLocaleTimeString(tag, { hour: '2-digit', minute: '2-digit' });
    let list = eventsOn(sel);
    if (isToday) list = list.filter((e) => e.a || e.e > now);   // hoje: só o que ainda não acabou
    list.sort((x, y) => (y.a - x.a) || x.s - y.s);
    const items = list.slice(0, 3).map((e) => {
      const li = document.createElement('li');
      const when = document.createElement('span');
      when.className = 'agenda-when';
      const started = !e.a && e.s <= now && e.e > now;
      when.textContent = e.a ? t('agendaAllDay') : started ? t('agendaNow') : fmt(e.s);
      if (started) li.classList.add('now');
      const title = document.createElement('span');
      title.className = 'agenda-title';
      title.textContent = e.t;
      li.append(when, title);
      return li;
    });
    if (list.length > 3) { const li = document.createElement('li'); li.className = 'agenda-more'; li.textContent = '+' + (list.length - 3); items.push(li); }
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'agenda-empty';
      li.textContent = t(isToday ? 'agendaEmpty' : 'agendaNothing');
      items.push(li);
    }
    $('agendaList').replaceChildren(...items);
  }
  $('calPrev').addEventListener('click', () => { calView = new Date(calView.getFullYear(), calView.getMonth() - 1, 1); showAgenda(); });
  $('calNext').addEventListener('click', () => { calView = new Date(calView.getFullYear(), calView.getMonth() + 1, 1); showAgenda(); });
  $('calDays').addEventListener('pointerdown', (e) => e.stopPropagation());   // clicar num dia não arrasta a página

  /* ---------------- Clima ----------------
     O C# manda o clima de agora e as próximas 5 horas (Open-Meteo, códigos WMO). Ícones de traço, como os outros. */
  let weatherOn = false, weather = null;
  const WX_PATHS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z"/>',
    sunCloud: '<path d="M8 2.8v1.4M3.3 4.7l1 1M1.8 9.3h1.4M12.7 4.7l-1 1"/><path d="M4.7 12a3.6 3.6 0 0 1 6.8-3.9"/><path d="M9 20h8.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.4 13.8 3.1 3.1 0 0 0 9 20z"/>',
    moonCloud: '<path d="M11.5 3.5a4.6 4.6 0 0 0-6.2 6.9"/><path d="M9 20h8.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.4 13.8 3.1 3.1 0 0 0 9 20z"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.6 3.5 3.5 0 0 0 7 18.5z"/>',
    fog: '<path d="M7 12.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 5.6"/><path d="M4 16h16M6 19.5h12"/>',
    drizzle: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 7.6 3.5 3.5 0 0 0 7 14.5z"/><path d="M9 18v.01M13 18v.01M11 21v.01M15 21v.01"/>',
    rain: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 7.6 3.5 3.5 0 0 0 7 14.5z"/><path d="M9 17.5l-1 3M13 17.5l-1 3M17 17.5l-1 3"/>',
    snow: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 7.6 3.5 3.5 0 0 0 7 14.5z"/><path d="M8.5 18.5v.01M12 18.5v.01M15.5 18.5v.01M10.2 21.5v.01M13.8 21.5v.01"/>',
    storm: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 7.6 3.5 3.5 0 0 0 7 14.5z"/><path d="M12.5 16l-2 3h3l-2 3"/>',
  };
  // Código WMO → grupo (texto) e ícone (dia/noite)
  const wxGroup = (c) => c === 0 ? 'clear' : c === 1 ? 'mostly' : c === 2 ? 'partly' : c === 3 ? 'cloudy'
    : c === 45 || c === 48 ? 'fog' : c >= 51 && c <= 57 ? 'drizzle' : (c >= 61 && c <= 67) || (c >= 80 && c <= 82) ? 'rain'
    : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c >= 95 ? 'storm' : 'cloudy';
  const wxIcon = (c, day) => {
    const g = wxGroup(c);
    const k = g === 'clear' ? (day ? 'sun' : 'moon') : g === 'mostly' || g === 'partly' ? (day ? 'sunCloud' : 'moonCloud') : g === 'cloudy' ? 'cloud' : g;
    return '<svg class="wx-svg" viewBox="0 0 24 24" aria-hidden="true">' + WX_PATHS[k] + '</svg>';
  };
  // Ícones cheios (estilo SF Symbols, como no Figma): ilha fechada, botão do player e ícone grande da página do clima.
  // As próximas horas continuam com os de traço (pequenos).
  const CLOUD = (y) => '<path transform="translate(0 ' + y + ')" d="M7 17.5h10.6a4.4 4.4 0 0 0 .6-8.76A6.4 6.4 0 0 0 5.8 10a3.8 3.8 0 0 0 1.2 7.5z" fill="currentColor"/>';
  const DROPS = (r) => '<path d="M8.6 18.6l-1 2.6M12.6 18.6l-1 2.6M16.6 18.6l-1 2.6" fill="none" stroke="currentColor" stroke-width="' + r + '" stroke-linecap="round"/>';
  const CLOUD_P = 'M9.4 21h8.4a3.6 3.6 0 0 0 .5-7.17A5.2 5.2 0 0 0 8.4 14.6 3.2 3.2 0 0 0 9.4 21z';
  // Sol ou lua com a nuvem na frente: a máscara tira do sol a nuvem e uma folguinha em volta dela
  const GAP = (id, back) => '<mask id="' + id + '" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>' +
    '<path d="' + CLOUD_P + '" fill="#000" stroke="#000" stroke-width="2.8"/></mask><g mask="url(#' + id + ')">' + back + '</g><path d="' + CLOUD_P + '" fill="currentColor"/>';
  const WX_FILL = {
    sun: '<circle cx="12" cy="12" r="4.6" fill="currentColor"/><path d="M12 2.2v2.2M12 19.6v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.2 12h2.2M19.6 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    moon: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z" fill="currentColor"/>',
    // A nuvem recorta um vão no sol/lua por máscara (antes era um contorno preto, que aparecia nos temas com fundo colorido)
    sunCloud: GAP('wxGapSun', '<circle cx="8.5" cy="8.5" r="3.4" fill="currentColor"/><path d="M8.5 1.8v1.4M2.6 8.5h1.4M3.8 3.8l1 1M13.2 3.8l-1 1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
    moonCloud: GAP('wxGapMoon', '<path d="M12.6 3.6a5.6 5.6 0 0 1-7.4 7.4A5.6 5.6 0 1 0 12.6 3.6z" fill="currentColor"/>'),
    cloud: CLOUD(1.5),
    fog: CLOUD(-2.5) + '<path d="M5 18.5h14M7.5 21.5h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    drizzle: CLOUD(-2.5) + '<path d="M9 19.4v.1M13 19.4v.1M11 21.8v.1M15 21.8v.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    rain: CLOUD(-2.5) + DROPS(2),
    snow: CLOUD(-2.5) + '<path d="M8.5 19.2v.1M12 19.2v.1M15.5 19.2v.1M10.2 22v.1M13.8 22v.1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    storm: CLOUD(-2.5) + '<path d="M12.8 15.6 9.6 20.2h2.8l-1.2 3.4 3.6-4.8h-2.8z" fill="currentColor"/>',
  };
  const wxIconFill = (c, day) => {
    const g = wxGroup(c);
    const k = g === 'clear' ? (day ? 'sun' : 'moon') : g === 'mostly' || g === 'partly' ? (day ? 'sunCloud' : 'moonCloud') : g === 'cloudy' ? 'cloud' : g;
    return '<svg class="wx-svg wx-fill" viewBox="0 0 24 24" aria-hidden="true">' + WX_FILL[k] + '</svg>';
  };
  // A previsão vem em °C; com a unidade "f" (região que usa Fahrenheit ou escolhida nas configurações) converte aqui
  let wxUnit = 'c', wxShow = 'both';
  const deg = (v) => Math.round(wxUnit === 'f' ? v * 9 / 5 + 32 : v) + '°';

  // Ilha fechada: ícone do tempo de agora e a temperatura (ou só o ícone), à direita
  function showMiniWeather() {
    const el = $('miniWx'), w = weather;
    const on = weatherOn && !!w && wxShow !== 'off';
    el.hidden = !on;
    if (!on) return;
    $('miniWxIcon').innerHTML = wxIconFill(w.code, w.day);
    $('miniWxTemp').textContent = wxShow === 'both' ? deg(w.temp) + (wxUnit === 'f' ? 'F' : 'C') : '';
    el.title = w.place + ' · ' + t('wx_' + wxGroup(w.code)) + ' · ' + deg(w.temp) + (wxUnit === 'f' ? 'F' : 'C');
    el.classList.toggle('icon-only', wxShow !== 'both');
  }
  function showWeather() {
    const w = weather;
    if (!w) return;
    $('wxPlace').textContent = w.place;
    $('wxTemp').textContent = deg(w.temp);
    $('wxIcon').innerHTML = wxIconFill(w.code, w.day);
    $('wxCond').textContent = t('wx_' + wxGroup(w.code));
    $('wxRange').textContent = deg(w.max) + ' / ' + deg(w.min);   // máxima / mínima (curto: a condição do tempo cabe inteira)
    $('wxRange').title = t('wxMax') + ' ' + deg(w.max) + ' · ' + t('wxMin') + ' ' + deg(w.min);
    const hours = (w.hours || []).map((h) => {
      const li = document.createElement('li');
      const hr = document.createElement('span');
      hr.className = 'wx-hour';
      hr.textContent = lang === 'en' ? ((+h.hour % 12) || 12) + (+h.hour < 12 ? ' AM' : ' PM')
        : ['pt', 'es', 'fr', 'it'].includes(lang) ? h.hour + 'h'
        : new Intl.DateTimeFormat(V.langTag(lang), { hour: 'numeric' }).format(new Date(2000, 0, 1, +h.hour));
      const ic = document.createElement('span');
      ic.className = 'wx-hicon';
      ic.innerHTML = wxIconFill(h.code, h.day);
      const tp = document.createElement('span');
      tp.className = 'wx-htemp';
      tp.textContent = deg(h.temp);
      li.append(hr, ic, tp);
      return li;
    });
    $('wxHours').replaceChildren(...hours);
  }

  /* ---------------- Microfone e câmera em uso ---------------- */
  let lastPrivacy = null;   // para refazer as dicas ao trocar de idioma
  function showPrivacy(m) {
    lastPrivacy = m;
    const mic = (m.mic || []).length > 0, cam = (m.cam || []).length > 0;
    const tip = [...(m.cam || []).map((a) => t('privCam') + ': ' + a), ...(m.mic || []).map((a) => t('privMic') + ': ' + a)].join('\n');
    for (const el of [$('privacy'), $('miniPrivacy')]) {
      el.hidden = !mic && !cam;
      el.classList.toggle('mic', mic);
      el.classList.toggle('cam', cam);
      el.title = tip;
    }
  }

  /* ---------------- Música ---------------- */
  const fmtTime = (s) => {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60), r = String(s % 60).padStart(2, '0');
    return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${r}` : `${String(m).padStart(2, '0')}:${r}`;
  };

  // Posição agora: a que o player informou + o tempo que passou desde então (se está tocando)
  const position = () => {
    if (!media) return 0;
    const p = media.position + (media.playing ? (Date.now() - media.updatedAt) / 1000 : 0);
    return media.duration > 0 ? Math.min(p, media.duration) : p;
  };

  function showProgress() {
    const has = media && media.duration > 0;
    $('progress').hidden = !has;
    if (!has) return;
    seekBar.classList.toggle('seekable', !!media.canSeek);   // alguns players não deixam mudar o ponto
    if (seeking) return;                                     // enquanto arrasta, quem manda é o dedo
    const p = position();
    $('elapsed').textContent = fmtTime(p);
    $('remaining').textContent = '-' + fmtTime(media.duration - p);
    $('barFill').style.width = (p / media.duration) * 100 + '%';
  }

  // Arrastar (ou clicar) na barra do tempo muda o ponto da música
  const seekBar = document.querySelector('.progress .bar');
  let seeking = false;
  const seekAt = (e) => {
    const r = seekBar.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * media.duration;
  };
  // Bolinha líquida: estica no sentido em que é arrastada (quanto mais rápido, mais) e volta redonda com mola
  const gooLast = new WeakMap();
  function goo(el, e, viaVar) {
    const now = performance.now(), last = gooLast.get(el);
    gooLast.set(el, { x: e.clientX, t: now });
    if (!last || now - last.t > 120) return;
    const vx = (e.clientX - last.x) / Math.max(1, now - last.t);   // px por ms
    const s = Math.min(0.7, Math.abs(vx) * 0.45);
    const sx = (1 + s).toFixed(3), sy = (1 - s * 0.35).toFixed(3);
    if (viaVar) { el.style.setProperty('--ksx', sx); el.style.setProperty('--ksy', sy); } else el.style.scale = sx + ' ' + sy;
    clearTimeout(el._gooT);
    el._gooT = setTimeout(() => { if (viaVar) { el.style.removeProperty('--ksx'); el.style.removeProperty('--ksy'); } else el.style.scale = ''; }, 70);
  }

  const seekShow = (s) => {
    $('elapsed').textContent = fmtTime(s);
    $('remaining').textContent = '-' + fmtTime(media.duration - s);
    $('barFill').style.width = (s / media.duration) * 100 + '%';
  };
  seekBar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !media || !media.canSeek || !(media.duration > 0)) return;
    e.stopPropagation();
    seeking = true;
    seekBar.classList.add('seeking');
    seekBar.setPointerCapture(e.pointerId);
    seekShow(seekAt(e));
  });
  seekBar.addEventListener('pointermove', (e) => { if (seeking) { seekShow(seekAt(e)); goo(seekBar, e, true); } });
  const endSeek = (e, apply) => {
    if (!seeking) return;
    seeking = false;
    seekBar.classList.remove('seeking');
    if (!apply) { showProgress(); return; }
    const s = seekAt(e);
    media.position = s;                 // resposta na hora; o player confirma depois
    media.updatedAt = Date.now();
    showProgress();
    post({ type: 'seek', s });
  };
  seekBar.addEventListener('pointerup', (e) => endSeek(e, true));
  seekBar.addEventListener('pointercancel', (e) => endSeek(e, false));

  /* ---------- Capa queimando (0.12.0) ----------
     Na troca de música, a capa antiga vira "papel" num canvas por cima da nova e um buraco de borda irregular cresce a
     partir do lado do botão (próxima = direita, anterior = esquerda), com a beirada chamuscada e uma linha de brasa.
     Só existe durante a troca (~0,6 s), num canvas do tamanho da capa (53 px): nada fica rodando depois. */
  let coverBurn = true, burnDir = 1, burnStop = null;
  /* Capa ocupando a ilha (0.12.0, opção): na página Música da ilha aberta, a capa vira o fundo da ilha inteira (recortada
     pela forma no drawShape), com um esfumado escuro para o texto. Fechada, nas outras páginas ou sem capa: fundo normal. */
  let coverArt = false;
  const islandArt = $('islandArt'), artImg = $('artImg');
  function updateArt() {
    const cur = document.querySelector('.page:not(.off):not([hidden])');
    const on = coverArt && mode === 'open' && !!media && !!media.cover && !!cur && cur.dataset.page === 'media';
    island.classList.toggle('art-on', on);
  }
  const BURN_MS = 1400;   // devagar o bastante para ver o papel queimando (06/12: 620 ms era rápido demais)
  function burnCover(img, src) {
    if (burnStop) burnStop();
    const box = img.parentElement, w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) { img.src = src; return; }
    const dpr = window.devicePixelRatio || 1;
    // Foto da capa antiga (recorte igual ao object-fit: cover), antes de trocar o src
    const snap = document.createElement('canvas');
    snap.width = Math.round(w * dpr); snap.height = Math.round(h * dpr);
    const sg = snap.getContext('2d');
    const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.max(w / iw, h / ih);
    try { sg.drawImage(img, (iw - w / k) / 2, (ih - h / k) / 2, w / k, h / k, 0, 0, snap.width, snap.height); }
    catch { img.src = src; return; }
    const cv = document.createElement('canvas');
    cv.className = 'cover-burn';
    cv.width = snap.width; cv.height = snap.height;
    const g = cv.getContext('2d');
    g.drawImage(snap, 0, 0);
    box.appendChild(cv);
    // Começa de um ponto no lado do botão, um pouco acima ou abaixo do meio; a borda é uma soma de ondas com fases sorteadas
    const ox = (burnDir > 0 ? w : 0) * dpr, oy = h * (0.5 + (Math.random() - 0.5) * 0.5) * dpr;
    const waves = [3, 5, 8, 13, 21].map((f, i) => ({ f, a: [0.5, 0.34, 0.22, 0.12, 0.06][i], p: Math.random() * 6.283, s: (Math.random() - 0.5) * 6 }));
    const maxR = Math.hypot(w, h) * 1.2 * dpr;
    const blob = (r, t) => {
      g.beginPath();
      for (let i = 0; i <= 72; i++) {
        const th = (i / 72) * 6.283;
        let n = 0;
        for (const v of waves) n += v.a * Math.sin(v.f * th + v.p + v.s * t);
        const rr = Math.max(0, r * (1 + 0.16 * n));
        const x = ox + Math.cos(th) * rr, y = oy + Math.sin(th) * rr;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath();
    };
    let raf = 0, t0 = 0, done = false, guard = 0;
    const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); clearTimeout(guard); cv.remove(); burnStop = null; };
    guard = setTimeout(finish, BURN_MS * 4);   // trava: se os quadros pararem (janela escondida), a capa velha não fica presa
    burnStop = finish;
    const frame = (now) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / BURN_MS);
      const e = (1 - Math.cos(Math.PI * t)) / 2;   // começa e termina suave, sem disparar no meio
      const r = e * maxR;
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(snap, 0, 0);
      g.globalCompositeOperation = 'source-atop';           // só pinta em cima do papel que sobrou
      g.fillStyle = 'rgba(40, 18, 6, .55)'; blob(r + 4.5 * dpr, t); g.fill();     // beirada chamuscada
      g.fillStyle = 'rgba(255, 138, 48, .95)'; blob(r + 1.4 * dpr, t); g.fill();  // linha de brasa
      g.globalCompositeOperation = 'destination-out';
      blob(r, t); g.fill();                                  // o buraco: aparece a capa nova embaixo
      if (t < 1) raf = requestAnimationFrame(frame); else finish();
    };
    img.src = src;
    // Espera a capa nova estar pronta para não queimar em cima de um buraco vazio
    (img.decode ? img.decode() : Promise.resolve()).then(() => { if (!done) raf = requestAnimationFrame(frame); }, finish);
    burnDir = 1;   // o próximo (troca automática, tecla de mídia) vem da direita
  }

  // O tempo só anda com a ilha aberta e a música tocando
  let progressTimer = 0;
  function syncProgressTimer() {
    clearInterval(progressTimer);
    if (mode === 'open' && media && media.playing && media.duration > 0) progressTimer = setInterval(showProgress, 1000);
  }

  function showMedia() {
    const has = !!media;
    showWave();
    const artShown = island.classList.contains('art-on');
    for (const img of [$('cover'), $('miniCover'), artImg]) {
      const was = !img.hidden && img.complete && img.naturalWidth > 0;
      setHidden(img, !(has && media.cover));
      if (has && media.cover && img.src !== media.cover) {
        // Ilha aberta à vista: a capa nova queima a antiga (opção "Capa queimando", ligada por padrão). Com a capa
        // ocupando a ilha, quem queima é o fundo; a capinha pequena fica escondida e só troca.
        const burnThis = img === artImg ? artShown : img.id === 'cover' && !artShown;
        if (burnThis && was && coverBurn && mode === 'open' && !document.documentElement.classList.contains('lite')) burnCover(img, media.cover);
        else img.src = media.cover;
      }
    }
    updateArt();
    if (has && media.cover) tintFromCover(media.cover);
    else { tintFor = ''; island.style.removeProperty('--tint'); island.classList.remove('tinted'); }
    $('title').textContent = has ? media.title : t('islandNothing');
    $('subtitle').textContent = has ? [media.artist, media.album].filter(Boolean).join(' - ') || media.app : '';
    $('play').classList.toggle('playing', has && media.playing);
    const playingNow = has && !!media.playing;   // "esconder a hora quando toca música": o espaço da ilha fechada muda
    if (island.classList.contains('music-playing') !== playingNow) {
      island.classList.toggle('music-playing', playingNow);
      if (document.documentElement.classList.contains('look-noclock')) requestAnimationFrame(fitMiniDevices);
    }
    // Ilha fechada sem a hora: música e artista no lugar dela (pelo textContent, nunca como HTML)
    $('miniSongTitle').textContent = has ? media.title || '' : '';
    $('miniSongArtist').textContent = has ? media.artist || media.app || '' : '';
    setHidden($('miniSong'), !(has && (media.title || media.artist)));
    $('play').disabled = !has;
    $('prev').disabled = !has || !media.canPrev;
    $('next').disabled = !has || !media.canNext;
    showMini();
    showProgress();
    syncProgressTimer();
    reportHeight();
  }

  $('play').addEventListener('click', () => post({ type: 'playPause' }));
  // Capa da música: traz para a frente o app que está tocando (Spotify, navegador...)
  document.querySelector('.cover').addEventListener('click', () => { if (media) post({ type: 'showSource' }); });
  $('next').addEventListener('click', () => { burnDir = 1; post({ type: 'next' }); });
  $('prev').addEventListener('click', () => { burnDir = -1; post({ type: 'prev' }); });
  // Alto-falante do player: abre o seletor de volume no lugar dos controles (abrir o mixer continua no "apertar e segurar")
  $('muteBtn').addEventListener('click', () => openVol());
  function showMute(muted) {
    $('muteBtn').classList.toggle('muted', !!muted);
    $('vpMute').classList.toggle('muted', !!muted);
    $('vpMute').title = t(muted ? 'islandUnmute' : 'islandMute');
    if (volOpen) vpShow(vpVal, !!muted);
  }

  /* ---------------- Seletor de volume (volume geral do Windows) ----------------
     A barra entra no lugar dos controles do player; arrastar ou clicar muda o volume (manda setVolume no máximo
     a cada 40 ms), o alto-falante dela silencia, o ✕ fecha. Fecha sozinha depois de 5 s sem mexer ou quando a ilha fecha. */
  let volOpen = false, vpVal = 0, vpMuted = false, vpDrag = false, vpSent = 0, vpTimer = 0, vpPending = null;
  const controlsEl = document.querySelector('.controls');
  function vpShow(v, muted) {
    vpVal = Math.min(1, Math.max(0, v)); vpMuted = !!muted;
    const pct = Math.round((vpMuted ? 0 : vpVal) * 100);
    $('vpFill').style.width = pct + '%';
    $('vpKnob').style.left = pct + '%';
    $('vpPct').textContent = pct + '%';
    $('vpTrack').setAttribute('aria-valuenow', pct);
    $('vpMute').classList.toggle('muted', vpMuted);
  }
  function vpIdle() { clearTimeout(vpTimer); vpTimer = setTimeout(() => { if (!vpDrag) closeVol(); }, 5000); }
  function openVol() {
    if (volOpen) { closeVol(); return; }
    volOpen = true;
    // a barra usa a mesma cor da barra do tempo da música (acompanha o tema)
    const bf = getComputedStyle($('barFill'));
    $('vpFill').style.background = bf.backgroundImage !== 'none' ? bf.backgroundImage : bf.backgroundColor;
    controlsEl.classList.add('vol-open');
    $('volPanel').setAttribute('aria-hidden', 'false');
    post({ type: 'getVolume' });
    vpIdle();
  }
  function closeVol() {
    if (!volOpen) return;
    volOpen = false; vpDrag = false;
    clearTimeout(vpTimer);
    controlsEl.classList.remove('vol-open');
    $('volPanel').setAttribute('aria-hidden', 'true');
  }
  function vpSend(v, final) {
    const now = Date.now();
    if (!final && now - vpSent < 40) { vpPending = v; return; }
    vpSent = now; vpPending = null;
    post({ type: 'setVolume', v: Math.round(v * 100) / 100 });
  }
  function vpFromX(x) {
    const r = $('vpTrack').getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left) / r.width));
  }
  $('vpTrack').addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    vpDrag = true;
    $('vpTrack').setPointerCapture(e.pointerId);
    $('vpTrack').classList.add('dragging');
    const v = vpFromX(e.clientX); vpShow(v, false); vpSend(v);
    vpIdle();
  });
  $('vpTrack').addEventListener('pointermove', (e) => {
    if (!vpDrag) return;
    const v = vpFromX(e.clientX); vpShow(v, false); vpSend(v);
    goo($('vpKnob'), e);
  });
  const vpEnd = (e) => {
    if (!vpDrag) return;
    vpDrag = false;
    $('vpTrack').classList.remove('dragging');
    vpSend(vpPending ?? vpFromX(e.clientX), true);
    vpIdle();
  };
  $('vpTrack').addEventListener('pointerup', vpEnd);
  $('vpTrack').addEventListener('pointercancel', vpEnd);
  $('vpMute').addEventListener('click', () => { post({ type: 'toggleMute' }); vpIdle(); });
  $('vpClose').addEventListener('click', () => closeVol());
  $('volPanel').addEventListener('pointerdown', (e) => e.stopPropagation());   // não vira arrastar página / segurar a ilha

  /* ---------------- Água ---------------- */
  function showWater() {
    const done = water.todayMl >= water.goalMl;
    $('waterAmount').textContent = done
      ? t('waterDone').replace('{0}', V.fmtMl(water.todayMl, lang))
      : t('waterOf').replace('{0}', V.fmtMl(water.todayMl, lang)).replace('{1}', V.fmtMl(water.goalMl, lang));
    $('waterFill').style.width = Math.min(100, (water.todayMl / water.goalMl) * 100) + '%';
    $('waterPlus').textContent = '+ ' + V.fmtMl(water.cupMl, lang);
    $('waterMinus').disabled = water.todayMl <= 0;
    $('waterQuick').title = '+ ' + V.fmtMl(water.cupMl, lang);
    waterMood();
    showQuick();
    showPages();
  }

  /* ---------------- Mascote da água (0.11.0, pedido do Esdras) ----------------
     O mascote em pixel mora na página Água, no lugar da garrafinha (mesma caixa: a página não cresce).
     Humor pela fração do dia (todayMl / goalMl): 0 = com sede · até 39% = ok · até 79% = feliz · até 99% = muito feliz
     · 100% ou mais = campeão (o mais feliz, balançando). Cada copo = um gole (gotinha cai na boca e sobe um coração);
     tirar um copo = carinha "ué"; bater a meta = comemoração (pulos + confete de gotas + "Meta batida!"), uma vez por dia.
     Desenho com as peças do MASCOT_PX (shared.js), no mesmo estilo; as animações ficam no island.css ("Mascote da água").
     Modo leve / reduzir movimento: só o rosto parado de cada humor. */
  const MP = V.MASCOT_PARTS, px = (rows, pal, ox = 0, oy = 0) => V.pixels(rows, pal, ox, oy);
  const WM_PAL = Object.assign({}, MP.pal, { p: '#ffaec4', v: '#7fd4ff', V: '#1e8fe6', w: '#ffffff', h: '#ff6f91', H: '#d94a70' });
  const WM_EYES = {
    open: MP.eyes.open, half: MP.eyes.half, blink: MP.eyes.blink, happy: MP.eyes.happy,
    sleepy: ['................', '..SSSS....SSSS..', '...cc......cc...', '...dd......dd...'],   // com sede: pálpebras caídas
    ue:     ['...aa...........', '...bb.....aaaa..', '...cc...........', '...dd...........'],   // "ué": um olho aberto, o outro um risquinho
  };
  const WM_MOUTHS = {   // linhas 6 e 7 do rosto
    smile: ['......a..a......', '.......aa.......'],
    dry:   ['................', '......aaaa......'],
    o:     ['.......bb.......', '.......bb.......'],
    ue:    ['................', '........aaa.....'],
  };
  const WM_CHEEKS = ['.pp..........pp.'];
  const WM_SWEAT = ['.v', 'vv', 'vV'];                    // gotinha de suor na testa (com sede)
  const WM_DROP = ['v', 'V'];                             // gota do gole
  const WM_HEART = ['.h.h.', 'hhhhh', '.hhH.', '..H..'];  // coraçãozinho que sobe depois do gole
  // Confete: pedacinhos de 1 px em volta (dx, dy em pixels do desenho; cor; atraso)
  const WM_CONFETTI = [[-9, -7, 'v', 0], [9, -8, 'w', .05], [-12, -1, 'V', .1], [12, -2, 'p', .02], [-6, -10, 'w', .12], [5, -11, 'v', .08],
    [-14, -6, 'p', .15], [14, -6, 'V', .18], [-3, -12, 'V', .04], [2, -9, 'p', .2], [-10, 3, 'v', .22], [11, 4, 'w', .1]];
  function waterMascotSvg() {
    // confete atrás do mascote (nasce escondido atrás do rosto e só aparece ao sair dele)
    let s = '<svg class="mascot px wmascot" viewBox="-1 -4 18 14" aria-hidden="true">';
    s += '<g class="wm-confetti">' + WM_CONFETTI.map(([dx, dy, c, d]) =>
      '<rect x="7.5" y="3" width="1" height="1" fill="' + WM_PAL[c] + '" style="--dx:' + dx + 'px;--dy:' + dy + 'px;--d:' + d + 's"/>').join('') + '</g>';
    s += '<g class="wm-all"><g class="px-body">' + px(MP.face, MP.pal);
    s += '<g class="px-hat">' + px(MP.hat, MP.hatPal, 0, -6) + '</g>';
    for (const [k, rows] of Object.entries(WM_EYES)) s += '<g class="we we-' + k + '">' + px(rows, WM_PAL, 0, 2) + '</g>';
    for (const [k, rows] of Object.entries(WM_MOUTHS)) s += '<g class="wmo wmo-' + k + '">' + px(rows, WM_PAL, 0, 6) + '</g>';
    s += '<g class="wm-cheeks">' + px(WM_CHEEKS, WM_PAL, 0, 6) + '</g>';
    s += '<g class="wm-sweat">' + px(WM_SWEAT, WM_PAL, 13, 0) + '</g>';
    s += '<g class="px-shades">' + px(MP.shades, MP.shadesPal, 0, 2) + '</g></g>';
    s += '</g>';   // (sem coroa: pedido do Esdras, 30/11)
    s += '<g class="wm-drop">' + px(WM_DROP, WM_PAL, 7.5, -5) + '</g>';
    s += '<g class="wm-heart">' + px(WM_HEART, WM_PAL, 12, -3) + '</g>';
    return s + '</svg>';
  }
  $('waterMascot').innerHTML = waterMascotSvg();   // desenho fixo daqui (só números e cores da paleta)

  const WM_MOODS = ['thirsty', 'ok', 'happy', 'veryhappy', 'champion'];
  const moodOf = (w) => { const f = w.goalMl > 0 ? w.todayMl / w.goalMl : 0; return f <= 0 ? 'thirsty' : f < .4 ? 'ok' : f < .8 ? 'happy' : f < 1 ? 'veryhappy' : 'champion'; };
  const localDay = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const cheerKey = 'volum.waterCheerDay';
  const cheeredOn = () => { try { return localStorage.getItem(cheerKey) || ''; } catch (e) { return ''; } };
  const markCheered = (day) => { try { localStorage.setItem(cheerKey, day); } catch (e) { /* sem armazenamento: só não lembra */ } };
  let wmPrev = null, wmMood = '', wmPendingCheer = '', wmTimer = 0;
  const wmEl = () => $('waterMascot').firstElementChild;
  const stillMotion = () => document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const waterVisible = () => mode === 'open' && pages()[page]?.dataset.page === 'water';

  // Uma animação curta por vez (gole, ué, comemorar): recomeça do zero se outra chegar no meio
  function wmPlay(cls, ms) {
    const el = wmEl();
    if (stillMotion()) return;
    el.classList.remove('wm-sip', 'wm-ue', 'wm-cheer');
    void el.getBoundingClientRect();
    el.classList.add(cls);
    clearTimeout(wmTimer);
    wmTimer = setTimeout(() => el.classList.remove(cls), ms);
  }
  function wmCheer(day) {
    markCheered(day);
    wmPendingCheer = '';
    wmPlay('wm-cheer', 2600);
    // o título continua 'Água hoje': o subtítulo já diz 'Meta batida! 2 L' (antes repetia, pedido do Esdras 30/11)
  }
  function waterMood() {
    const el = wmEl(), w = water;
    const day = w.day || localDay(), mood = moodOf(w);
    if (mood !== wmMood) {   // troca de humor: um "respiro" (encolhe e volta) em vez de pular de um rosto para o outro
      WM_MOODS.forEach((m) => el.classList.toggle('mood-' + m, m === mood));
      if (wmMood && !stillMotion()) { el.classList.remove('wm-swap'); void el.getBoundingClientRect(); el.classList.add('wm-swap'); }
      wmMood = mood;
    }
    const prev = wmPrev;
    wmPrev = { ml: w.todayMl, day, goal: w.goalMl };
    if (!prev || prev.day !== day) { wmPendingCheer = ''; return; }   // primeira mensagem ou virou o dia: sem festa
    const reached = prev.ml < w.goalMl && w.todayMl >= w.goalMl;
    const already = cheeredOn() === day || (w.goalDoneToday && !reached);
    if (reached && !already) {
      if (waterVisible()) wmCheer(day);
      else if (mode === 'open') wmPendingCheer = day;   // aberta em outra página: comemora quando a página Água aparecer
      else markCheered(day);                            // fechada: quem comemora é o aviso "watergoal" do C#
      return;
    }
    if (w.todayMl > prev.ml) wmPlay('wm-sip', 1100);
    else if (w.todayMl < prev.ml) wmPlay('wm-ue', 700);
  }
  // Chamado quando a página ou o estado da ilha mudam: comemoração que ficou esperando a página Água aparecer
  function wmCheckPending() {
    if (!wmPendingCheer || !waterVisible()) return;
    const day = wmPendingCheer;
    wmPendingCheer = '';
    if (day === (water.day || localDay())) setTimeout(() => { if (waterVisible()) wmCheer(day); }, 350);   // depois de a página entrar
  }
  // Direita do player: o que está ativo agora. Pomodoro rodando = a bolha de fora, que entra na ilha e para aqui
  // quando ela abre no player; sem nada ativo, um espaço vazio do mesmo tamanho, para voltar, tocar/pausar e avançar
  // ficarem no centro (o +1 copo saiu daqui, pedido do Esdras; a água continua na página Água)
  function showQuick() {
    const pq = pomoActive();
    $('pomoQuick').classList.toggle('gone', !pq);
    $('waterQuick').classList.toggle('gone', pq);
    $('waterQuick').hidden = true;
    const list = pages();
    island.classList.toggle('quick-pomo', pq && list[Math.min(page, list.length - 1)]?.dataset.page === 'media');
    aimBubble();
  }
  $('pomoQuick').addEventListener('click', () => goToPage('focus'));

  // Ferramentas da ilha aberta (embaixo à esquerda): configurações (abre na página Ilha) e, com 2 monitores ou mais,
  // passar a ilha para o próximo monitor (o C# salva a escolha)
  let monitors = { count: 1, index: 1 };
  function showMonitors(m) {
    if (m) monitors = m;
    const b = $('monBtn');
    const was = b.hidden;
    b.hidden = !(monitors.count > 1);
    // No Vidro, o botão de monitor muda o espaço à esquerda da barra de abas: a pílula vai junto (senão fica no lugar velho)
    if (was !== b.hidden) { tabPos = null; requestAnimationFrame(moveTabPill); }
    b.title = t('islandNextMon').replace('{0}', monitors.index).replace('{1}', monitors.count);
    b.setAttribute('aria-label', b.title);
  }
  $('gearBtn').addEventListener('click', () => post({ type: 'openSettings' }));
  $('monBtn').addEventListener('click', () => post({ type: 'nextMonitor' }));
  // 0.11.0 (S1): esconde a ilha por 10 s para usar o que está embaixo dela (o C# fecha, some e volta sozinho)
  $('hideBtn').addEventListener('click', () => { closeVol(); post({ type: 'hideFor', sec: 10 }); });

  // Centro de um elemento da ilha aberta em coordenadas do #island, pelo layout (sem as animações).
  // O .full fica centralizado com translateX(-50%); o resto não tem transformação parado.
  function centerIn(el) {
    const full = $('full');
    if (!el || !el.offsetWidth) return null;
    let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
    for (let n = el; n && n !== full; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x: x + full.offsetLeft - full.offsetWidth / 2, y: y + full.offsetTop };
  }
  const aimBubble = () => blobTo();

  const addWater = (ml) => {
    water.todayMl = Math.max(0, water.todayMl + ml);
    showWater();
    post({ type: 'waterAdd', ml });
  };
  $('waterPlus').addEventListener('click', () => addWater(water.cupMl));
  $('waterQuick').addEventListener('click', () => addWater(water.cupMl));
  $('waterMinus').addEventListener('click', () => addWater(-Math.min(water.cupMl, water.todayMl)));

  /* ---------------- Pomodoro ----------------
     O C# manda o estado só quando muda (começou, pausou, trocou de fase). O tempo que falta é contado
     aqui: o anel enche pelo CSS (uma transição até o fim) e o número só anda com a ilha aberta. */
  let pomoOn = true;   // ligado nas configurações
  let pomo = { phase: 'idle', paused: false, leftMs: 0, totalMs: 25 * 60000, done: 0, every: 4, focusMin: 25 };
  let pomoEnds = 0;    // quando a fase acaba (relógio daqui)
  const pomoActive = () => pomoOn && pomo.phase !== 'idle';
  const pomoLeft = () => (pomo.phase === 'idle' ? pomo.totalMs : pomo.paused ? pomo.leftMs : Math.max(0, pomoEnds - Date.now()));
  const fmtClock = (ms) => {
    const s = Math.ceil(ms / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  // Anel: começa onde está agora e, rodando, enche até o fim no tempo que falta
  function setRing(el, r) {
    const c = 2 * Math.PI * r;
    const left = pomoLeft(), total = pomo.totalMs || 1;
    el.style.strokeDasharray = c;
    el.style.transition = 'none';
    el.style.strokeDashoffset = pomo.phase === 'idle' ? c : c * (left / total);
    if (pomo.phase === 'idle' || pomo.paused || !left) return;
    void el.getBoundingClientRect();   // aplica a posição atual antes de animar
    el.style.transition = `stroke-dashoffset ${left}ms linear`;
    el.style.strokeDashoffset = 0;
  }

  function showFocusTime() {
    $('focusTime').textContent = fmtClock(pomoLeft());
    $('pomoChipTime').textContent = fmtClock(pomoLeft());
  }

  let focusTimer = 0;
  function syncFocusTimer() {
    clearInterval(focusTimer);
    if (mode === 'open' && pomoActive() && !pomo.paused) focusTimer = setInterval(showFocusTime, 1000);
  }

  function showPomodoro() {
    const brk = pomo.phase === 'short' || pomo.phase === 'long';
    for (const el of [$('miniRing'), document.querySelector('.focus-ring')]) el.classList.toggle('break', brk);
    setRing($('miniRingFg'), 7.5);
    setRing($('focusRingFg'), 20);
    setRing($('bubbleRingFg'), 14);
    setRing($('chipRingFg'), 8);
    setRing($('quickRingFg'), 14);
    for (const el of [$('pomoBubble'), $('pomoChip'), $('pomoQuick')]) el.classList.toggle('break', brk);
    // Bolha ao lado da ilha fechada: o C# alarga a janela para a direita enquanto ela está na tela
    const on = pomoActive();
    if (on !== island.classList.contains('pomo-on')) { island.classList.toggle('pomo-on', on); post({ type: 'bubble', on }); }
    const phaseText = { idle: t('focusReady'), focus: t('focus'), short: t('focusShort'), long: t('focusLong') }[pomo.phase];
    $('focusPhase').textContent = pomo.paused ? `${phaseText} · ${t('focusPaused')}` : phaseText;
    $('focusCycle').textContent = pomo.phase === 'idle'
      ? t('focusReadyText').replace('{0}', pomo.focusMin)
      : t('focusCycle').replace('{0}', Math.min(pomo.done + (pomo.phase === 'focus' ? 1 : 0), pomo.every) || pomo.every).replace('{1}', pomo.every);
    const running = pomoActive() && !pomo.paused;
    const main = $('focusMain');
    main.classList.toggle('running', running);
    main.title = t(pomo.phase === 'idle' ? 'focusStart' : running ? 'focusPause' : 'focusResume');
    $('focusStop').disabled = pomo.phase === 'idle';
    $('focusSkip').disabled = pomo.phase === 'idle';
    showFocusTime();
    syncFocusTimer();
    showMini();
    showQuick();
  }

  $('focusMain').addEventListener('click', () => {
    if (pomo.phase === 'idle') post({ type: 'pomoStart' });
    else post({ type: pomo.paused ? 'pomoResume' : 'pomoPause' });
  });
  $('focusStop').addEventListener('click', () => post({ type: 'pomoStop' }));
  $('focusSkip').addEventListener('click', () => post({ type: 'pomoSkip' }));

  function onPomodoro(m) {
    const started = pomo.phase === 'idle' && m.phase !== 'idle';
    pomo = m;
    pomoEnds = Date.now() + m.leftMs;
    if (started) goToPage('focus');   // começou um foco: abrir a ilha já mostra o Pomodoro
    showPomodoro();
  }

  /* ---------------- Tarefas ----------------
     Lista curta: anotar, riscar e apagar. Os dados ficam no C# (todo.json); aqui só desenha e avisa.
     A ilha nunca pega o teclado (para não roubar o foco dos apps): ao clicar no campo, o JS manda todoFocus e o C#
     traz a janela da ilha para a frente só enquanto a pessoa digita; ela também não fecha nesse meio-tempo. */
  /* ---------------- Aparelhos sem fio (Devices.cs) ----------------
     Fone, mouse, teclado, caixinha e controle conectados, com a bateria que eles informam ao Windows.
     Ícones cheios (como as abas); o recorte usa --tab-cut (preto no fundo da ilha). */
  const CUT = 'var(--tab-cut, #000)';
  const DEV_ICONS = {
    headphones: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3" y="13" width="5" height="8" rx="2" fill="currentColor"/><rect x="16" y="13" width="5" height="8" rx="2" fill="currentColor"/></svg>',
    mouse: '<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="6" fill="currentColor"/><path d="M12 6.2v3.6" stroke="' + CUT + '" stroke-width="2" stroke-linecap="round"/></svg>',
    keyboard: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="3" fill="currentColor"/><path d="M6 10h.01M9.3 10h.01M12.6 10h.01M15.9 10h.01M18 10h.01M8 14h8" stroke="' + CUT + '" stroke-width="1.8" stroke-linecap="round"/></svg>',
    speaker: '<svg viewBox="0 0 24 24"><rect x="5.5" y="2.5" width="13" height="19" rx="3.2" fill="currentColor"/><circle cx="12" cy="14.6" r="3.4" fill="' + CUT + '"/><circle cx="12" cy="7" r="1.3" fill="' + CUT + '"/></svg>',
    gamepad: '<svg viewBox="0 0 24 24"><path d="M7.5 7h9a5 5 0 0 1 4.8 3.6l1 3.7a2.8 2.8 0 0 1-4.8 2.6L15.6 15H8.4l-1.9 1.9a2.8 2.8 0 0 1-4.8-2.6l1-3.7A5 5 0 0 1 7.5 7z" fill="currentColor"/><path d="M7.5 9.8v3.4M5.8 11.5h3.4" stroke="' + CUT + '" stroke-width="1.6" stroke-linecap="round"/><circle cx="16.4" cy="11.5" r="1.25" fill="' + CUT + '"/></svg>',
    device: '<svg viewBox="0 0 24 24"><path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  let devicesOn = true, devices = [];
  // Reconhecidos, mas sem bateria que o Volum saiba ler ainda: só listados na página (sem anel, sem aviso)
  let devUnsup = [];
  // Cor da bateria igual à do notebook: verde (100%) → amarelo-laranja → vermelho (20% ou menos)
  const battColor = (p) => { const hue = Math.round(Math.max(0, Math.min(1, (p - 20) / 80)) * 110); return 'hsl(' + hue + ', 88%, ' + (hue > 60 ? 52 : 56) + '%)'; };
  // Ilha fechada: até 2 aparelhos, cada um com o ícone dentro de um anel que mostra a carga (como a bateria do notebook)
  function miniDevicesSvg(d) {
    const p = Math.max(0, Math.min(100, Number(d.battery) || 0)), cr = 2 * Math.PI * 10;
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="rgba(135,135,135,.4)" stroke-width="1.8"/>' +
      '<circle cx="12" cy="12" r="10" fill="none" stroke="' + battColor(p) + '" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-dasharray="' + (cr * p / 100).toFixed(2) + ' ' + cr.toFixed(2) + '" transform="rotate(-90 12 12)"/>' +
      '<g transform="translate(6.5 6.5) scale(.458)">' + (DEV_ICONS[d.kind] || DEV_ICONS.device).replace(/^<svg[^>]*>|<\/svg>$/g, '') + '</g></svg>';
  }
  let miniDevMax = 2;
  function showMiniDevices() {
    const box = $('miniDevs'), list = devicesOn ? devices.slice(0, miniDevMax) : [];
    if (box.hidden !== !list.length) box.hidden = !list.length;   // só quando muda (o observador do fit não entra em laço)
    box.replaceChildren(...list.map((d) => {
      const s = document.createElement('span');
      s.className = 'mini-dev';
      s.title = d.name + ' · ' + d.battery + '%';   // nome do aparelho só no título (texto)
      s.innerHTML = miniDevicesSvg(d);              // desenho feito aqui só com números e ícones fixos
      return s;
    }));
  }

  // Só os que cabem: a direita da ilha fechada também tem o clima e a onda. Confere de novo quando eles aparecem/somem.
  /* Visual mais limpo (0.11.0): esconder a onda, a bateria do notebook e a hora com música (só na ilha fechada).
     Depois de mudar, refaz o encaixe dos aparelhos (o espaço livre mudou). */
  function applyLook(l) {
    const h = document.documentElement;
    h.classList.toggle('look-nowave', !!l.hideWave);
    h.classList.toggle('look-nobatt', !!l.hideBattery);
    h.classList.toggle('look-noclock', !!l.hideClockPlaying);
    navIcons = l.navIcons !== false;   // 0.11.0 (S2): ícones no lugar das bolinhas (padrão ligado)
    coverBurn = l.coverBurn !== false; // 0.12.0: capa queimando na troca (padrão ligado)
    h.classList.toggle('cover-burn-on', coverBurn);
    coverArt = !!l.coverArt;            // 0.12.0: capa ocupando a ilha aberta (padrão desligado)
    h.classList.toggle('cover-art', coverArt);
    if (coverArt && cur) drawShape();
    updateArt();
    requestAnimationFrame(fitMiniDevices);
  }
  let navIcons = true;
  // A hora pode estar escondida (música tocando + "esconder a hora"): aí o meio da ilha fechada é a referência
  function clockBox() {
    const c = $('clock').getBoundingClientRect();
    if (c.width) return c;
    const m = document.querySelector('.mini').getBoundingClientRect(), x = m.left + m.width / 2;
    return { left: x, right: x };
  }
  /* Ilha fechada mais larga (0.13): o que foi fixado (IA, sistema, alarme...) aparece com o número do lado, e a ilha
     cresce para os dois lados até caber (a hora continua no meio). Base 270, máximo 560; passou disso, o aperto de
     sempre (mini-tight / drop) resolve. O C# ajusta a janela com "closedW". */
  const CLOSED_BASE = 270, CLOSED_MAX = 560;
  let closedW = CLOSED_BASE;
  function growClosed() {
    // Aberta / aviso: não mede (a largura fica como estava e a forma volta direto para ela ao fechar, sem retarget no meio)
    if (mode !== 'closed' && mode !== 'idle') return;
    const mini = document.querySelector('.mini');
    document.documentElement.style.setProperty('--closed-w', CLOSED_MAX + 'px');   // mede com folga (sem pintar no meio)
    // Medidas sem a escala da animação (fechando, a .mini está em scale(.92) por um instante e a ilha saía estreita)
    const sc = (mini.getBoundingClientRect().width / mini.offsetWidth) || 1;
    const span = (sel) => {
      let a = Infinity, b = -Infinity;
      document.querySelectorAll(sel).forEach((e) => { if (!e.offsetWidth) return; const r = e.getBoundingClientRect(); a = Math.min(a, r.left); b = Math.max(b, r.right); });
      return b > a ? (b - a) / sc : 0;
    };
    // Fixados (sistema, alarme, IA) voltam para a esquerda e, se ela ficar bem mais cheia que a direita, passam para
    // a direita da hora um por um: a hora continua no meio e a ilha cresce menos (sem esconder os números)
    const L = document.querySelector('.mini-left'), Rt = document.querySelector('.mini-right');
    const pins = ['miniSys', 'miniAlarm', 'miniAi'].map($);
    pins.forEach((p) => L.insertBefore(p, $('miniTodo')));
    if (mode !== 'idle' && !island.classList.contains('peek')) {
      for (const p of pins.slice().reverse()) {
        if (!p.offsetWidth) continue;
        const a = span('.mini-left > *'), b = span('.mini-right > *'), pw = p.offsetWidth + 8;
        if (Math.max(a - pw, b + pw) < a) Rt.insertBefore(p, Rt.firstChild);
      }
    }
    const side = Math.max(span('.mini-left > *'), span('.mini-right > *'));
    const mid = Math.max(span('#clock'), span('#miniSong'));
    const pad = parseFloat(getComputedStyle(mini).paddingLeft) + parseFloat(getComputedStyle(mini).paddingRight);
    let w = Math.ceil(2 * side + mid + pad + 36);   // folga dos dois lados da hora (não ficar espremido)
    w = mode === 'idle' || island.classList.contains('peek') ? CLOSED_BASE : Math.max(CLOSED_BASE, Math.min(CLOSED_MAX, w));
    document.documentElement.style.setProperty('--closed-w', w + 'px');
    if (w !== closedW) { closedW = w; post({ type: 'closedW', w }); if (mode === 'closed') springTo(); }   // a forma preta vai junto (a mola só relê o tamanho quando chamada)
  }
  function fitMiniDevices() {
    // Cabe se nada encosta na hora: a esquerda (capa, bateria, tarefas) e a direita (aparelhos, clima, onda)
    // (comparado com a ilha sem aparelhos: o que já estava apertado à esquerda não é culpa deles)
    const leftGap = () => clockBox().left - document.querySelector('.mini-left').getBoundingClientRect().right;
    const fits = (base) => {
      const c = clockBox(), r = document.querySelector('.mini-right'), rr = r.getBoundingClientRect();
      return leftGap() >= base - 0.5 && rr.left >= c.right + 4 && r.scrollWidth <= r.clientWidth + 1;
    };
    miniDevMax = 0; showMiniDevices();
    // Esquerda apertada (ex.: capa + bateria + tarefas com a hora "10:07 AM"): o contador de tarefas sai, senão fica embaixo da hora
    const mini = document.querySelector('.mini');
    mini.classList.remove('mini-tight');
    document.querySelectorAll('.mini .drop').forEach((e) => e.classList.remove('drop'));
    growClosed();
    const leftOver = () => {
      let leftEnd = -Infinity;
      document.querySelectorAll('.mini-left > *').forEach((e) => { if (e.offsetWidth) leftEnd = Math.max(leftEnd, e.getBoundingClientRect().right); });
      return leftEnd > clockBox().left - 3;
    };
    if (leftOver()) mini.classList.add('mini-tight');
    // Ainda encostando na hora (0.13: alarme, IA e sistema juntos): sai um por um, o menos importante primeiro
    for (const id of ['miniAlarm', 'miniAi', 'miniSys']) { if (!leftOver()) break; if ($(id).offsetWidth) $(id).classList.add('drop'); }
    const base = leftGap();
    for (let n = Math.min(2, devices.length); n > 0; n--) { miniDevMax = n; showMiniDevices(); if (fits(base)) return; }
    miniDevMax = 0; showMiniDevices();
  }
  // Refaz quando algo da ilha fechada aparece/some (capa, tarefas, clima, onda). As mudanças que o próprio fit faz
  // são descartadas (takeRecords), senão ele se chamaria sem parar.
  let fitRaf = 0;
  const fitObs = new MutationObserver((recs) => {
    // A onda pulsando (classe "live") não muda o espaço; ela aparecer/sumir ("playing") muda
    const same = (m) => m.target.closest && m.target.closest('.wave') && m.attributeName === 'class' &&
      /\bplaying\b/.test(m.oldValue || '') === m.target.classList.contains('playing');
    if (recs.every(same)) return;
    if (!fitRaf) fitRaf = requestAnimationFrame(() => { fitRaf = 0; fitMiniDevices(); fitObs.takeRecords(); }); });
  fitObs.observe(document.querySelector('.mini'), { attributes: true, subtree: true, attributeOldValue: true, attributeFilter: ['class', 'hidden'] });

  function showDevices() {
    fitMiniDevices();
    $('devsIcon').innerHTML = DEV_ICONS.headphones;
    const total = devices.length + devUnsup.length;   // conectados: com e sem bateria legível
    $('devCount').textContent = total === 1 ? t('devCount1') : t('devCountN').replace('{0}', total);
    $('devList').replaceChildren(...devices.map((d) => {
      const li = document.createElement('li');
      const ico = document.createElement('span');
      ico.className = 'dev-ico';
      ico.innerHTML = DEV_ICONS[d.kind] || DEV_ICONS.device;   // ícone daqui; o nome do aparelho entra só como texto
      const name = document.createElement('span');
      name.className = 'dev-name'; name.textContent = d.name; name.title = d.name;
      const bar = document.createElement('span');
      bar.className = 'dev-bar';
      const fill = document.createElement('i');
      const p = Math.max(0, Math.min(100, Number(d.battery) || 0));
      fill.style.width = p + '%'; fill.style.background = battColor(p);
      bar.append(fill);
      const pct = document.createElement('b');
      pct.className = 'dev-pct'; pct.textContent = p + '%';
      if (p <= 20) li.classList.add('low');
      li.append(ico, name, bar, pct);
      return li;
    }), ...devUnsup.map((d) => {   // depois dos que têm bateria (a lista mostra 3 linhas e rola)
      const li = document.createElement('li');
      li.className = 'unsup';
      const ico = document.createElement('span');
      ico.className = 'dev-ico';
      ico.innerHTML = DEV_ICONS[d.kind] || DEV_ICONS.device;
      const name = document.createElement('span');
      name.className = 'dev-name'; name.textContent = d.name; name.title = d.name;
      const note = document.createElement('span');
      note.className = 'dev-unsup'; note.textContent = t('devUnsupported'); note.title = note.textContent;
      li.append(ico, name, note);
      return li;
    }));
  }

  let todoOn = true, todos = [], todoSeen = new Set();
  const todo = $('todo'), todoInput = $('todoInput');
  const CHECK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const DEL_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  function showTodo() {
    const sorted = [...todos].sort((a, b) => (a.done - b.done) || (a.created - b.created));
    const done = todos.filter((x) => x.done).length;
    $('todoCount').textContent = todos.length ? t('todoCount').replace('{0}', done).replace('{1}', todos.length) : t('todoEmpty');
    $('todoClear').hidden = !done;
    const pending = todos.length - done;
    $('miniTodo').hidden = !(todoOn && pending > 0);
    $('miniTodoN').textContent = pending;
    $('miniTodo').title = t('todoPending').replace('{0}', pending);
    const first = todoSeen.size === 0;
    $('todoList').replaceChildren(...sorted.map((item) => {
      const li = document.createElement('li');
      li.classList.toggle('done', !!item.done);
      if (!first && !todoSeen.has(item.id)) li.classList.add('enter');   // tarefa nova: entra caindo, como gota
      const check = document.createElement('button');
      check.className = 'todo-check'; check.type = 'button'; check.innerHTML = CHECK_SVG;
      check.title = t('todoCheck'); check.setAttribute('aria-label', t('todoCheck'));
      check.setAttribute('aria-pressed', item.done ? 'true' : 'false');
      check.addEventListener('click', () => {   // marca na hora (sem mexer no objeto recebido) e avisa o C#
        todos = todos.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x));
        showTodo();
        post({ type: 'todoToggle', id: item.id });
      });
      const txt = document.createElement('span');
      txt.className = 'todo-txt'; txt.textContent = item.text; txt.title = item.text;
      const del = document.createElement('button');
      del.className = 'todo-del'; del.type = 'button'; del.innerHTML = DEL_SVG;
      del.title = t('todoDelete'); del.setAttribute('aria-label', t('todoDelete'));
      del.addEventListener('click', () => { todos = todos.filter((x) => x.id !== item.id); showTodo(); post({ type: 'todoRemove', id: item.id }); });
      li.append(check, txt, del);
      return li;
    }));
    todoSeen = new Set(todos.map((x) => x.id));
  }
  function todoAdding(on) {
    todo.classList.toggle('adding', on);
    if (on) todoInput.focus(); else { todoInput.value = ''; if (document.activeElement === todoInput) todoInput.blur(); }
  }
  $('todoPlus').addEventListener('click', () => todoAdding(!todo.classList.contains('adding')));
  $('todoClear').addEventListener('click', () => { todos = todos.filter((x) => !x.done); showTodo(); post({ type: 'todoClear' }); });
  $('todoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = todoInput.value.trim();
    if (!text) { todoAdding(false); return; }
    post({ type: 'todoAdd', text });
    todoInput.value = '';   // continua no campo para a próxima
  });
  todoInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') todoAdding(false); });
  todoInput.addEventListener('focus', () => post({ type: 'todoFocus', on: true }));
  // Perder o foco NÃO fecha o campo: ao pegar o teclado, o WebView às vezes tira e devolve o foco num instante, e o
  // campo fechava logo depois de abrir (parecia que o "+" não funcionava). Fecha só no ✕, no Esc ou com a ilha fechando.
  todoInput.addEventListener('blur', () => post({ type: 'todoFocus', on: false }));
  todo.addEventListener('pointerdown', (e) => e.stopPropagation());   // dentro da lista não vira arrastar página nem segurar a ilha

  /* ---------------- Uso das IAs (página "IA" + a fixada na ilha fechada) ----------------
     O C# manda os totais de hoje/semana/mês/ano (segundos e tokens por IA, maiores primeiro). Nomes de marca ficam aqui,
     fixos (nome e ícone de cada uma no ai-brands.js). Clicar numa IA fixa ela na ilha fechada; de novo, solta. */
  const AI_NAMES = VolumAI.names;   // nomes e ícones de cada IA: ai-brands.js
  const AI_ALL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2c.5 3.9 2.4 6.3 6.6 7.3l1.6.5-1.6.5c-4.2 1-6.1 3.4-6.6 7.3-.5-3.9-2.4-6.3-6.6-7.3L3.8 11l1.6-.5c4.2-1 6.1-3.4 6.6-7.3z" fill="currentColor"/></svg>';
  let aiOn = false, aiPin = 'none', aiData = null, aiPeriod = 'day';
  // 45 min · 1h 05m · 120 h (sem segundos: a conta anda de 30 em 30 s)
  function fmtDur(sec) {
    const min = Math.floor((sec || 0) / 60);
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60);
    return h >= 100 ? h + ' h' : h + 'h ' + String(min % 60).padStart(2, '0') + 'm';
  }
  const fmtTok = (n) => t('aiTokens').replace('{0}', new Intl.NumberFormat(V.langTag(lang), { notation: 'compact', maximumFractionDigits: 1 }).format(n));
  // A lista (com os ícones em SVG) só é refeita com a página IA à vista; fechada, só o ícone e a bolha mudam
  let aiDirty = true;
  const pageVisible = (name) => mode === 'open' && pages()[page] && pages()[page].dataset.page === name;
  function showAi() {
    aiDirty = true;
    if (pageVisible('ai')) renderAiList();
    showMiniAi();
  }
  function renderAiList() {
    aiDirty = false;
    const list = (aiOn && aiData && aiData[aiPeriod]) || [];
    const total = list.reduce((s, x) => s + x.s, 0);
    $('aiSub').textContent = list.length ? t(list.length === 1 ? 'aiSub1' : 'aiSubN').replace('{0}', fmtDur(total)).replace('{1}', list.length) : t('aiNone');
    document.querySelectorAll('#aiPeriods button').forEach((b) => { const on = b.dataset.p === aiPeriod; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    const max = Math.max(1, ...list.map((x) => x.s));
    $('aiList').replaceChildren(...list.map((x) => {
      const li = document.createElement('li');
      const pinned = aiPin === x.id;
      li.title = t(pinned ? 'aiUnpin' : 'aiPinThis');
      const ico = document.createElement('span'); ico.className = 'ai-ico';
      const mono = document.createElement('i'); mono.className = 'ai-mono'; mono.innerHTML = VolumAI.icon(x.id);   // desenho fixo do ai-brands.js
      ico.append(mono);
      const name = document.createElement('span'); name.className = 'ai-name'; name.textContent = AI_NAMES[x.id] || x.id;
      if (pinned) { const p = document.createElement('i'); p.className = 'ai-pin'; name.append(p); }
      const val = document.createElement('span'); val.className = 'ai-val';
      if (x.t > 0) { const sm = document.createElement('small'); sm.textContent = fmtTok(x.t) + ' · '; val.append(sm); }
      val.append(fmtDur(x.s));
      // barra fina embaixo do nome e do tempo (pelo tempo; a maior enche)
      const bar = document.createElement('span'); bar.className = 'ai-bar';
      const fill = document.createElement('i'); fill.style.width = Math.max(2, x.s / max * 100) + '%'; bar.append(fill);
      const main = document.createElement('span'); main.className = 'ai-main';
      const top = document.createElement('span'); top.className = 'ai-top';
      top.append(name, val); main.append(top, bar);
      li.append(ico, main);
      li.addEventListener('click', () => { aiPin = pinned ? 'none' : x.id; showAi(); post({ type: 'aiPin', pin: aiPin }); });
      return li;
    }));
    if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = t('aiEmpty'); $('aiList').append(li); }
  }
  // Ilha fechada: a fixada (tempo de hoje), a mais usada hoje ou todas somadas
  function showMiniAi() {
    const day = (aiData && aiData.day) || [];
    let mono = '', all = false, sec = 0, label = '';
    if (aiOn && aiPin === 'all') { all = true; sec = day.reduce((s, x) => s + x.s, 0); label = t('aiAll'); }
    else if (aiOn && aiPin === 'top' && day.length) { mono = day[0].id; sec = day[0].s; label = AI_NAMES[day[0].id]; }
    else if (aiOn && AI_NAMES[aiPin]) { const x = day.find((d) => d.id === aiPin); mono = aiPin; sec = x ? x.s : 0; label = AI_NAMES[aiPin]; }
    const show = all || !!mono;
    if ($('miniAi').hidden !== !show) $('miniAi').hidden = !show;
    showAiBubble(show);
    showAiBubbleBtn();
    if (!show) return;
    const m = $('miniAiMono');
    m.classList.toggle('all', all);
    if (m.dataset.id !== (all ? '*' : mono)) { m.dataset.id = all ? '*' : mono; m.innerHTML = all ? AI_ALL_SVG : VolumAI.icon(mono); }   // desenhos fixos (daqui e do ai-brands.js)
    setMiniText($('miniAiTime'), fmtDur(sec));
    $('miniAi').title = label + ' · ' + t('aiDay') + ': ' + fmtDur(sec);
  }
  /* Bolha da IA (opção aiBubble, 10/12): à esquerda da ilha fechada, com o tempo de hoje e os tokens. A ilha fechada fica
     só com o ícone. Mostra a fixada (ou todas somadas); sem nada fixado, a mais usada hoje, com o ícone dentro da bolha. */
  let aiBubbleOn = false, aiBubbleW = 0, aiBubbleOff = 0;
  function showAiBubble(pinnedShown) {
    const day = (aiData && aiData.day) || [];
    let x = null;
    if (aiPin === 'all') x = { id: '*', s: day.reduce((n, d) => n + d.s, 0), t: day.reduce((n, d) => n + (d.t || 0), 0) };
    else if (AI_NAMES[aiPin]) x = day.find((d) => d.id === aiPin) || { id: aiPin, s: 0, t: 0 };
    else x = day[0] || null;
    const on = aiOn && aiBubbleOn && !!x && (x.s > 0 || x.t > 0);
    island.classList.toggle('ai-bub', on);
    if (on) {
      const ico = $('aiBubbleIco');
      ico.hidden = pinnedShown;   // o ícone já está na ilha
      const id = x.id === '*' ? '*' : x.id;
      if (!pinnedShown && ico.dataset.id !== id) { ico.dataset.id = id; ico.innerHTML = id === '*' ? AI_ALL_SVG : VolumAI.icon(id); }   // desenhos fixos
      $('aiBubbleTime').textContent = fmtDur(x.s);
      $('aiBubbleTok').textContent = x.t > 0 ? fmtTok(x.t) : '';
      $('aiBubbleTok').hidden = !(x.t > 0);
    }
    sendAiBubble();
  }
  // Botão da página IA: mesma opção das configurações (o C# grava e devolve o "ai" com bubble)
  function showAiBubbleBtn() {
    const b = $('aiBubbleBtn');
    b.classList.toggle('on', aiBubbleOn);
    b.setAttribute('aria-pressed', aiBubbleOn);
    b.title = t('aiBubble') + (aiBubbleOn ? ' ✓' : '');
  }
  $('aiBubbleBtn').addEventListener('click', () => { aiBubbleOn = !aiBubbleOn; showAi(); post({ type: 'aiBubbleSet', on: aiBubbleOn }); });
  $('aiBubbleBtn').addEventListener('pointerdown', (e) => e.stopPropagation());
  // O C# alarga a janela para a esquerda só com a bolha à vista (ilha fechada)
  function sendAiBubble() {
    const w = island.classList.contains('ai-bub') && mode === 'closed' && !island.classList.contains('peek') ? Math.ceil($('aiBubble').offsetWidth) : 0;
    clearTimeout(aiBubbleOff);
    if (w === aiBubbleW) return;
    // Sumindo: espera a bolha apagar antes de o C# estreitar a janela (senão um pedaço dela fica cortado por 1–2 quadros)
    if (w === 0) aiBubbleOff = setTimeout(() => { aiBubbleW = 0; post({ type: 'aiBubble', w: 0 }); }, 220);
    else { aiBubbleW = w; post({ type: 'aiBubble', w }); }
  }
  $('aiPeriods').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; aiPeriod = b.dataset.p; showAi(); });
  $('aiList').addEventListener('pointerdown', (e) => e.stopPropagation());   // na lista: clicar/rolar, não arrastar página nem segurar a ilha

  // Número da ilha fechada: mudou de tamanho (ex.: "9%" → "12%", "KB/s" → "MB/s")? Mede a ilha de novo
  function setMiniText(el, text) {
    if (el.textContent === text) return;
    const grew = el.textContent.length !== text.length;
    el.textContent = text;
    if (grew && typeof fitMiniDevices === 'function') requestAnimationFrame(fitMiniDevices);
  }

  /* ---------------- Sistema (CPU, GPU, RAM, disco, temperatura, rede) ----------------
     O C# só mede com esta página à vista (1×/s) ou com um número fixado na ilha fechada (1× a cada 2 s): aqui
     avisamos quando ela aparece/some (sysWatch). Anéis: branco, laranja a partir de 65%, vermelho a partir de 85%. */
  let sysOn = false, sysPin = 'none', sys = null, sysWatching = false;
  const sysHist = { cpu: [], ram: [] };
  const SYS_GAUGES = [['cpu', 'CPU'], ['gpu', 'GPU'], ['ram', 'RAM'], ['disk', '']];
  const ringColor = (p) => p >= 85 ? '#ff5f57' : p >= 65 ? '#ffb340' : 'var(--text)';
  function ringSvg(p, size, r, w) {
    const c = 2 * Math.PI * r, o = c * (1 - Math.max(0, Math.min(100, p)) / 100);
    return '<svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true"><circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="' + w + '"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + ringColor(p) + '" stroke-width="' + w + '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + o.toFixed(2) + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>';
  }
  function fmtRate(b) {
    const nf = (n, d) => new Intl.NumberFormat(V.langTag(lang), { maximumFractionDigits: d }).format(n);
    if (b >= 1048576) return nf(b / 1048576, 1) + ' MB/s';
    if (b >= 1024) return nf(b / 1024, 0) + ' KB/s';
    return nf(b, 0) + ' B/s';
  }
  function buildSysGauges() {
    $('sysGauges').replaceChildren(...SYS_GAUGES.map(([k]) => {
      const b = document.createElement('button');
      b.className = 'sys-gauge'; b.dataset.k = k;
      b.innerHTML = '<span class="sys-ring"></span><b class="sys-pct"></b><small></small>';   // estrutura fixa daqui
      if (k !== 'disk') b.addEventListener('click', () => { sysPin = sysPin === k ? 'none' : k; showSys(); post({ type: 'sysPin', pin: sysPin }); });
      return b;
    }));
  }
  buildSysGauges();
  $('sysNet').addEventListener('click', () => { sysPin = sysPin === 'net' ? 'none' : 'net'; showSys(); post({ type: 'sysPin', pin: sysPin }); });
  $('sysGauges').addEventListener('pointerdown', (e) => e.stopPropagation());
  function sparkPath(arr) {
    if (arr.length < 2) return '';
    const n = 40, step = 200 / (n - 1), off = (n - arr.length) * step;
    return arr.map((v, i) => (i ? 'L' : 'M') + (off + i * step).toFixed(1) + ' ' + (29 - Math.max(0, v) / 100 * 27).toFixed(1)).join(' ');
  }
  function showSys() {
    const d = sys;
    document.querySelectorAll('#sysGauges .sys-gauge').forEach((b) => {
      const k = b.dataset.k;
      const v = d ? d[k] : -1;
      const off = v == null || v < 0;
      b.classList.toggle('na', off);
      b.classList.toggle('pinned', sysPin === k);
      b.querySelector('.sys-ring').innerHTML = ringSvg(off ? 0 : v, 44, 19, 4);
      b.querySelector('.sys-pct').textContent = off ? '–' : v + '%';
      b.querySelector('small').textContent = k === 'disk' ? (d && d.drive ? t('sysDisk').replace('{0}', d.drive) : t('sysDisk').replace('{0}', '').trim()) : k.toUpperCase();
      b.title = k === 'ram' && d ? d.ramUsed + ' / ' + d.ramTotal + ' GB' : k === 'disk' && d ? d.diskUsed + ' / ' + d.diskTotal + ' GB' : k === 'disk' ? '' : t(sysPin === k ? 'aiUnpin' : 'aiPinThis');
    });
    $('sysSparkCpu').setAttribute('d', sparkPath(sysHist.cpu));
    $('sysSparkRam').setAttribute('d', sparkPath(sysHist.ram));
    const temp = d && d.temp > 0;
    $('sysTempRow').hidden = !temp;
    if (temp) $('sysTemp').textContent = d.temp + ' °C';
    $('sysDown').textContent = d && d.down >= 0 ? fmtRate(d.down) : '–';
    $('sysUp').textContent = d && d.up >= 0 ? fmtRate(d.up) : '–';
    $('sysNet').classList.toggle('pinned', sysPin === 'net');
    $('sysNet').title = t(sysPin === 'net' ? 'aiUnpin' : 'aiPinThis');
    showMiniSys();
  }
  function showMiniSys() {
    const show = sysOn && sysPin !== 'none' && !!sys;
    if ($('miniSys').hidden !== !show) $('miniSys').hidden = !show;
    if (!show) return;
    $('miniSys').classList.toggle('in-ring', sysPin !== 'net');
    $('miniSysTag').textContent = sysPin === 'net' ? '' : sysPin.toUpperCase();   // diz o que é: RAM, CPU, GPU (a rede já tem a seta)
    if (sysPin === 'net') {
      $('miniSysRing').innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v9M4.5 8.5 8 12l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      setMiniText($('miniSysVal'), sys.down >= 0 ? fmtRate(sys.down) : '–');
      $('miniSys').title = '↓ ' + $('miniSysVal').textContent + ' · ↑ ' + (sys.up >= 0 ? fmtRate(sys.up) : '–');
    } else {
      // Anel do tamanho da bateria do notebook (24, raio 10, traço 1,8) com o número dentro (sem o "%": não cabe)
      const v = sys[sysPin], p = v >= 0 ? Math.min(100, v) : 0, cr = 2 * Math.PI * 10;
      $('miniSysRing').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="rgba(135,135,135,.4)" stroke-width="1.8"/>' +
        '<circle cx="12" cy="12" r="10" fill="none" stroke="' + ringColor(p) + '" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="' + (cr * p / 100).toFixed(2) + ' ' + cr.toFixed(2) + '" transform="rotate(-90 12 12)"/></svg>';
      setMiniText($('miniSysVal'), v >= 0 ? String(v) : '–');
      $('miniSys').title = sysPin.toUpperCase() + ' ' + (v >= 0 ? v + '%' : '–');
    }
  }
  // A página Sistema está à vista? (ilha aberta e nela) → o C# mede 1×/s; senão para
  function syncSysWatch() {
    const list = pages();
    const on = sysOn && mode === 'open' && list[page] && list[page].dataset.page === 'sys';
    if (aiDirty && pageVisible('ai')) renderAiList();   // chegou na página IA: monta a lista com os dados de agora
    if (on && !sysWatching) showSys();
    if (on === sysWatching) return;
    sysWatching = on;
    post({ type: 'sysWatch', on });
  }

  /* ---------------- Alarmes ----------------
     O C# manda a lista e o próximo toque (ms). Página: hora grande, nome e dias, com a chave de cada um.
     Ilha fechada: o próximo, se for nas próximas 12 h. Nomes vêm da pessoa: só como texto. */
  let alarmsOn = false, alarms = [], alarmNext = 0;
  function alarmDays(mask) {
    if (!mask) return t('alarmOnce');
    if (mask === 127) return t('alarmDaily');
    if (mask === 62) return t('alarmWeekdays');
    if (mask === 65) return t('alarmWeekend');
    const tag = V.langTag(lang), out = [];
    for (let i = 0; i < 7; i++) { const d = (1 + i) % 7; if (mask & (1 << d)) out.push(new Date(2023, 0, 1 + d).toLocaleDateString(tag, { weekday: 'short' }).replace('.', '')); }
    return out.join(', ');
  }
  function untilText(ms) {
    const min = Math.max(1, Math.round((ms - Date.now()) / 60000));
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60);
    return h >= 24 ? Math.round(h / 24) + 'd' : h + 'h ' + String(min % 60).padStart(2, '0') + 'm';
  }
  function showAlarms() {
    $('alarmNext').textContent = alarmNext ? t('alarmNextIn').replace('{0}', untilText(alarmNext)) : '';
    const items = alarms.map((a) => {
      const li = document.createElement('li');
      if (!a.on) li.classList.add('off');
      const time = document.createElement('span'); time.className = 'alarm-time'; time.textContent = a.time;
      const txt = document.createElement('span'); txt.className = 'alarm-text';
      const nm = document.createElement('b'); nm.textContent = a.name || t('alarmTitle');
      const dy = document.createElement('small'); dy.textContent = alarmDays(a.days);
      txt.append(nm, dy);
      const sw = document.createElement('button');
      sw.className = 'alarm-switch' + (a.on ? ' on' : '');
      sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(!!a.on)); sw.setAttribute('aria-label', a.time);
      sw.addEventListener('click', () => { a.on = !a.on; showAlarms(); post({ type: 'alarmToggle', id: a.id, on: a.on }); });
      li.append(time, txt, sw);
      return li;
    });
    if (!items.length) { const li = document.createElement('li'); li.className = 'alarm-empty'; li.textContent = t('alarmEmpty'); items.push(li); }
    $('alarmList').replaceChildren(...items);
    showMiniAlarm();
  }
  function showMiniAlarm() {
    const show = alarmsOn && alarmNext > 0 && alarmNext - Date.now() < 12 * 3600000;
    if ($('miniAlarm').hidden !== !show) $('miniAlarm').hidden = !show;
    if (!show) return;
    setMiniText($('miniAlarmTime'), new Date(alarmNext).toLocaleTimeString(V.langTag(lang), { hour: '2-digit', minute: '2-digit' }));
    $('miniAlarm').title = t('alarmNextIn').replace('{0}', untilText(alarmNext));
  }
  setInterval(() => { if (alarmsOn && alarmNext) { showMiniAlarm(); if (mode === 'open') $('alarmNext').textContent = t('alarmNextIn').replace('{0}', untilText(alarmNext)); } }, 30000);
  $('alarmAdd').addEventListener('click', () => post({ type: 'openSettings', page: 'wellbeing:alarm' }));
  $('alarmList').addEventListener('pointerdown', (e) => e.stopPropagation());

  /* ---------------- Páginas (setas ‹ › e bolinhas) ---------------- */
  let page = 0;
  let tourPreview = '';   // tour das novidades: página desligada mostrada só durante o passo
  const pages = () => [...document.querySelectorAll('.page')].filter((p) => p.dataset.page === tourPreview ||
    ((p.dataset.page !== 'water' || water.enabled) && (p.dataset.page !== 'focus' || pomoOn) && (p.dataset.page !== 'agenda' || agendaOn) && (p.dataset.page !== 'weather' || weatherOn) && (p.dataset.page !== 'todo' || todoOn) && (p.dataset.page !== 'devices' || (devicesOn && devices.length + devUnsup.length > 0)) && (p.dataset.page !== 'ai' || aiOn) && (p.dataset.page !== 'sys' || sysOn) && (p.dataset.page !== 'alarm' || alarmsOn)));
  function goToPage(name) {
    const i = pages().findIndex((p) => p.dataset.page === name);
    if (i >= 0) { page = i; showPages(); }
  }

  function showPages() {
    const list = pages();
    page = Math.min(page, list.length - 1);
    // Todas as páginas ficam empilhadas no mesmo lugar (só a atual aparece): a ilha aberta tem sempre
    // a altura da maior, e não muda de tamanho ao trocar de player para o Pomodoro ou para a água
    document.querySelectorAll('.page').forEach((p) => {
      p.hidden = !list.includes(p);          // desligada nas configurações: fora da conta
      p.classList.toggle('off', p !== list[page]);
    });
    setTimeout(syncSysWatch, 0);
    updateArt();
    const many = list.length > 1;
    $('pagePrev').hidden = !many;
    $('pageNext').hidden = !many;
    // 0.11.0 (S2): "Páginas com ícones" troca as bolinhas (e a gota) por ícones pequenos; o Vidro segue com a barra de abas
    const icons = navIcons && document.documentElement.dataset.skin !== 'glass';
    document.documentElement.classList.toggle('nav-icons', icons);
    if (icons) showNavIcons(many ? list : []);
    else {
      navKey = '';
      $('dots').replaceChildren(...(many ? list.map((_, i) => {
        const dot = document.createElement('i');
        dot.className = i === page ? 'on' : '';
        dot.addEventListener('click', () => { const step = i - page; if (!step) return; page = i; showPages(); slideIn(step); });
        return dot;
      }) : []));
    }
    showTabs(list);
    reportHeight();
    showQuick();
    dotsTo(many && !icons ? list.length : 0, page);
    todoArm();
    wmCheckPending();   // mascote da água: comemoração que esperava a página aparecer
  }

  // Página Tarefas na tela com a ilha aberta: o C# deixa a ilha aceitar foco ao ser clicada (para digitar)
  let todoArmed = false;
  function todoArm() {
    const list = pages();
    const on = mode === 'open' && todoOn && list[Math.min(page, list.length - 1)]?.dataset.page === 'todo';
    if (on === todoArmed) return;
    todoArmed = on;
    post({ type: 'todoArm', on });
  }

  /* ---------------- Gota das páginas ----------------
     As bolinhas ficam paradas (apagadas) e a da página atual é uma gota desenhada por cima (SVG com filtro "goo").
     Trocando de página, a frente da gota corre (mola dura) e a parte de trás vem depois (mola mole): ela estica.
     Duas gotinhas vêm ainda mais atrás; longe, o filtro as mostra soltas; perto, elas se fundem de novo na gota.
     requestAnimationFrame só enquanto mexe; sem animação no modo leve. (Sem onda/anel piscando: pedido do Esdras.) */
  const dg = { svg: $('dotsGoo'), pill: $('dgPill'), d1: $('dgD1'), d2: $('dgD2'), rest: $('dotsGoo').querySelector('.dg-rest') };
  const DG_W = 14, DG_GAP = 14;   // gota parada: 14 px de largura; distância entre as bolinhas
  let dgCount = 0, dgP = null, dgV = null, dgGoal = 0, dgRaf = 0, dgT = 0;
  function dotsTo(count, index) {
    if (!count) { dg.svg.style.display = 'none'; dgCount = 0; return; }
    const dots = $('dots');
    dg.svg.style.display = '';
    const w = (count - 1) * DG_GAP + DG_W + 16;
    dg.svg.setAttribute('width', w); dg.svg.setAttribute('height', 22);
    dg.svg.setAttribute('viewBox', `0 0 ${w} 22`);
    dg.svg.style.left = (dots.offsetLeft + dots.offsetWidth / 2 - w / 2) + 'px';
    dg.svg.style.top = dots.offsetTop + 'px';
    const x0 = 8 + DG_W / 2;   // centro da primeira bolinha
    if (count !== dgCount) {
      dgCount = count;
      dg.rest.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('cx', x0 + i * DG_GAP); c.setAttribute('cy', 11); c.setAttribute('r', 2.5);
        return c;
      }));
      dgP = null;
    }
    dgGoal = x0 + index * DG_GAP;
    const still = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!dgP || still) { dgP = { h: dgGoal, t: dgGoal, a: dgGoal, b: dgGoal }; dgV = { h: 0, t: 0, a: 0, b: 0 }; dgDraw(); return; }
    if (!dgRaf) { dgT = performance.now(); dgRaf = requestAnimationFrame(dgStep); }
  }
  // frente dura, trás mole, gotinhas mais moles ainda
  const DG_SPRINGS = { h: [520, 34], t: [200, 22], a: [130, 15], b: [90, 12] };
  function dgStep(now) {
    const sec = Math.max(0, Math.min(0.05, (now - dgT) / 1000));
    dgT = now;
    for (let left = sec; left > 1e-6; left -= 1 / 480) {
      const dt = Math.min(1 / 480, left);
      for (const k in DG_SPRINGS) {
        const [K, C] = DG_SPRINGS[k];
        dgV[k] += (-K * (dgP[k] - dgGoal) - C * dgV[k]) * dt;
        dgP[k] += dgV[k] * dt;
      }
    }
    dgDraw();
    const moving = Object.keys(dgP).some((k) => Math.abs(dgP[k] - dgGoal) > 0.2 || Math.abs(dgV[k]) > 2);
    if (moving) dgRaf = requestAnimationFrame(dgStep); else { dgRaf = 0; dgP = { h: dgGoal, t: dgGoal, a: dgGoal, b: dgGoal }; dgDraw(); }
  }
  function dgDraw() {
    const l = Math.min(dgP.h, dgP.t) - DG_W / 2, r = Math.max(dgP.h, dgP.t) + DG_W / 2;
    const stretch = (r - l) - DG_W;
    const hgt = Math.max(3.4, 5 - stretch * 0.04);   // esticada, fica mais fina
    dg.pill.setAttribute('x', l.toFixed(2)); dg.pill.setAttribute('width', (r - l).toFixed(2));
    dg.pill.setAttribute('y', (11 - hgt / 2).toFixed(2)); dg.pill.setAttribute('height', hgt.toFixed(2));
    dg.pill.setAttribute('rx', (hgt / 2).toFixed(2)); dg.pill.setAttribute('ry', (hgt / 2).toFixed(2));
    // gotinhas: só aparecem atrás da gota (paradas, ficam escondidas dentro dela)
    const dir = Math.sign(dgGoal - dgP.t) || 1;
    dg.d1.setAttribute('cx', (dgP.a - dir * 3).toFixed(2)); dg.d1.setAttribute('cy', 11);
    dg.d2.setAttribute('cx', (dgP.b - dir * 5).toFixed(2)); dg.d2.setAttribute('cy', 11);
  }

  /* ---------------- Abas (tema Vidro) ----------------
     No tema Vidro, as bolinhas viram uma barra de abas: ícones em círculos de vidro e a aba ativa numa pílula
     verde-limão. Ao trocar, a pílula ESTICA até a aba nova com mola: a ponta da frente vai primeiro (mais rígida) e a
     de trás vem depois (mais solta), como uma gota; na ponta de trás fica uma gotinha que some. O nome da aba entra
     com fade quando a pílula chega. Os espaços das abas são fixos (nada pula de lugar). rAF só enquanto mexe. */
  const TAB_ICONS = {
    media: '<svg viewBox="0 0 24 24"><path d="M9 17.5V6.2c0-.5.3-.9.8-1l8.4-2c.6-.1 1.2.3 1.2 1V15.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="17.5" r="2.8" fill="currentColor"/><circle cx="16.9" cy="15.5" r="2.8" fill="currentColor"/></svg>',
    focus: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="currentColor"/><path d="M12 9v4.2l2.6 1.6" fill="none" stroke="var(--tab-cut, #000)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 2.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    water: '<svg viewBox="0 0 24 24"><path d="M12 2.6c3.8 4.5 6.6 8 6.6 11.4a6.6 6.6 0 0 1-13.2 0C5.4 10.6 8.2 7.1 12 2.6z" fill="currentColor"/></svg>',
    agenda: '<svg viewBox="0 0 24 24"><path d="M7 2.5a1 1 0 0 1 1 1V5h8V3.5a1 1 0 1 1 2 0V5h.5A2.5 2.5 0 0 1 21 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 0 0 1 5.5 5H6V3.5a1 1 0 0 1 1-1z" fill="currentColor"/><path d="M3 9.5h18" stroke="var(--tab-cut, #000)" stroke-width="1.6"/></svg>',
    weather: '<svg viewBox="0 0 24 24"><path d="M7 19h10.6a4.4 4.4 0 0 0 .6-8.76A6.4 6.4 0 0 0 5.8 11.5 3.8 3.8 0 0 0 7 19z" fill="currentColor"/></svg>',
    devices: '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3" y="13" width="5" height="8" rx="2" fill="currentColor"/><rect x="16" y="13" width="5" height="8" rx="2" fill="currentColor"/></svg>',
  };
  TAB_ICONS.todo = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="tdTa"><rect width="24" height="24" fill="#fff"/><path d="M5.4 12l3.3 3.3L19.8 4.2" fill="none" stroke="#000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><rect x="2.5" y="6.5" width="15" height="15" rx="4.5" fill="currentColor" mask="url(#tdTa)"/></svg>';
  TAB_ICONS.ai = '<svg viewBox="0 0 24 24"><path d="M12 3.2c.5 3.9 2.4 6.3 6.6 7.3l1.6.5-1.6.5c-4.2 1-6.1 3.4-6.6 7.3-.5-3.9-2.4-6.3-6.6-7.3L3.8 11l1.6-.5c4.2-1 6.1-3.4 6.6-7.3z" fill="currentColor"/></svg>';
  TAB_ICONS.sys = '<svg viewBox="0 0 24 24"><path d="M12 3.5a9 9 0 0 0-9 9 8.9 8.9 0 0 0 1.4 4.8 1 1 0 0 0 .9.5h13.4a1 1 0 0 0 .9-.5A8.9 8.9 0 0 0 21 12.5a9 9 0 0 0-9-9z" fill="currentColor"/><path d="M12 13.5l4-4.5" stroke="var(--tab-cut, #000)" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.6" fill="var(--tab-cut, #000)"/></svg>';
  TAB_ICONS.alarm = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="currentColor"/><path d="M12 9v4.2l2.6 1.6" fill="none" stroke="var(--tab-cut, #000)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 3.5 2.5 6M19 3.5 21.5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const TAB_LABELS = { media: 'tabMedia', focus: 'tabFocus', water: 'tabWater', agenda: 'tabAgenda', weather: 'tabWeather', todo: 'tabTodo', devices: 'tabDevices', ai: 'tabAi', sys: 'tabSys', alarm: 'tabAlarm' };
  /* ---------------- Páginas com ícones (0.11.0, S2) ----------------
     Uma fileira de ícones de traço (um por página) no lugar das bolinhas, na mesma faixa de 18 px.
     O atual fica aceso, numa pílula clarinha que desliza até ele (CSS; parada no modo leve). title = nome da página. */
  const sv = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const NAV_ICONS = {
    media: sv('<path d="M9 18V5.5l11-2.2V16"/><circle cx="6.3" cy="18" r="2.7"/><circle cx="17.3" cy="16" r="2.7"/>'),
    focus: sv('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.7l2.4 1.5M9.5 2.8h5"/>'),
    water: sv('<path d="M12 3.2c3.6 4.3 6.2 7.6 6.2 10.9a6.2 6.2 0 0 1-12.4 0C5.8 10.8 8.4 7.5 12 3.2z"/>'),
    agenda: sv('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    todo: sv('<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>'),
    weather: sv('<path d="M7.2 19h10.2a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.2 12.2 3.4 3.4 0 0 0 7.2 19z"/>'),
    devices: sv('<path d="M4.5 15v-3a7.5 7.5 0 0 1 15 0v3"/><rect x="4" y="14" width="4" height="6.5" rx="1.6"/><rect x="16" y="14" width="4" height="6.5" rx="1.6"/>'),
    ai: sv('<path d="M12 3.2c.5 3.9 2.4 6.3 6.6 7.3l1.6.5-1.6.5c-4.2 1-6.1 3.4-6.6 7.3-.5-3.9-2.4-6.3-6.6-7.3L3.8 11l1.6-.5c4.2-1 6.1-3.4 6.6-7.3z"/>'),
    sys: sv('<path d="M4.6 17.5A8.5 8.5 0 1 1 19.4 17.5"/><path d="M12 13.5l3.6-4"/><circle cx="12" cy="13.5" r="1.2"/>'),
    alarm: sv('<circle cx="12" cy="13" r="7.2"/><path d="M12 9.6v3.6l2.3 1.4M5.2 3.8 2.8 6.2M18.8 3.8l2.4 2.4"/>'),
  };
  let navKey = '';
  function showNavIcons(list) {
    const box = $('dots');
    const key = lang + '|' + list.map((p) => p.dataset.page).join(',');
    if (key !== navKey) {
      navKey = key;
      const pill = document.createElement('span');
      pill.className = 'nav-pill';
      box.replaceChildren(...(list.length ? [pill] : []), ...list.map((p, i) => {
        const b = document.createElement('button');
        b.className = 'nav-ico';
        b.title = t(TAB_LABELS[p.dataset.page]);
        b.setAttribute('aria-label', b.title);
        b.innerHTML = NAV_ICONS[p.dataset.page] || '';   // desenho fixo daqui (nada de fora)
        b.addEventListener('click', () => { const step = i - page; if (!step) return; page = i; showPages(); slideIn(step); });
        return b;
      }));
    }
    const btns = [...box.querySelectorAll('.nav-ico')];
    btns.forEach((b, i) => { b.classList.toggle('on', i === page); b.setAttribute('aria-current', i === page ? 'page' : 'false'); });
    const on = btns[page], pill = box.querySelector('.nav-pill');
    if (on && pill) pill.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    if (pill && on && !pill.classList.contains('ready')) { void pill.offsetWidth; pill.classList.add('ready'); }   // a primeira vez não desliza
  }

  let tabKey = '', tabPos = null, tabGoal = null, tabVel = { l: 0, r: 0 }, tabRaf = 0, tabT = 0, tabLead = 1;
  function showTabs(list) {
    const bar = $('tabbar');
    const key = lang + '|' + list.map((p) => p.dataset.page).join(',');
    if (key !== tabKey) {
      tabKey = key;
      bar.querySelectorAll('.tab').forEach((b) => b.remove());
      list.forEach((p, i) => {
        const b = document.createElement('button');
        b.className = 'tab';
        b.innerHTML = '<span class="tab-ico">' + TAB_ICONS[p.dataset.page] + '</span><span class="tab-label"></span>';
        b.querySelector('.tab-label').textContent = t(TAB_LABELS[p.dataset.page]);
        b.addEventListener('click', () => { const step = i - page; if (!step) return; page = i; showPages(); slideIn(step); });
        bar.appendChild(b);
      });
    }
    [...bar.querySelectorAll('.tab')].forEach((b, i) => b.classList.toggle('on', i === page));
    bar.hidden = list.length < 2;
    requestAnimationFrame(moveTabPill);
  }
  function moveTabPill() {
    const bar = $('tabbar'), on = bar.querySelector('.tab.on');
    if (!on || bar.hidden || !bar.offsetWidth) { tabPos = null; return; }   // fora do tema Vidro: nada a fazer
    // Posição de layout (sem a escala da animação de abrir nem zoom): a aba fica dentro da barra (position: relative)
    const goal = { l: on.offsetLeft, r: on.offsetLeft + on.offsetWidth };
    const still = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!tabPos || still) { tabPos = { ...goal }; tabGoal = goal; tabVel = { l: 0, r: 0 }; drawTabPill(); return; }
    if (tabGoal && Math.abs(goal.l - tabGoal.l) < 0.5 && Math.abs(goal.r - tabGoal.r) < 0.5) return;
    tabLead = goal.l > tabPos.l ? 1 : -1;   // indo para a direita: a ponta da direita vai na frente
    tabGoal = goal;
    const drop = $('tabDrop');               // gotinha que fica na ponta de trás
    drop.style.left = (tabLead > 0 ? tabPos.l + 12 : tabPos.r - 12) + 'px';
    drop.classList.remove('go'); void drop.offsetWidth; drop.classList.add('go');
    if (!tabRaf) { tabT = performance.now(); tabRaf = requestAnimationFrame(tabStep); }
  }
  function tabStep(now) {
    const dt = Math.max(0, Math.min(0.032, (now - tabT) / 1000));   // nunca negativo (ver waveStep)
    tabT = now;
    let moving = false;
    for (const k of ['l', 'r']) {
      const front = (k === 'r') === (tabLead > 0);
      const K = front ? 560 : 190, D = front ? 38 : 24;   // frente rígida, trás solta: a pílula estica e depois junta
      const a = -K * (tabPos[k] - tabGoal[k]) - D * tabVel[k];
      tabVel[k] += a * dt;
      tabPos[k] += tabVel[k] * dt;
      if (Math.abs(tabVel[k]) > 0.4 || Math.abs(tabPos[k] - tabGoal[k]) > 0.4) moving = true;
    }
    if (!moving) { tabPos = { ...tabGoal }; tabVel = { l: 0, r: 0 }; }
    drawTabPill();
    tabRaf = moving ? requestAnimationFrame(tabStep) : 0;
  }
  function drawTabPill() {
    const p = $('tabPill');
    p.style.transform = 'translateX(' + tabPos.l.toFixed(2) + 'px)';
    p.style.width = Math.max(24, tabPos.r - tabPos.l).toFixed(2) + 'px';
  }

  // A página nova entra deslizando do lado de onde veio (anima só a que aparece)
  function slideIn(step) {
    const cur = pages()[page];
    if (!cur) return;
    cur.classList.remove('enter-next', 'enter-prev');
    void cur.offsetWidth;   // recomeça a animação
    cur.classList.add(step > 0 ? 'enter-next' : 'enter-prev');
  }
  const turn = (step) => { const n = pages().length; if (n < 2) return; page = (page + step + n) % n; showPages(); slideIn(step); };
  $('pagePrev').addEventListener('click', () => turn(-1));
  $('pageNext').addEventListener('click', () => turn(1));

  /* ---------------- Tour das novidades (0.13.0) ----------------
     Depois de atualizar, o C# abre a ilha sozinha ("tourStart") e ela passa pelas páginas novas (V.TOUR no shared.js).
     A barrinha fica no lugar dos ícones das páginas: Novo · frase curta · 1/4 · Pular · Próximo. Página desligada
     aparece só durante o passo (prévia, sem números) com o botão "Ligar". Agenda sem link fica de fora.
     Terminou, pulou ou ficou 90 s sem mexer: "tourDone" (o C# guarda a versão e deixa a ilha fechar). */
  let tourSteps = [], tourI = -1, tourIdle = 0;
  const tourOn = { sys: () => sysOn, ai: () => aiOn, alarm: () => alarmsOn, agenda: () => agendaOn };
  function tourStart() {
    if (!V.TOUR) { post({ type: 'tourDone' }); return; }
    tourSteps = V.TOUR.island.filter((s) => !s.needs || tourOn[s.needs]());
    if (!tourSteps.length) { post({ type: 'tourDone' }); return; }
    island.classList.add('touring');
    tourShow(0);
  }
  function tourShow(i) {
    if (i >= tourSteps.length) { tourEnd(); return; }
    tourI = i;
    const s = tourSteps[i];
    const off = !!s.feat && !tourOn[s.feat]();
    tourPreview = off ? s.page : '';
    const before = pages()[page];
    goToPage(s.page);
    if (pages()[page] !== before) slideIn(1);
    reportHeight(); springTo();   // prévia de página desligada pode mudar a altura da ilha aberta: a forma acompanha
    const txt = $('tourText');
    txt.textContent = t(s.text);
    txt.classList.remove('swap'); void txt.offsetWidth; txt.classList.add('swap');
    $('tourN').textContent = (i + 1) + '/' + tourSteps.length;
    $('tourOn').hidden = !off;
    $('tourN').hidden = off;   // com "Ligar" falta espaço: o contador sai
    $('tourNext').textContent = t(i === tourSteps.length - 1 ? 'tourDone' : 'tourNext');
    $('tourNext').classList.toggle('ghost', off);   // com "Ligar" na barra, ele é o destaque
    clearTimeout(tourIdle);
    tourIdle = setTimeout(tourEnd, 90000);
  }
  function tourEnd() {
    clearTimeout(tourIdle);
    if (tourI < 0) return;
    const at = tourI + 1 + '/' + tourSteps.length;
    tourI = -1; tourPreview = '';
    island.classList.remove('touring');
    page = 0;
    showPages();
    reportHeight(); springTo();
    post({ type: 'tourDone', at });   // passo em que parou (log)
  }
  // Um clique = um passo: um 2º clique colado (a página troca embaixo do mouse) pulava um passo no teste real
  let tourAt = 0;
  $('tourNext').addEventListener('click', () => { if (performance.now() - tourAt < 400) return; tourAt = performance.now(); tourShow(tourI + 1); });
  $('tourSkip').addEventListener('click', tourEnd);
  $('tourOn').addEventListener('click', () => {
    const s = tourSteps[tourI];
    if (!s || !s.feat) return;
    post({ type: 'tourEnable', f: s.feat });   // o C# liga e manda os dados; a página deixa de ser prévia
    $('tourOn').hidden = true;
    $('tourN').hidden = false;
    $('tourNext').classList.remove('ghost');
  });
  $('tourBar').addEventListener('pointerdown', (e) => e.stopPropagation());   // não vira gesto de arrastar/segurar

  /* ---------------- Gestos ----------------
     Rodinha: volume geral (o C# muda e responde com "volume"). Deslizar para o lado (arrastando com o mouse
     ou com dois dedos no touchpad): no player troca a música; nas outras páginas, troca de página.
     Apertar e segurar: abre o mixer. */
  function swipe(dir) {   // dir 1 = próxima, -1 = anterior
    const cur = pages()[page];
    if (cur && cur.dataset.page === 'media' && media && media.title) {
      if (dir > 0 ? media.canNext !== false : media.canPrev !== false) { burnDir = dir > 0 ? 1 : -1; post({ type: dir > 0 ? 'next' : 'prev' }); }
    } else turn(dir);
  }

  let wheelAcc = 0, swipeAcc = 0, swipeLock = 0;
  document.addEventListener('wheel', (e) => {
    if (mode !== 'open') return;
    const tl = e.target.closest && e.target.closest('.todo-list, .devs-list');
    if (tl && tl.scrollHeight > tl.clientHeight + 1) return;   // lista comprida (tarefas, aparelhos): a rodinha rola ela
    e.preventDefault();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {   // touchpad: dois dedos para o lado
      swipeAcc += e.deltaX;
      if (Math.abs(swipeAcc) > 90 && Date.now() > swipeLock) { swipe(swipeAcc > 0 ? 1 : -1); swipeAcc = 0; swipeLock = Date.now() + 600; }
      return;
    }
    wheelAcc += e.deltaY;
    while (Math.abs(wheelAcc) >= 60) {   // um "clique" da rodinha (100) ≈ 2 passos de 2%
      const d = wheelAcc > 0 ? -1 : 1;
      wheelAcc += d * 60;
      post({ type: 'volStep', d });
    }
  }, { passive: false });

  let drag = null;
  const rubber = (dx) => Math.sign(dx) * Math.min(60, Math.abs(dx) * 0.4);   // a página vem junto, mas "pesada"
  $('full').addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || mode !== 'open' || e.target.closest('button, .dots, .bar.seekable, .cover')) return;
    const cur = pages()[page];
    drag = { x: e.clientX, dx: 0, moved: false, cur };
    drag.hold = setTimeout(() => {   // segurou sem arrastar: abre o mixer
      if (!drag || drag.moved) return;
      island.classList.remove('pressing');
      drag = null;
      post({ type: 'openMixer' });
    }, 550);
    island.classList.add('pressing');
    $('full').setPointerCapture(e.pointerId);
  });
  $('full').addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(drag.dx) > 6) {
      drag.moved = true;
      clearTimeout(drag.hold);
      island.classList.remove('pressing');
      drag.cur?.classList.add('dragging');
    }
    if (drag.moved && drag.cur) drag.cur.style.transform = `translateX(${rubber(drag.dx)}px)`;
  });
  const endDrag = () => {
    if (!drag) return;
    clearTimeout(drag.hold);
    island.classList.remove('pressing');
    if (drag.cur) { drag.cur.classList.remove('dragging'); drag.cur.style.transform = ''; }   // volta com a mola
    if (drag.moved && Math.abs(drag.dx) > 50) swipe(drag.dx < 0 ? 1 : -1);
    drag = null;
  };
  $('full').addEventListener('pointerup', endDrag);
  $('full').addEventListener('pointercancel', endDrag);

  // Volume mudou pela rodinha (ou pelo teclado com a ilha aberta): aparece no lugar da data
  let volTimer = 0;
  function showVolume(m) {
    const st = document.querySelector('.status');
    $('volPct').textContent = m.muted ? '0%' : Math.round(m.v * 100) + '%';
    $('volFill').style.width = (m.muted ? 0 : m.v * 100) + '%';
    st.classList.add('showing-vol');
    clearTimeout(volTimer);
    volTimer = setTimeout(() => st.classList.remove('showing-vol'), 1300);
  }

  /* ---------------- Avisos do Volum ---------------- */
  const NOTICE_ICONS = {
    alarm: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5" fill="#ffb340"/><path d="M12 9.5v3.8l2.4 1.5" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.2 3.6 2.8 6M18.8 3.6 21.2 6" fill="none" stroke="#ffb340" stroke-width="2" stroke-linecap="round"/></svg>',   // 0.13: alarme
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.2s-7.6-4.6-7.6-10.1A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.6 2.7c0 5.5-7.6 10.1-7.6 10.1z" fill="#ff5470"/></svg>',   // 0.12.0: aviso de apoio
    drop: '<svg viewBox="0 0 24 24"><path d="M12 2.8c3.6 4.4 6.2 7.8 6.2 11a6.2 6.2 0 0 1-12.4 0c0-3.2 2.6-6.6 6.2-11z" fill="#38bdf8"/></svg>',
    keyboard: '<svg viewBox="0 0 16 16"><g fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"><rect x="1.75" y="4" width="12.5" height="8" rx="1.5"/><path d="M4.5 6.75h.01M7 6.75h.01M9.5 6.75h.01M12 6.75h.01M5.5 9.5h5"/></g></svg>',
    // Indicadores (Caps Lock, Num Lock, volume, microfone)
    caps: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 4.5 12H9v4h6v-4h4.5z"/><path d="M9 20h6"/></g></svg>',
    num: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M10 9v6M8.5 10.2 10 9M13.5 9h2.5l-2.5 6"/></g></svg>',
    vol: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5l4.5 4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8.5 8.5 0 0 1 0 11"/></g></svg>',
    volmute: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5l4.5 4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></g></svg>',
    mic: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M18.5 10.5a6.5 6.5 0 0 1-13 0M12 17v4"/></g></svg>',
    micoff: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ff6b6b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M18.5 10.5a6.5 6.5 0 0 1-13 0M12 17v4M4 3l16 18"/></g></svg>',
    // Teclas de mídia e brilho (no lugar dos avisos do Windows)
    music: '<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zm10-2a3 3 0 1 1-3-3 3 3 0 0 1 3 3z" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="#ffffff" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><g fill="#ffffff"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></g></svg>',
    next: '<svg viewBox="0 0 24 24"><g fill="#ffffff"><path d="M4 6.5v11l7.5-5.5zM12 6.5v11l7.5-5.5z"/></g></svg>',
    prev: '<svg viewBox="0 0 24 24"><g fill="#ffffff"><path d="M20 6.5v11L12.5 12zM12 6.5v11L4.5 12z"/></g></svg>',
    // Atividades: carregador, bateria, fone, alto-falante, câmera
    charging: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#34d058" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M21.5 10.5v3"/><path d="M11.5 8.8 9 12.2h3.2L10.5 15.4" stroke-width="1.5"/></g></svg>',
    battery: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M21.5 10.5v3"/></g><rect x="5" y="9.5" width="8" height="5" rx="1" fill="#ffffff"/></svg>',
    headphones: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3.5" y="13.5" width="4.5" height="7" rx="1.8"/><rect x="16" y="13.5" width="4.5" height="7" rx="1.8"/></g></svg>',
    speaker: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><circle cx="12" cy="14.5" r="3.2"/><path d="M12 6.8h.01"/></g></svg>',
    calendar: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></g><circle cx="8.5" cy="14.5" r="1.3" fill="#ffffff"/></svg>',
    camera: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#30d158" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6.5" width="13" height="11" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/></g></svg>',
    bright: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g></svg>',
    timer: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6"/></g></svg>',
    walk: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="1.8"/><path d="M9 21l3-6 2.5 2.5V21M12 15l-1.5-5 3.5-2 2.5 3 2.5 1M10.5 10l-3 1.5-1 3"/></g></svg>',
    sparkle: '<svg viewBox="0 0 24 24"><g fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7z"/><path d="M19 15v6M16 18h6"/></g></svg>',
    bell: '<svg viewBox="0 0 16 16"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  let lastNotice = '';
  function showNotice(n) {
    const on = !!n.icon;
    if (!on && lastNotice === 'greet') setTimeout(() => rest(15000), 0);   // acabou o "bom dia": o mascote fica um pouquinho
    lastNotice = n.icon || '';
    island.classList.toggle('greeting', n.icon === 'greet');   // "bom dia": do tamanho da ilha com o mascote
    island.classList.toggle('walking', n.icon === 'walk');     // levantar: ilha mais alta, com a cena do bonequinho
    island.classList.toggle('pomo-alert', on && (n.kind === 'pomo' || n.kind === 'alarm'));   // alarme: o mesmo aviso alto   // fim do foco/pausa: aviso alto, com destaque
    if (n.icon === 'walk') requestAnimationFrame(playWalk);   // a cena começa do início (depois de o aviso aparecer)
    $('notice').hidden = !on;
    if (!on) return;
    $('notice').dataset.kind = n.kind || n.icon;   // água: botão azul; o resto, branco; greet: só a frase; osd: indicador rápido
    island.classList.toggle('osd', n.kind === 'osd');
    island.classList.toggle('act', n.kind === 'act');   // atividade: faixa um pouco mais larga
    const bar = $('osdBar');   // volume: barrinha com o nível
    bar.hidden = !((n.kind === 'osd' || n.kind === 'act') && n.level >= 0);
    if (!bar.hidden) bar.firstElementChild.style.width = Math.round(n.level * 100) + '%';
    $('noticeIcon').innerHTML = n.icon === 'greet' ? '' : NOTICE_ICONS[n.icon] || (String(n.icon).startsWith('dev-') ? '<span class="dev-notice-ico">' + (DEV_ICONS[n.icon.slice(4)] || DEV_ICONS.device) + '</span>' : NOTICE_ICONS.bell);   // ícones fixos daqui; o "bom dia" é só a frase
    if (n.kind === 'watergoal') {   // 0.11.0: meta de água batida com a ilha fechada: o mascote comemorando (coroa, pulos, confete)
      $('noticeIcon').innerHTML = waterMascotSvg();
      $('noticeIcon').firstElementChild.classList.add('mood-champion', 'wm-party');
    }
    if (n.img && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(n.img)) {   // notificação de outro app: o ícone dele (só imagem embutida)
      const img = document.createElement('img');
      img.src = n.img;
      img.alt = '';
      $('noticeIcon').replaceChildren(img);
    }
    $('noticeTitle').textContent = n.title || '';
    $('noticeBody').textContent = n.text || '';
    $('noticeAction').hidden = !n.action;
    $('noticeAction').textContent = n.action || '';
    $('noticeAction2').hidden = !n.action2;
    $('noticeAction2').textContent = n.action2 || '';
    // Tecla de mídia com uma música conhecida (0.11.0): capa + música + artista, e o ícone de tocar/pausar à direita.
    // Sem música (ou sem título), fica o aviso de sempre.
    mediaOsdIcon = n.kind === 'osd' && MEDIA_OSD.has(n.icon) ? n.icon : '';
    showMediaOsd();
  }

  const MEDIA_OSD = new Set(['play', 'pause', 'next', 'prev']);
  let mediaOsdIcon = '';
  function showMediaOsd() {
    const on = !!mediaOsdIcon && !!(media && media.title);
    $('notice').classList.toggle('media-osd', on);
    $('noticeMediaIco').hidden = !on;
    if (!on) return;
    if (media.cover) {
      const img = document.createElement('img');
      img.src = media.cover;
      img.alt = '';
      $('noticeIcon').replaceChildren(img);
    } else $('noticeIcon').innerHTML = NOTICE_ICONS.music;   // sem capa: a notinha musical
    $('noticeTitle').textContent = media.title;                // textos de fora: só como texto
    $('noticeBody').textContent = media.artist || media.app || '';
    $('noticeMediaIco').innerHTML = NOTICE_ICONS[mediaOsdIcon];   // ícone fixo daqui
  }

  $('noticeAction').addEventListener('click', () => post({ type: 'noticeAction' }));
  $('noticeAction2').addEventListener('click', () => post({ type: 'noticeAction2' }));
  $('noticeClose').addEventListener('click', () => post({ type: 'noticeClose' }));

  /* ---------------- Abrir e fechar ---------------- */
  // O C# cresce a janela e manda "mode"; aqui a pílula anima (CSS) até o tamanho novo.
  // Abrir (0.11.0): "hover" = passar o mouse (com espera opcional hoverMs, mouse parado em cima); "click" = só abre no
  // clique (manda clickOpen) e não manda hover:true. Nos dois, o mouse saindo manda hover:false (é assim que o C# fecha).
  let openMode = 'hover', hoverMs = 0, hoverT = 0, hoverAt = null;
  const HOVER_STILL_PX = 6;   // tremidinha da mão não conta como mexer
  function hoverArm(x, y) {
    clearTimeout(hoverT);
    hoverAt = { x, y };
    hoverT = setTimeout(() => { hoverT = 0; post({ type: 'hover', on: true }); }, hoverMs);
  }
  document.documentElement.addEventListener('mouseenter', (e) => {
    // modo clique: não abre, mas avisa que o mouse está em cima (o C# não esconde a ilha embaixo do mouse)
    if (openMode === 'click') { post({ type: 'pointer', on: true }); return; }
    if (hoverMs > 0) hoverArm(e.clientX, e.clientY);
    else post({ type: 'hover', on: true });
  });
  document.documentElement.addEventListener('mousemove', (e) => {
    // com espera: mexeu o mouse antes de dar o tempo, conta de novo (só abre com ele parado em cima)
    if (hoverT && hoverAt && Math.hypot(e.clientX - hoverAt.x, e.clientY - hoverAt.y) > HOVER_STILL_PX) hoverArm(e.clientX, e.clientY);
  });
  document.documentElement.addEventListener('mouseleave', () => {
    clearTimeout(hoverT); hoverT = 0; hoverAt = null;
    post({ type: 'hover', on: false });
  });
  island.addEventListener('click', () => {
    if (openMode === 'click' && (mode === 'closed' || mode === 'idle')) post({ type: 'clickOpen' });
  });
  // Tracinho (opção): recolhida em cima das abas ela fica travada; só abre com o mouse parado em cima por 3 s
  // (pedido do Esdras, 18/11). Clique e passadas rápidas não abrem. O traço vai crescendo até a borda enquanto espera.
  const TUCK_HOLD_MS = 3000;
  let tuckHold = 0;
  const tuckLine = () => mode === 'tucked' && document.documentElement.classList.contains('tuck-line');
  function tuckArm(on) {
    clearTimeout(tuckHold); tuckHold = 0;
    island.classList.toggle('arming', on);
    if (on) tuckHold = setTimeout(() => { island.classList.remove('arming'); if (tuckLine()) post({ type: 'tuckClick' }); }, TUCK_HOLD_MS);
  }
  island.addEventListener('mouseenter', () => { if (tuckLine()) tuckArm(true); });
  island.addEventListener('mouseleave', () => tuckArm(false));

  function setMode(m) {
    if (m !== 'tucked' && tuckHold) tuckArm(false);
    if (m !== 'open' && todo.classList.contains('adding')) todoAdding(false);   // fechou a ilha: larga o campo
    setTimeout(todoArm, 0);
    mode = m;
    updateArt();
    if (m === 'open') setTimeout(wmCheckPending, 0);
    island.classList.remove('tucked', 'closed', 'idle', 'alerting', 'open');
    island.classList.add(m === 'notice' ? 'alerting' : m);   // "notice" vira "alerting": a classe .notice já tem outro uso
    if (m === 'open') { showProgress(); showFocusTime(); aimBubble(); }
    if (m !== 'closed' && m !== 'idle') wake();   // abriu, recolheu ou chegou aviso: zera o tempo ocioso
    syncProgressTimer();
    syncFocusTimer();
    syncSysWatch();
    if (m === 'closed' || m === 'idle') requestAnimationFrame(fitMiniDevices);
    requestAnimationFrame(sendAiBubble);   // bolha da IA: só com a ilha fechada   // ociosa volta ao tamanho base; fechada mede de novo
  }

  // Altura da ilha aberta (muda com a página e com a água): o C# usa para o tamanho da janela
  let lastH = 0;
  function reportHeight() {
    const h = Math.ceil($('full').offsetHeight);
    island.style.setProperty('--open-h', h + 'px');
    if (h && h !== lastH) { lastH = h; post({ type: 'height', h }); }
  }
  // O conteúdo pode mudar de altura sozinho (ex.: a fonte terminou de carregar): mede de novo (só dispara quando muda)
  new ResizeObserver(() => reportHeight()).observe($('full'));

  /* ---------------- Forma: mola física + cantos contínuos ----------------
     Cada estado define no CSS o tamanho-alvo (--w, --h, --r, --ear-size). Quando muda (classe da ilha, altura da
     página, formato), a mola leva a forma até lá; o requestAnimationFrame só roda enquanto ela se mexe.
     Rígida e pouco elástica, medida no Alcove: chega em ~250 ms e passa só ~2% do tamanho. Interrompida no meio
     (o mouse saiu), ela muda de direção sem tranco, porque continua da velocidade em que estava. */
  /* ---------------- Bolha do Pomodoro: gota líquida ----------------
     O corpo da bolha é uma gota desenhada na mesma camada (e cor) da ilha. Quando as duas chegam perto, nasce um
     "pescoço" entre elas que estica e se rompe, como duas gotas se juntando (metaball). Uma mola mais mole que a da
     ilha leva a gota (x, y, raio) ao lugar do estado: fechada = ao lado; aberta = o botão do player (ou o chip);
     escondida = para dentro da ilha. O anel e o relógio andam junto; quando a gota chega, o botão aparece no lugar.
     O requestAnimationFrame só roda enquanto ela se mexe. */
  const BLOB_K = 170, BLOB_C = 14;   // mais mole que a ilha: a gota fica para trás e o pescoço estica
  const BLOB_C_REST = 24;             // voltando para o lado: quase sem passar do ponto (amortecimento ~0,9)
  // Escondendo (ilha recolhida em cima das abas, aviso, Pomodoro parado): mola dura e sem balanço, para a gota entrar
  // junto com a ilha. Mole, ela ficava para trás e parecia uma peça separada sumindo depois (Esdras, 18/11).
  const BLOB_K_HIDE = 900, BLOB_C_HIDE = 60;
  const blobNeck = $('blobNeck'), blobBody = $('blobBody'), bubbleEl = $('pomoBubble');
  let blob = null, blobGoal = null, blobVel = { x: 0, y: 0, r: 0 }, blobRaf = 0, blobT = 0;
  let blobLinked = false;   // ligada à ilha pelo pescoço (tensão superficial: liga encostando, solta só bem esticada)
  const shapeTop = (h) => (document.documentElement.classList.contains('at-bottom') ? island.offsetHeight - h : 0);
  const restOf = () => ({ x: bubbleEl.offsetLeft + bubbleEl.offsetWidth / 2, y: bubbleEl.offsetTop + bubbleEl.offsetHeight / 2 });

  function blobTarget() {
    const on = island.classList.contains('pomo-on');
    if (on && (mode === 'closed' || mode === 'idle')) return { ...restOf(), r: 25, show: true };
    if (on && mode === 'open') {
      const q = island.classList.contains('quick-pomo') && centerIn($('pomoQuick'));
      if (q) return { ...q, r: 25, show: true, land: true };   // mesmo tamanho do botão: a troca não pula
      const chip = $('pomoChip'), c = centerIn(chip);
      if (c) return { x: c.x - chip.offsetWidth / 2 + 10, y: c.y, r: 15, show: true, land: true };
    }
    const g = readGoal();   // escondida: entra pela borda da direita e some lá dentro
    // Escondida (recolhida em cima de um app, aviso, Pomodoro parado): a gota encolhe até sumir enquanto entra na ilha.
    // Antes ela ficava com 22 px de raio e, com a ilha recolhida (6 px de altura), ficava pendurada embaixo do risquinho.
    return { x: island.offsetWidth / 2 + g.w / 2 - 34, y: shapeTop(g.h) + Math.min(25, g.h / 2), r: 0, show: false };
  }

  function blobTo() {
    if (!bubbleEl || !cur) return;
    blobGoal = blobTarget();
    const still = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!blob || still) { blob = { x: blobGoal.x, y: blobGoal.y, r: blobGoal.r }; blobVel = { x: 0, y: 0, r: 0 }; blobPaint(); return; }
    if (!blobRaf) { blobT = performance.now(); blobRaf = requestAnimationFrame(blobStep); }
  }

  function blobStep(now) {
    const sec = Math.max(0, Math.min(0.05, (now - blobT) / 1000));
    blobT = now;
    if (springRaf) blobGoal = blobTarget();   // a ilha ainda está mudando de tamanho: o alvo anda junto
    // Voltando para o lado da ilha fechada (ou sumindo): mola bem amortecida, sem passar do ponto. Mole, ela passava
    // ~20 px do lugar, saía da área desenhável (borda da janela / topo da tela) e aparecia cortada.
    const hiding = !blobGoal.show;
    integrate(blob, blobVel, blobGoal, ['x', 'y', 'r'], hiding ? BLOB_K_HIDE : BLOB_K, hiding ? BLOB_C_HIDE : blobGoal.land ? BLOB_C : BLOB_C_REST, sec);
    let moving = false;
    for (const k of ['x', 'y', 'r']) if (Math.abs(blobVel[k]) > 0.3 || Math.abs(blob[k] - blobGoal[k]) > 0.3) moving = true;
    if (!moving && !springRaf) {
      blobLinked = blobLinked && blobGoal.show;
      blob = { x: blobGoal.x, y: blobGoal.y, r: blobGoal.r }; blobVel = { x: 0, y: 0, r: 0 }; blobRaf = 0;
      blobPaint();
      animDone();   // a gota chegou: se a ilha também já parou, a janela pode encolher
      return;
    }
    blobPaint();
    blobRaf = requestAnimationFrame(blobStep);
  }

  // Raio desenhado: nunca maior que o da bolha (25), senão passa da janela da ilha fechada e é cortado
  const blobR = () => Math.max(0, Math.min(25, blob.r));

  // A gota e o pescoço (coordenadas da forma)
  function drawBlob() {
    if (!blob || !cur) return;
    const { w, h } = cur;
    const ox = island.offsetWidth / 2 - w / 2, oy = shapeTop(h);
    const cx = blob.x - ox, cy = blob.y - oy, br = blobR();
    // ponto mais perto da ilha (retângulo de cantos redondos): distância do centro da gota e direção para fora
    const hx = w / 2, hy = h / 2, rr = Math.max(0, Math.min(cur.r, hx, hy));
    const px = cx - hx, py = cy - hy;
    const qx = Math.abs(px) - (hx - rr), qy = Math.abs(py) - (hy - rr);
    let dist, nx, ny;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); dist = l - rr; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; }
    else if (qx > qy) { dist = qx - rr; nx = Math.sign(px) || 1; ny = 0; }
    else { dist = qy - rr; nx = 0; ny = Math.sign(py) || 1; }
    const gap = dist - br;                 // espaço entre a gota e a ilha (negativo = já encostou)
    if (dist <= -br + 0.5 || br < 1) {     // inteira dentro da ilha (ou sem tamanho): nada a desenhar
      blobBody.setAttribute('d', ''); blobNeck.setAttribute('d', ''); return;
    }
    const f = (v) => v.toFixed(1);
    // Corpo: estica no sentido em que a gota anda (e achata do outro lado), como um pingo
    const speed = Math.hypot(blobVel.x, blobVel.y);
    const st = Math.min(0.32, speed * 0.0009);
    const rx = br * (1 + st), ry = br / Math.sqrt(1 + st);
    const ang = speed > 1 ? Math.atan2(blobVel.y, blobVel.x) : 0;
    const ex = Math.cos(ang) * rx, ey = Math.sin(ang) * rx, deg = ang * 180 / Math.PI;
    blobBody.setAttribute('d', `M${f(cx - ex)},${f(cy - ey)} A${f(rx)},${f(ry)} ${f(deg)} 1,0 ${f(cx + ex)},${f(cy + ey)} A${f(rx)},${f(ry)} ${f(deg)} 1,0 ${f(cx - ex)},${f(cy - ey)}Z`);
    // O pescoço aguenta mais esticado quando a gota está andando rápido (e se rompe quando ela freia)
    // Liga quando encosta; depois de ligada, o pescoço aguenta esticar (mais ainda com a gota andando rápido)
    // e só se rompe quando ela freia: aí a gota dá uma balançada
    const reach = 5 + Math.min(46, speed * 0.1);
    if (!blobLinked && gap < 3) blobLinked = true;
    else if (blobLinked && gap >= reach) {
      blobLinked = false;
      // Balançada ao romper: só no meio do caminho (ilha aberta). Voltando para o lado da ilha fechada ela inchava
      // ~5 px, passava dos 50 px da janela (cortada) e ficava tremendo no lugar (Esdras, 17/11).
      if (blobGoal && blobGoal.land) blobVel.r += 60;
      if (!blobRaf && blobGoal) { blobT = performance.now(); blobRaf = requestAnimationFrame(blobStep); }
    }
    if (!blobLinked) { blobNeck.setAttribute('d', ''); return; }
    let k = gap <= 0 ? 1 : Math.max(0, 1 - gap / Math.max(reach, 12));
    k = k * k * (3 - 2 * k);
    const tx = -ny, ty = nx;                        // ao longo da parede
    const g = Math.max(gap, 0);
    const Wx = cx - nx * dist, Wy = cy - ny * dist;  // ponto da parede
    const th = (0.28 + 0.58 * k) * Math.PI / 2;      // quanto da gota o pescoço abraça
    const wy = br * (0.22 + 0.95 * k);                // largura do pescoço na parede (encostando: um "menisco" largo)
    const sn = Math.sin(th), cs = Math.cos(th);
    const side = (s) => {
      const Ax = Wx - nx * 2 + tx * wy * s, Ay = Wy - ny * 2 + ty * wy * s;                  // na parede (um pouco para dentro)
      const Px = cx + br * (-nx * cs + tx * sn * s), Py = cy + br * (-ny * cs + ty * sn * s); // na gota
      const Tx = -(nx * sn + tx * cs * s), Ty = -(ny * sn + ty * cs * s);                     // tangente da gota, rumo à parede
      // saindo da parede: encostado, quase deitado nela (menisco); esticado, para fora e para dentro (cintura fina)
      const lean = 0.25 + 1.6 * (1 - k);
      const dl = Math.hypot(lean, 1);
      const h1 = g * 0.45 + wy * 0.55 + 1, h2 = g * 0.45 + br * 0.25 + 1;
      return {
        Ax, Ay, Px, Py,
        c1x: Ax + (nx * lean - tx * s) / dl * h1, c1y: Ay + (ny * lean - ty * s) / dl * h1,
        c2x: Px + Tx * h2, c2y: Py + Ty * h2,
      };
    };
    const a = side(1), b = side(-1);
    blobNeck.setAttribute('d', `M${f(a.Ax)},${f(a.Ay)} C${f(a.c1x)},${f(a.c1y)} ${f(a.c2x)},${f(a.c2y)} ${f(a.Px)},${f(a.Py)}` +
      ` L${f(cx)},${f(cy)} L${f(b.Px)},${f(b.Py)} C${f(b.c2x)},${f(b.c2y)} ${f(b.c1x)},${f(b.c1y)} ${f(b.Ax)},${f(b.Ay)}Z`);
  }

  // Gota + anel e relógio por cima; quando chega no botão, ele aparece no lugar
  function blobPaint() {
    drawBlob();
    const rest = restOf(), s = blobR() / 25;
    bubbleEl.style.transform = `translate(${(blob.x - rest.x).toFixed(1)}px, ${(blob.y - rest.y).toFixed(1)}px) scale(${s.toFixed(3)})`;
    const landed = !!blobGoal.land && Math.hypot(blob.x - blobGoal.x, blob.y - blobGoal.y) < 3;
    if (landed !== island.classList.contains('landed')) island.classList.toggle('landed', landed);
    bubbleEl.style.opacity = blobGoal.show && !landed ? '1' : '0';
  }

  const SPRING_K = 380, SPRING_C = 28;   // rigidez e amortecimento (massa 1)
  const shapeBox = document.querySelector('.shape'), shapeSvg = document.querySelector('.shape-svg'), shapePath = $('shapePath');
  const KEYS = ['w', 'h', 'r', 'e'];
  let cur = null, goal = null, vel = { w: 0, h: 0, r: 0, e: 0 }, springRaf = 0, springT = 0;

  function readGoal() {
    const cs = getComputedStyle(island);
    const n = (p) => parseFloat(cs.getPropertyValue(p)) || 0;
    const floating = document.documentElement.classList.contains('floating');
    return { w: n('--w'), h: n('--h'), r: n('--r'), e: floating ? 0 : n('--ear-size') };
  }

  // Canto contínuo (como os da Apple): a curva começa mais longe do canto e aperta no fim,
  // em vez do quarto de círculo. p = quanto o canto "come" de cada lado; c = puxada das alças.
  function corner(r, maxP) { const p = Math.max(0, Math.min(r * 1.35, maxP)); return [p, p * 0.32]; }

  function drawShape() {
    const { w, h, r } = cur;
    const e = Math.max(0, cur.e);
    const floating = document.documentElement.classList.contains('floating');
    shapeSvg.setAttribute('width', Math.max(1, w + 2 * e));
    shapeSvg.setAttribute('height', Math.max(1, h));
    shapeSvg.style.left = (-e) + 'px';
    shapeBox.style.width = w + 'px';    // a caixa acompanha a mola (centralizada pelo CSS), o desenho vai junto
    shapeBox.style.height = h + 'px';
    const L = e, R = e + w;
    // Líquido: enquanto a forma muda de tamanho, as bordas que andam embarrigam como uma gota (para fora crescendo,
    // para dentro encolhendo) e voltam retas quando ela para. Para fora, nunca passa do tamanho final (a janela não corta).
    const bottom = document.documentElement.classList.contains('at-bottom');
    // Mais contido (o Esdras viu calombos ao abrir/fechar do risquinho): no máx. 5/6 px, e nada indo para o risquinho
    // ou saindo dele (de 6 px para 160 px a velocidade é enorme e a forma ficava toda ondulada).
    const tinyEnd = h < 16 || (goal && goal.h < 16);
    let bx = tinyEnd ? 0 : Math.max(-5, Math.min(5, vel.w * 0.005));   // laterais
    let by = tinyEnd ? 0 : Math.max(-6, Math.min(6, vel.h * 0.008));   // borda que cresce na altura (embaixo da tela: a de cima)
    if (goal && bx > 0) bx = Math.min(bx, Math.max(0, (goal.w - w) / 2));
    if (goal && by > 0) by = Math.min(by, Math.max(0, goal.h - h) + 8);
    const bb = bottom ? 0 : by, tb = bottom ? -by : 0;
    const f = (v) => +v.toFixed(2);
    // reta de (x1,y1) a (x2,y2) que embarriga (ox, oy) no meio
    const edge = (x1, y1, x2, y2, ox, oy) => (Math.abs(ox) < 0.05 && Math.abs(oy) < 0.05) ? ` L${f(x2)},${f(y2)}`
      : ` C${f(x1 + (x2 - x1) / 3 + ox * 1.33)},${f(y1 + (y2 - y1) / 3 + oy * 1.33)} ${f(x1 + 2 * (x2 - x1) / 3 + ox * 1.33)},${f(y1 + 2 * (y2 - y1) / 3 + oy * 1.33)} ${f(x2)},${f(y2)}`;
    let d;
    if (floating) {   // pílula solta: quatro cantos contínuos
      const [p, c] = corner(r, Math.min(w, h) / 2);
      d = `M${f(L + p)},0` + edge(L + p, 0, R - p, 0, 0, tb) + ` C${f(R - c)},0 ${f(R)},${f(c)} ${f(R)},${f(p)}` +
          edge(R, p, R, h - p, bx, 0) + ` C${f(R)},${f(h - c)} ${f(R - c)},${f(h)} ${f(R - p)},${f(h)}` +
          edge(R - p, h, L + p, h, 0, bb) + ` C${f(L + c)},${f(h)} ${f(L)},${f(h - c)} ${f(L)},${f(h - p)}` +
          edge(L, h - p, L, p, -bx, 0) + ` C${f(L)},${f(c)} ${f(L + c)},0 ${f(L + p)},0 Z`;
    } else {          // grudada no topo: borda de cima reta, orelhas côncavas ligando à borda, cantos de baixo contínuos
      const [p, c] = corner(r, Math.min(w / 2, h));
      d = `M0,0 H${f(R + e)} Q${f(R)},0 ${f(R)},${f(e)}` + edge(R, e, R, h - p, bx, 0) +
          ` C${f(R)},${f(h - c)} ${f(R - c)},${f(h)} ${f(R - p)},${f(h)}` + edge(R - p, h, L + p, h, 0, bb) +
          ` C${f(L + c)},${f(h)} ${f(L)},${f(h - c)} ${f(L)},${f(h - p)}` + edge(L, h - p, L, e, -bx, 0) + ` Q${f(L)},0 0,0 Z`;
    }
    shapePath.setAttribute('d', d);
    if (coverArt) { islandArt.style.left = (-e) + 'px'; islandArt.style.width = (w + 2 * e) + 'px'; islandArt.style.height = h + 'px'; islandArt.style.clipPath = `path('${d}')`; }
    drawBlob();   // o pescoço da gota acompanha a borda da ilha
  }

  // O C# só deixa a janela do tamanho exato quando a forma E a gota do Pomodoro pararam. Antes ia só pela forma:
  // a gota (mola mais mole) ainda estava voltando para o lado da ilha e a janela encolhia por cima dela, cortando
  // e fazendo piscar (vídeo do Esdras, 17/11). A gota começa no setTimeout do springTo: espera um quadro antes de decidir.
  function animDone() {
    if (springRaf || blobRaf) return;
    requestAnimationFrame(() => { if (!springRaf && !blobRaf) post({ type: 'animDone', seq: modeSeq }); });
  }

  function springTo() {
    goal = readGoal();
    setTimeout(blobTo, 0);   // a gota do Pomodoro vai para o lugar do estado novo (depois do layout)
    const still = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!cur || still) { cur = { ...goal }; drawShape(); post({ type: 'animDone', seq: modeSeq }); return; }
    if (!springRaf) { springT = performance.now(); springRaf = requestAnimationFrame(springStep); }
  }

  // Passos fixos de 1/480 s: o movimento é o mesmo em 60, 144 ou 240 Hz (mais quadros = só mais liso),
  // e um quadro atrasado não deixa a animação em câmera lenta (anda o tempo que passou, até 50 ms)
  const PHYS_STEP = 1 / 480;

  // Quantos quadros a ilha consegue de verdade (o requestAnimationFrame segue o monitor). No fim de cada animação,
  // compara com a taxa do monitor (o C# manda "hz") e avisa o C#, que anota no log do --dev.
  let monitorHz = 60, frameTimes = [], lastFpsSent = 0;
  function frameStat(sec) { if (sec > 0 && frameTimes.length < 240) frameTimes.push(sec); }
  function frameReport() {
    const t = frameTimes; frameTimes = [];
    if (t.length < 8) return;
    t.sort((a, b) => a - b);
    const fps = Math.round(1 / t[t.length >> 1]);
    if (Math.abs(fps - lastFpsSent) < 4) return;
    lastFpsSent = fps;
    post({ type: 'fps', fps, hz: monitorHz });
  }
  function integrate(state, velo, target, keys, K, C, seconds) {
    for (let left = seconds; left > 1e-6; left -= PHYS_STEP) {
      const dt = Math.min(PHYS_STEP, left);
      for (const k of keys) {
        velo[k] += (-K * (state[k] - target[k]) - C * velo[k]) * dt;
        state[k] += velo[k] * dt;
      }
    }
  }

  function springStep(now) {
    const sec = Math.max(0, Math.min(0.05, (now - springT) / 1000));   // aba escondida e volta: não dá um salto
    springT = now;
    frameStat(sec);
    integrate(cur, vel, goal, KEYS, SPRING_K, SPRING_C, sec);
    let moving = false;
    for (const k of KEYS) if (Math.abs(vel[k]) > 0.3 || Math.abs(cur[k] - goal[k]) > 0.3) moving = true;
    if (!moving) {
      cur = { ...goal }; vel = { w: 0, h: 0, r: 0, e: 0 }; springRaf = 0;
      frameReport();
      drawShape();
      animDone();
      return;
    }
    drawShape();
    springRaf = requestAnimationFrame(springStep);
  }

  // Qualquer troca de estado, de altura da página aberta ou de formato reposiciona o alvo da mola
  new MutationObserver(springTo).observe(island, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(springTo).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  springTo();

  /* ---------------- Mensagens do C# ---------------- */
  window.chrome.webview.addEventListener('message', (e) => {
    const m = e.data;
    switch (m.type) {
      case 'settings':
        lang = V.I18N[m.language] ? m.language : 'en';
        document.documentElement.lang = V.langTag(lang);
        document.documentElement.classList.toggle('lite', !!m.lite);
        document.documentElement.classList.toggle('floating', m.style === 'float');   // formato: pílula solta
        document.documentElement.classList.toggle('at-bottom', !!m.bottom);
        document.documentElement.classList.toggle('tuck-line', !!m.tuckLine);   // em cima das abas: tracinho que abre com clique
        document.documentElement.dataset.skin = m.skin || 'default';
        if (V.useSkin) V.useSkin(m.skin);   // carrega só o arquivo desse tema
        tabPos = null; tabKey = ''; setTimeout(showPages, 0);                   // tema (Configurações → Temas)           // embaixo (acima da barra de tarefas): cresce para cima
        pomoOn = m.pomodoro !== false;
        openMode = m.openMode === 'click' ? 'click' : 'hover';
        hoverMs = Math.min(1500, Math.max(0, Number(m.hoverMs) || 0));
        document.documentElement.classList.toggle('open-click', openMode === 'click');
        applyLook(m.look || {});
        V.applyI18n(lang);
        showMonitors();
        tickClock();
        showMedia();
        showWater();
        showPomodoro();
        showSys(); showAlarms();
        showAgenda();          // textos montados pelo JS (Agora, Amanhã, Dia todo...) no idioma novo
        showWeather();
        showMiniWeather();
        showDevices();         // "1 conectado", nomes e títulos montados pelo JS
        showMiniDevices();
        showTodo();
        showAi();              // períodos, "em 3 IAs" e os números no idioma novo
        showBattery();
        showFocusTime();
        showMute($('muteBtn').classList.contains('muted'));
        if (lastPrivacy) showPrivacy(lastPrivacy);
        break;
      case 'pomodoro': onPomodoro(m); break;
      case 'pet': if (m.on) rest(m.ms || 0); else wake(); break;   // mascote: PC parado ou passadinha
      case 'tour':    if (V.tourPending && V.tourPending(m.version, m.seen)) post({ type: 'tourWant' }); break;   // C#: versão e tour já visto
      case 'tourStart': tourStart(); break;
      case 'mode':    modeSeq = m.seq || 0; setMode(m.mode); if (m.mode !== 'open') closeVol(); break;
      case 'media': {
        const changed = media && m.media && media.title !== m.media.title;
        if (m.keepCover && m.media && media) m.media.cover = media.cover;   // capa igual: o C# não manda de novo
        media = m.media; showMedia();
        if (mediaOsdIcon && island.classList.contains('alerting')) showMediaOsd();   // aviso de mídia na tela: mostra a música nova
        if (changed && mode === 'open') { const t = document.querySelector('.track'); t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap'); }
        break;
      }
      case 'volume':  if (volOpen) { vpShow(m.v, m.muted); vpIdle(); } else showVolume(m); showMute(m.muted); break;
      case 'volLevel': vpShow(m.v, m.muted); showMute(m.muted); break;
      case 'mute':    showMute(m.muted); break;
      case 'level':   onLevel(m.v); break;
      case 'privacy': showPrivacy(m); break;
      case 'sys':     sysOn = !!m.on; sysPin = m.pin || 'none'; if (!sysOn) { sys = null; sysHist.cpu = []; sysHist.ram = []; } showSys(); showPages(); break;
      case 'sysData': {
        sys = m;
        for (const k of ['cpu', 'ram']) { sysHist[k].push(m[k]); if (sysHist[k].length > 40) sysHist[k].shift(); }
        if (sysWatching) showSys(); else showMiniSys();   // página fechada: só o número da ilha fechada
        break;
      }
      case 'alarms':  alarmsOn = !!m.on; alarms = m.list || []; alarmNext = m.next || 0; showAlarms(); showPages(); break;
      case 'agenda':  agendaOn = !!m.on; agenda = m.events || []; calMonth = m.month || []; calFdow = m.fdow || 0; showAgenda(); showPages(); break;
      case 'weather':
        weatherOn = !!m.on; weather = m.weather; showQuick();
        wxUnit = m.unit === 'f' ? 'f' : 'c'; wxShow = m.show || 'both';
        showWeather(); showMiniWeather(); showPages();
        break;
      case 'water':   water = m.water; showWater(); break;
      case 'battery': battery = m; showBattery(); break;
      case 'sound':   soundOn = m.on; showWave(); break;
      case 'notice':  showNotice(m); break;
      case 'todo':    todoOn = m.on !== false; todos = m.items || []; showTodo(); showPages(); break;
      case 'ai':      aiOn = !!m.on; aiPin = m.pin || 'none'; aiData = m.data || null; aiBubbleOn = !!m.bubble; showAi(); showPages(); break;
      case 'devices': devicesOn = m.on !== false; devices = m.items || []; devUnsup = m.on !== false ? m.unsupported || [] : []; showDevices(); showPages(); break;
      case 'monitors': showMonitors(m); break;
      case 'peek':    island.classList.toggle('peek', !!m.on); requestAnimationFrame(fitMiniDevices); requestAnimationFrame(sendAiBubble); break;   // 0.11.0 (S4): ilha escondida mostrando só a hora + data
      case 'hz':      monitorHz = m.hz || 60; lastFpsSent = 0; break;   // taxa do monitor onde a ilha está
    }
  });

  document.addEventListener('contextmenu', (e) => e.preventDefault());
  post({ type: 'ready' });
  // Escala em que o WebView desenha de verdade (monitor × "Tamanho do texto" do Windows): o C# ajusta o tamanho da janela.
  // Avisa ao abrir e sempre que mudar (trocou de monitor, mudou a escala ou o tamanho do texto).
  (function watchScale() {
    post({ type: 'dpr', v: window.devicePixelRatio });
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', watchScale, { once: true });
  })();

})();
