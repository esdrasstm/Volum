/* =========================================================
   Volum — ponte de demonstração da ILHA (só para a landing page)
   No app, o C# (IslandForm.cs) conversa com a ilha por window.chrome.webview.
   Aqui este arquivo faz esse papel: música tocando (capas desenhadas aqui, sem marcas), onda do som,
   Pomodoro, água, agenda, bateria, avisos (faixas) e o mascote quando ninguém mexe.
   A página de fora (index.html) manda ações pelos botões da barra de tarefas desenhada:
     { volumIsland: true, action: 'music' | 'water' | 'pomo' | 'calendar' | 'charger' | 'headphones' | 'camera' }
   e recebe { volumIsland: true, type: 'openMixer' } quando seguram a ilha.
   Precisa ser carregado ANTES do island.js.
   ========================================================= */
(() => {
  'use strict';
  // Idioma: o mesmo do site (?lang= na página ou no iframe; senão, o idioma do navegador: pt, es, ou inglês)
  const L = (() => {
    let q = new URLSearchParams(location.search).get('lang');
    try { q = q || new URLSearchParams(parent.location.search).get('lang'); } catch (e) { /* fora do site */ }
    const l = (q || (navigator.languages && navigator.languages[0]) || navigator.language || 'pt').toLowerCase();
    return l.startsWith('pt') ? 'pt' : l.startsWith('es') ? 'es' : 'en';
  })();
  const tr = (pt, en, es) => (L === 'en' ? en : L === 'es' ? es : pt);
  const SKIN = new URLSearchParams(location.search).get('skin') || 'default';   // tema (para testar: ?skin=neon)
  let SKIN_NOW = SKIN;   // a seção Temas do site troca ao vivo

  const listeners = [];
  const send = (msg) => setTimeout(() => listeners.forEach((fn) => fn({ data: msg })), 0);
  window.volumDemoSend = send;   // testes: mandar à ilha uma mensagem como se fosse o C#
  const toPage = (msg) => { try { window.parent.postMessage(Object.assign({ volumIsland: true }, msg), '*'); } catch (e) { /* sem página de fora */ } };

  // ---------- Músicas de exemplo (capas em degradê desenhadas aqui) ----------
  const cover = (a, b, c) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='${a}'/><stop offset='.55' stop-color='${b}'/><stop offset='1' stop-color='${c}'/></linearGradient></defs>` +
    `<rect width='40' height='40' fill='url(#g)'/><circle cx='28' cy='13' r='6' fill='#fff' opacity='.35'/>` +
    `<path d='M0 30 Q10 24 20 29 T40 27 V40 H0z' fill='#000' opacity='.25'/></svg>`);
  const SONGS = [
    { title: tr('Noites de Verão', 'Summer Nights', 'Noches de Verano'), artist: tr('Lua Azul', 'Blue Moon', 'Luna Azul'), album: tr('Ao Vivo', 'Live', 'En Vivo'), cover: cover('#ff8a65', '#ba68c8', '#283593'), duration: 214 },
    { title: tr('Céu de Neon', 'Neon Sky', 'Cielo de Neón'), artist: tr('Os Satélites', 'The Satellites', 'Los Satélites'), album: tr('Órbita', 'Orbit', 'Órbita'), cover: cover('#22d3ee', '#6366f1', '#1e1b4b'), duration: 187 },
    { title: tr('Café às Sete', 'Coffee at Seven', 'Café a las Siete'), artist: 'Marina Sol', album: tr('Manhãs', 'Mornings', 'Mañanas'), cover: cover('#fde047', '#f97316', '#7c2d12'), duration: 241 },
    { title: tr('Onda Leve', 'Gentle Wave', 'Ola Suave'), artist: tr('Trio Maré', 'Tide Trio', 'Trío Marea'), album: tr('Litoral', 'Coastline', 'Litoral'), cover: cover('#86efac', '#14b8a6', '#134e4a'), duration: 199 },
  ];
  let song = 0, playing = true, position = 52, positionAt = Date.now();
  const nowPos = () => Math.min(SONGS[song].duration, position + (playing ? (Date.now() - positionAt) / 1000 : 0));
  const mediaMsg = () => {
    const s = SONGS[song];
    return { type: 'media', media: { title: s.title, artist: s.artist, album: s.album, app: 'Player', playing, position: nowPos(),
      duration: s.duration, updatedAt: Date.now(), cover: s.cover, canPrev: true, canNext: true, canSeek: true } };
  };
  function changeSong(step) {
    song = (song + step + SONGS.length) % SONGS.length;
    position = 0; positionAt = Date.now(); playing = true;
    send(mediaMsg());
    syncSound();
  }
  function togglePlay() {
    position = nowPos(); positionAt = Date.now(); playing = !playing;
    send(mediaMsg());
    syncSound();
  }

  // Onda do som: com música tocando, manda o nível ~10 vezes por segundo (como o C# faz com o som de verdade)
  let levelTimer = 0, t = 0;
  function syncSound() {
    send({ type: 'sound', on: playing });
    clearInterval(levelTimer);
    if (!playing) return;
    levelTimer = setInterval(() => {
      t += 0.33;
      const v = 0.25 + 0.45 * Math.abs(Math.sin(t)) * (0.6 + Math.random() * 0.4) + (Math.random() < 0.15 ? 0.25 : 0);
      send({ type: 'level', v: Math.min(1, v) });
    }, 110);
  }

  // ---------- Estado ----------
  let demoMuted = false;
  let mode = 'closed', seq = 0, hover = false, notice = null, noticeTimer = 0, volume = 0.6;
  const water = { enabled: true, goalMl: 2000, cupMl: 250, todayMl: 1250 };
  let pomo = { phase: 'idle', paused: false, leftMs: 0, totalMs: 1500000, done: 1, every: 4, focusMin: 25 };
  let pomoStartedAt = 0;
  const pomoMsg = () => Object.assign({ type: 'pomodoro' }, pomo,
    { leftMs: pomo.phase !== 'idle' && !pomo.paused ? Math.max(0, pomo.leftMs - (Date.now() - pomoStartedAt)) : pomo.leftMs });

  function setMode(m) {
    if (m === mode) return;
    mode = m;
    send({ type: 'mode', mode: m, seq: ++seq });
  }
  const resting = () => (hover && !notice ? 'open' : notice ? 'notice' : idle ? 'idle' : 'closed');

  // Faixa de aviso (água, Pomodoro, atividades) por alguns segundos
  function showNotice(n, ms) {
    notice = n;
    send(Object.assign({ type: 'notice', action: null, level: -1, text: '' }, n));
    setMode('notice');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(endNotice, ms || 4000);
  }
  function endNotice() {
    clearTimeout(noticeTimer);
    if (!notice) return;
    notice = null;
    send({ type: 'notice', icon: null });
    setMode(resting());
  }

  // Mascote: depois de um tempo sem ninguém mexer, a ilha fica só com ele (no app: PC parado há 10 min)
  let idle = false, idleTimer = 0;
  function poke() {
    clearTimeout(idleTimer);
    if (idle) { idle = false; send({ type: 'pet', on: false }); if (mode === 'idle') setMode(resting()); }
    idleTimer = setTimeout(() => { if (!hover && !notice) { idle = true; send({ type: 'pet', on: true, ms: 0 }); } }, 25000);
  }

  // ---------- Hover só em cima da forma (a janela da demo é maior que a ilha) ----------
  function insideShape(x, y) {
    const shape = document.querySelector('.shape');
    if (!shape) return false;
    const r = shape.getBoundingClientRect();
    return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 4 && y <= r.bottom + 8;
  }
  // 0.11.0: "Esconder por 10 s" (hideFor): no app a janela some; aqui a ilha fica transparente e ignora o mouse
  let hiddenUntil = 0, hideTimer = 0;
  function hideFor(sec) {
    const isl = document.getElementById('island');
    hover = false; setMode(idle ? 'idle' : 'closed');
    hiddenUntil = Date.now() + Math.min(60, Math.max(1, +sec || 10)) * 1000;
    if (isl) { isl.style.transition = 'opacity .25s ease'; isl.style.opacity = '0'; }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { hiddenUntil = 0; if (isl) isl.style.opacity = ''; }, hiddenUntil - Date.now());
  }
  function setHover(on) {
    if (hiddenUntil) on = false;
    if (on === hover) return;
    hover = on;
    poke();
    if (!notice) setMode(on ? 'open' : (idle ? 'idle' : 'closed'));
  }
  addEventListener('mousemove', (e) => setHover(insideShape(e.clientX, e.clientY)));
  document.addEventListener('mouseleave', () => setHover(false));
  addEventListener('blur', () => setHover(false));

  // ---------- Ações vindas da página (botões da barra de tarefas) ----------
  const ACTS = {
    music: () => { togglePlay(); showNotice({ icon: playing ? 'play' : 'pause', kind: 'osd', title: playing ? tr('Tocando', 'Playing', 'Reproduciendo') : tr('Pausado', 'Paused', 'En pausa'), text: SONGS[song].title }, 1800); },
    pomoEnd: () => showNotice({ icon: 'timer', kind: 'pomo', title: tr('Hora da pausa', 'Break time', 'Hora del descanso'), text: tr('5 min para descansar', '5 min to rest', '5 min para descansar'), action: tr('Beleza!', 'Got it!', '¡Vale!') }, 8000),
    water: () => showNotice({ icon: 'drop', kind: 'drop', title: tr('Hora da água', 'Water time', 'Hora del agua'), text: tr('Beba um copo', 'Drink a glass', 'Bebe un vaso'), action: '+250 ml' }, 7000),
    pomo: () => {
      pomo = { phase: 'focus', paused: false, leftMs: 25 * 60000, totalMs: 25 * 60000, done: 1, every: 4, focusMin: 25 };
      pomoStartedAt = Date.now();
      send(pomoMsg());
      showNotice({ icon: 'timer', kind: 'act', title: tr('Foco', 'Focus', 'Enfoque'), text: tr('25 min · bora!', "25 min · let's go!", '25 min · ¡vamos!') }, 2600);
    },
    calendar: () => showNotice({ icon: 'calendar', kind: 'act', title: tr('Em 10 min', 'In 10 min', 'En 10 min'), text: tr('Reunião de design', 'Design meeting', 'Reunión de diseño') }, 5000),
    charger: () => showNotice({ icon: 'charging', kind: 'act', title: tr('Carregando', 'Charging', 'Cargando'), text: '82%', level: 0.82 }, 2600),
    headphones: () => showNotice({ icon: 'headphones', kind: 'act', title: tr('Fone conectado', 'Headphones connected', 'Auriculares conectados'), text: tr('Fone sem fio', 'Wireless headphones', 'Auriculares inalámbricos') }, 2600),
    camera: () => {
      camOn = !camOn;
      send({ type: 'privacy', mic: camOn ? [tr('Chamada', 'Call', 'Llamada')] : [], cam: camOn ? [tr('Chamada', 'Call', 'Llamada')] : [] });
      if (camOn) showNotice({ icon: 'camera', kind: 'act', title: tr('Câmera em uso', 'Camera in use', 'Cámara en uso'), text: tr('Chamada', 'Call', 'Llamada') }, 2600);
    },
  };
  // 0.11.0: campos novos do settings da ilha (a demo usa o jeito padrão: abre passando o mouse, visual completo)
  const LOOK = { showMode: 'always', openMode: 'hover', hoverMs: 0, look: { hideWave: false, hideBattery: false, hideClockPlaying: false, navIcons: true } };
  let camOn = false;
  addEventListener('message', (e) => {
    const m = e.data || {};
    if (!m.volumIsland || !m.action) return;
    // Seção Temas do site: troca o tema da ilha ao vivo
    if (m.action === 'skin' && /^[a-z-]+$/.test(m.skin || '')) {
      SKIN_NOW = m.skin;
      send({ type: 'settings', language: L, lite: false, pomodoro: true, style: 'float', skin: SKIN_NOW, ...LOOK });
      return;
    }
    poke();
    ACTS[m.action]?.();
  });

  // ---------- O "C#" ----------
  // Tarefas de exemplo
  let todos = [
    { id: 't1', text: tr('Responder os e-mails', 'Reply to emails', 'Responder los correos'), done: true, created: 1 },
    { id: 't2', text: tr('Ligar para a Ana', 'Call Ana', 'Llamar a Ana'), done: false, created: 2 },
    { id: 't3', text: tr('Revisar o layout novo', 'Review the new layout', 'Revisar el diseño nuevo'), done: false, created: 3 },
  ];
  const sendTodo = () => send({ type: 'todo', on: true, items: todos });
  // Aparelhos sem fio de exemplo (no app vêm do Windows: Devices.cs)
  const sendDevices = () => send({ type: 'devices', on: true, items: [
    { id: 'a', name: tr('Fone QCY H3', 'QCY H3 earbuds', 'Auriculares QCY H3'), battery: 30, kind: 'headphones' },
    { id: 'b', name: 'MX Master 3S', battery: 82, kind: 'mouse' },
    { id: 'c', name: 'Pebble K380s', battery: 95, kind: 'keyboard' },
    { id: 'd', name: 'JBL Flip 6', battery: 14, kind: 'speaker' },
  ],
  // reconhecido, mas sem bateria legível ainda: a página mostra "Bateria ainda não suportada"
  unsupported: [{ id: 'e', name: 'Attack Shark X11', battery: null, supported: false, kind: 'mouse' }] });

  function onUi(m) {
    switch (m.type) {
      case 'ready': {
        const now = Date.now();
        send({ type: 'settings', language: L, lite: false, pomodoro: true, style: 'float', skin: SKIN_NOW, ...LOOK });
        send({ type: 'battery', present: true, percent: 82, charging: false });
        send({ type: 'water', water });
        send(mediaMsg());
        syncSound();
        send(pomoMsg());
        sendTodo();
        sendDevices();
        // Clima de exemplo (no app: Open-Meteo, pela cidade das configurações)
        const hr = new Date().getHours();
        send({ type: 'weather', on: true, unit: L === 'en' ? 'f' : 'c', show: 'both', weather: { place: tr('São Paulo', 'San Francisco', 'Madrid'), temp: 24, code: 2, day: hr >= 6 && hr < 18, max: 27, min: 18,
          hours: [0, 1, 2, 3, 4].map((i) => {
            const h = (hr + 1 + i) % 24;
            return { hour: String(h).padStart(2, '0'), temp: [24, 25, 23, 21, 20][i], code: [2, 1, 3, 61, 61][i], day: h >= 6 && h < 18 };
          }) } });
        send({ type: 'agenda', on: true, events: [
          { title: tr('Reunião de design', 'Design meeting', 'Reunión de diseño'), start: now + 40 * 60000, end: now + 100 * 60000, allDay: false },
          { title: tr('Academia', 'Gym', 'Gimnasio'), start: now + 4 * 3600000, end: now + 5 * 3600000, allDay: false },
          { title: tr('Aniversário da Ana', "Ana's birthday", 'Cumpleaños de Ana'), start: now + 20 * 3600000, end: now + 44 * 3600000, allDay: true },
        ] });
        send({ type: 'mode', mode: 'closed', seq: ++seq });
        // Dá oi ao abrir a página (no app: quando o PC liga)
        const h = new Date().getHours();
        setTimeout(() => showNotice({ icon: 'greet', kind: 'greet', title: h < 12 && h >= 5 ? tr('Bom dia!', 'Good morning!', '¡Buenos días!') : h < 18 && h >= 12 ? tr('Boa tarde!', 'Good afternoon!', '¡Buenas tardes!') : tr('Boa noite!', 'Good evening!', '¡Buenas noches!') }, 3200), 900);
        poke();
        break;
      }
      case 'hover': break;   // a demo decide o hover pela posição do mouse (acima)
      case 'clickOpen': break;   // 0.11.0: abrir com clique (a demo usa o hover)
      case 'hideFor': hideFor(m.sec); break;   // 0.11.0: esconder por 10 s
      case 'playPause': togglePlay(); break;
      case 'next': changeSong(1); break;
      case 'seek': position = Math.min(SONGS[song].duration, Math.max(0, m.s)); positionAt = Date.now(); send(mediaMsg()); break;
      case 'prev': changeSong(-1); break;
      case 'volStep': volume = Math.min(1, Math.max(0, volume + m.d * 0.02)); send({ type: 'volume', v: volume, muted: false }); break;
      case 'openMixer': toPage({ type: 'openMixer' }); break;
      case 'showSource': break;   // no app, traz o player para a frente
      case 'getVolume': send({ type: 'volLevel', v: volume, muted: demoMuted }); break;
      case 'setVolume': volume = Math.min(1, Math.max(0, m.v)); if (volume > 0) demoMuted = false; send({ type: 'mute', muted: demoMuted }); break;
      case 'toggleMute': demoMuted = !demoMuted; send({ type: 'mute', muted: demoMuted }); break;
      case 'waterAdd': water.todayMl = Math.max(0, water.todayMl + m.ml); send({ type: 'water', water }); break;
      case 'noticeAction': { const was = notice; endNotice(); if (was && was.icon === 'drop') onUi({ type: 'waterAdd', ml: 250 }); break; }
      case 'noticeClose': endNotice(); break;
      case 'pomoStart': ACTS.pomo(); break;
      // Tarefas (no app: o C# guarda em todo.json)
      case 'todoAdd': todos.push({ id: 't' + Date.now(), text: String(m.text || '').slice(0, 120), done: false, created: Date.now() }); sendTodo(); break;
      case 'todoToggle': todos.forEach((t) => { if (t.id === m.id) t.done = !t.done; }); sendTodo(); break;
      case 'todoRemove': todos = todos.filter((t) => t.id !== m.id); sendTodo(); break;
      case 'todoClear': todos = todos.filter((t) => !t.done); sendTodo(); break;
      case 'pomoPause': pomo.leftMs = pomoMsg().leftMs; pomo.paused = true; send(pomoMsg()); break;
      case 'pomoResume': pomo.paused = false; pomoStartedAt = Date.now(); send(pomoMsg()); break;
      case 'pomoSkip': case 'pomoStop': pomo = { phase: 'idle', paused: false, leftMs: 0, totalMs: 1500000, done: 1, every: 4, focusMin: 25 }; send(pomoMsg()); break;
      case 'idle': break;
    }
  }

  window.chrome = { webview: {
    postMessage: (m) => onUi(m),
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
  } };
})();
