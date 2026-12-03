/* =========================================================
   Volum — ponte de demonstração (só para a landing page)
   No app de verdade, o C# conversa com a interface por window.chrome.webview.
   Aqui, este arquivo faz o papel do C#: guarda volumes, simula o som dos apps,
   os medidores e o microfone, e responde às mesmas mensagens:
     interface -> "C#": ready | resize | setVolume | setMute | setTheme | setAutostart
                        | setLightMode | setLanguage | setMicDevice | setOutputDevice | hide | tick
     "C#" -> interface: settings | state | peaks | open | close
   Avisa a página de fora (a LP) por postMessage: resize, hide, lite.
   Precisa ser carregado ANTES do app.js.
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

  const listeners = [];
  const send = (msg) => setTimeout(() => listeners.forEach((fn) => fn({ data: msg })), 0);
  const toPage = (msg) => { try { window.parent.postMessage(Object.assign({ volumDemo: true }, msg), '*'); } catch (e) { /* sem página de fora */ } };

  // ---------- Ícones dos apps de exemplo (genéricos, sem marcas) ----------
  const icon = (c1, c2, glyph) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>" +
    "<stop offset='0' stop-color='" + c1 + "'/><stop offset='1' stop-color='" + c2 + "'/></linearGradient></defs>" +
    "<rect width='26' height='26' rx='7' fill='url(#g)'/>" + glyph + '</svg>');
  const W = "fill='none' stroke='#fff' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'";
  const ICONS = {
    musica: icon('#34d399', '#059669', "<path d='M10.5 17V8.5l7-1.5V15.5' " + W + "/><circle cx='8.8' cy='17' r='1.9' fill='#fff'/><circle cx='15.8' cy='15.5' r='1.9' fill='#fff'/>"),
    chamada: icon('#818cf8', '#4f46e5', "<path d='M7 14v-1.5a6 6 0 0112 0V14' " + W + "/><rect x='6' y='13.5' width='3.2' height='5' rx='1.4' fill='#fff'/><rect x='16.8' y='13.5' width='3.2' height='5' rx='1.4' fill='#fff'/>"),
    jogo: icon('#fb923c', '#ea580c', "<rect x='5.5' y='9.5' width='15' height='8' rx='4' " + W + "/><path d='M9.5 12v3M8 13.5h3' " + W + "/><circle cx='16.3' cy='12.6' r='1' fill='#fff'/><circle cx='17.8' cy='14.6' r='1' fill='#fff'/>"),
    navegador: icon('#38bdf8', '#0369a1', "<circle cx='13' cy='13' r='6.5' " + W + "/><path d='M6.5 13h13M13 6.5a10 10 0 010 13M13 6.5a10 10 0 000 13' " + W + "/>"),
  };

  // ---------- Estado "do Windows" ----------
  const settings = { theme: 'dark', autostart: true, glass: true, lite: false, language: L, skin: SKIN,
                     hotkey: { mods: 3, key: 86 },   // Ctrl+Alt+V
                     mixerOrder: [], mixerHidden: [] };   // 0.11.0: ordem e linhas ocultas (a demo guarda só enquanto a página está aberta)
  const model = {
    master: { volume: 0.72, muted: false },
    mic: {
      volume: 0.85, muted: false, id: 'mic-usb',
      devices: [
        { id: 'mic-usb', name: tr('Microfone (USB Audio)', 'Microphone (USB Audio)', 'Micrófono (USB Audio)') },
        { id: 'mic-headset', name: 'Headset (Bluetooth)' },
        { id: 'mic-array', name: 'Microphone Array (Realtek Audio)' },
      ],
    },
    output: {
      id: 'out-headset',
      devices: [
        { id: 'out-headset', name: tr('Fone de ouvido (Bluetooth)', 'Headphones (Bluetooth)', 'Auriculares (Bluetooth)') },
        { id: 'out-soundbar', name: 'Soundbar (HDMI)' },
        { id: 'out-speakers', name: tr('Alto-falantes (Realtek Audio)', 'Speakers (Realtek Audio)', 'Altavoces (Realtek Audio)') },
      ],
    },
    apps: [
      { id: 'chamada', name: tr('Chamada', 'Call', 'Llamada'), volume: 1, muted: false, active: true, icon: ICONS.chamada },
      { id: 'jogo', name: tr('Jogo', 'Game', 'Juego'), volume: 0.35, muted: false, active: true, icon: ICONS.jogo },
      { id: 'musica', name: tr('Música', 'Music', 'Música'), volume: 0.6, muted: false, active: true, icon: ICONS.musica },
      { id: 'navegador', name: tr('Navegador', 'Browser', 'Navegador'), volume: 0.8, muted: false, active: false, icon: ICONS.navegador },
      { id: '__system', name: 'Sons do sistema', volume: 0.5, muted: false, active: false, icon: null },
    ],
  };
  const findApp = (id) => model.apps.find((a) => a.id === id);

  function state() {
    const mic = model.mic;
    return {
      type: 'state',
      master: { volume: model.master.volume, muted: model.master.muted, peak: 0 },
      apps: model.apps.map((a) => ({ id: a.id, name: a.name, volume: a.volume, muted: a.muted, peak: 0, active: a.active, icon: a.icon })),
      mic: {
        volume: mic.volume, muted: mic.muted, id: mic.id, devices: mic.devices,
        device: (mic.devices.find((d) => d.id === mic.id) || mic.devices[0]).name,
      },
      output: {
        id: model.output.id, devices: model.output.devices,
        device: (model.output.devices.find((d) => d.id === model.output.id) || model.output.devices[0]).name,
      },
    };
  }

  // ---------- Som de mentirinha (medidores) ----------
  const t0 = performance.now();
  const wave = {
    // batida de música: pulso a cada ~0,46 s
    musica: (t) => 0.35 + 0.55 * Math.pow(Math.max(0, Math.sin(t * 6.8)), 6) + 0.1 * Math.random(),
    // voz numa chamada: frases de ~2 s com pausas
    chamada: (t) => (Math.sin(t * 0.9) > -0.2 ? 0.25 + 0.45 * Math.abs(Math.sin(t * 9.3) * Math.sin(t * 3.1)) : 0.02),
    // jogo: ruído contínuo com explosões de vez em quando
    jogo: (t) => 0.2 + 0.25 * Math.random() + (Math.sin(t * 0.7) > 0.93 ? 0.4 : 0),
  };
  // "Você falando" no microfone: fala por alguns segundos, cala por outros
  const micVoice = (t) => (Math.sin(t * 0.55) > 0.1 ? 0.04 + 0.22 * Math.abs(Math.sin(t * 8.1) * Math.sin(t * 2.3)) : 0.005);

  function peaks() {
    const t = (performance.now() - t0) / 1000;
    const apps = {};
    let loudest = 0;
    for (const a of model.apps) {
      const raw = a.active && wave[a.id] ? wave[a.id](t) : 0;
      const p = a.muted ? 0 : Math.min(1, raw * a.volume);
      apps[a.id] = p;
      loudest = Math.max(loudest, p);
    }
    const master = model.master.muted ? 0 : loudest * model.master.volume;
    const mic = model.mic.muted ? 0 : micVoice(t) * (0.4 + 0.6 * model.mic.volume);
    return { type: 'peaks', master, apps, mic };
  }

  // ---------- Tick (o mesmo "tic" baixinho do app, gerado na hora) ----------
  let audio;
  function tick() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const now = audio.currentTime;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.001);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      gain.connect(audio.destination);
      [1500, 3000].forEach((f, i) => {
        const osc = audio.createOscillator();
        osc.frequency.value = f;
        const g = audio.createGain();
        g.gain.value = i ? 0.3 : 1;
        osc.connect(g).connect(gain);
        osc.start(now);
        osc.stop(now + 0.05);
      });
    } catch (e) { /* navegador sem áudio: fica em silêncio */ }
  }

  // ---------- Abrir / fechar (como o clique na bandeja) ----------
  let timers = [];
  function open() {
    send(Object.assign({ type: 'settings' }, settings));
    send(state());
    send({ type: 'open' });
    timers.forEach(clearInterval);
    timers = [
      setInterval(() => send(state()), 1000),
      setInterval(() => send(peaks()), settings.lite ? 150 : 60),
    ];
  }
  function close() {
    timers.forEach(clearInterval);
    timers = [];
    send({ type: 'close' });
    toPage({ type: 'hide' });
  }

  // A página de fora (ícone da bandeja desenhado na LP) pede para abrir ou fechar
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (!m.volumDemo) return;
    if (m.action === 'open') open();
    if (m.action === 'close') close();
    // Seção Temas do site: troca o tema e abre de novo (para tocar a animação de abrir de cada tema)
    if (m.action === 'skin' && /^[a-z-]+$/.test(m.skin || '')) {
      settings.skin = m.skin;
      send(Object.assign({ type: 'settings' }, settings));
      send({ type: 'close' });
      setTimeout(open, 380);
    }
    // A página pode começar a escutar depois da primeira medida: repete a última altura
    if (m.action === 'sync' && lastHeight) toPage({ type: 'resize', height: lastHeight });
  });
  let lastHeight = 0;

  // ---------- Mensagens vindas da interface (o que o C# receberia) ----------
  function handle(m) {
    switch (m.type) {
      case 'ready': open(); break;
      case 'resize': lastHeight = m.height; toPage({ type: 'resize', height: m.height }); break;
      case 'setVolume': {
        if (m.id === '__master') model.master.volume = m.value;
        else if (m.id === '__mic') model.mic.volume = m.value;
        else { const a = findApp(m.id); if (a) a.volume = m.value; }
        break;
      }
      case 'setMute': {
        if (m.id === '__master') model.master.muted = m.muted;
        else if (m.id === '__mic') model.mic.muted = m.muted;
        else { const a = findApp(m.id); if (a) a.muted = m.muted; }
        break;
      }
      case 'setTheme': settings.theme = m.mode; break;
      case 'setLanguage': settings.language = m.lang; break;
      case 'setMixerLayout': settings.mixerOrder = m.order || []; settings.mixerHidden = m.hidden || []; break;   // arrastou/ocultou uma linha
      case 'setAutostart': settings.autostart = m.enabled; break;
      case 'setLightMode':
        settings.lite = m.enabled;
        toPage({ type: 'lite', on: m.enabled });
        if (timers.length) { clearInterval(timers[1]); timers[1] = setInterval(() => send(peaks()), m.enabled ? 150 : 60); }
        break;
      case 'setMicDevice': model.mic.id = m.id; send(state()); break;
      case 'setOutputDevice': model.output.id = m.id; send(state()); break;
      // Coração do mixer: na página do site, abre o mesmo "Apoiar o Volum" (Pix no Brasil, Ko-fi fora)
      case 'openSupport': try { window.parent.document.querySelector('[data-support]')?.click(); } catch (e) { /* demo aberta sozinha */ } break;
      case 'hide': close(); break;
      case 'tick': tick(); break;
      case 'setHotkey':   // no site não há atalho de verdade: só guarda e confirma
        settings.hotkey = { mods: m.mods, key: m.key };
        send(Object.assign({ type: 'hotkey', ok: true }, settings.hotkey));
        break;
      case 'openSettings': toPage({ type: 'settings' }); break;   // no site não há janela de configurações: a página avisa
      case 'openSite':   // já estamos no site: "Site do Volum" volta para o topo; sugestões rola até o formulário
        toPage({ type: m.section === 'feedback' ? 'feedback' : 'top' });
        break;
    }
  }

  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage: handle,
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
  };
})();
