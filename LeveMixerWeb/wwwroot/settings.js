/* =========================================================
   Volum — janela de configurações (settings.html)
   Textos, novidades e formatação vêm do shared.js (window.Volum).
   Fala com o C# (SettingsForm.cs) por mensagens JSON:
     C# -> JS : settings | systemTheme | hotkey | water
     JS -> C# : ready | setTheme | setLanguage | setAutostart | setLightMode | hotkeyRecord | setHotkey
                | setWater | testWater | setIsland | openSite
                | 0.11.0: setIslandShow | setIslandOpen | islandHotkeyRecord | setIslandHotkey | setOsdKinds | setScrollSound
                | setIslandLook | setTrayIcon | setMixerHidden | resetMixerLayout   (C# -> JS: islandHotkey)
                | dez/2026 (desenho "C", contrato-config-c): getMixerState | setAppVolume | setAppMute | setMixerLayout | waterAdd
                | openMixer | openIsland | getDevicesSummary   (C# -> JS: mixerState | focusToday | devicesSummary | page "pagina:sub")
   ========================================================= */
(() => {
  'use strict';

  const V = window.Volum;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  // Depois de mandar algo ao C#, os cartões de destaque se refazem (num quadro só)
  const post = (msg) => { window.chrome.webview.postMessage(msg); queueRender(); };
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)');

  let lang = 'pt';
  const t = (key) => V.t(lang, key);
  let version = '';
  let fromStore = false;   // instalado pela Microsoft Store

  /* ---------------- Seções (menu à esquerda) ----------------
     Itens com subitens, caminho e recolher: ver "Desenho C" no fim (showPage aceita "pagina:sub" e os nomes antigos) */
  const navItems = [...document.querySelectorAll('.nav-item')];

  /* ---------------- Tema e idioma ---------------- */
  // Marca a opção escolhida num seletor (tema ou idioma); a pílula desliza até ela
  function selectSegment(seg, value) {
    [...seg.querySelectorAll('button')].forEach((b, i) => {
      const on = b.dataset.value === value;
      b.setAttribute('aria-checked', String(on));
      if (on) seg.style.setProperty('--seg-i', i);
    });
  }

  // Tema efetivo (claro/escuro). "Sistema" segue o tema do Windows que o C# informa (systemDark)
  let systemDark = null;
  function applyScheme() {
    const mode = root.dataset.theme;
    const sysLight = systemDark === null ? prefersLight.matches : !systemDark;
    root.dataset.scheme = mode === 'light' || (mode === 'system' && sysLight) ? 'light' : 'dark';
  }
  prefersLight.addEventListener('change', applyScheme);

  function setTheme(mode) {
    root.dataset.theme = mode;
    selectSegment($('themeSeg'), mode);
    applyScheme();
  }

  // Idioma: menu suspenso com "Automático" + os 16 (nomes no próprio idioma; o C# resolve o "auto" e manda o idioma de verdade)
  let langPref = 'auto';
  const langBtn = $('langBtn'), langMenu = $('langMenu'), langCur = $('langCur');
  const langName = (code) => (V.LANGS.find(([c]) => c === code) || [code, code])[1];
  langMenu.innerHTML = '';
  for (const [code, name] of [['auto', '']].concat(V.LANGS)) {
    const li = document.createElement('li');
    li.dataset.value = code;
    li.id = 'lang-opt-' + code;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    if (code === 'auto') { li.className = 'lang-auto'; li.dataset.i18n = 'langAuto'; }
    else { li.textContent = name; li.lang = V.langTag(code); }
    langMenu.append(li);
  }

  // Botão: no automático mostra "Automático (idioma do Windows)" e, apagado, o idioma que ele escolheu
  function showLangPick() {
    const sel = langPref === 'auto' ? 'auto' : lang;
    langMenu.querySelectorAll('li').forEach((li) => li.setAttribute('aria-selected', String(li.dataset.value === sel)));
    langCur.replaceChildren();
    if (sel === 'auto') {
      const a = document.createElement('span');
      a.textContent = t('langAuto');
      const r = document.createElement('span');
      r.className = 'lang-cur-sub';
      r.textContent = langName(lang);
      r.lang = V.langTag(lang);
      langCur.append(a, r);
    } else {
      langCur.textContent = langName(lang);
    }
    langCur.lang = sel === 'auto' ? '' : V.langTag(lang);
  }

  let langActive = null;   // opção com o "foco" do teclado dentro da lista
  function markLangActive(li) {
    langMenu.querySelectorAll('li.active').forEach((x) => x.classList.remove('active'));
    langActive = li;
    if (!li) { langMenu.removeAttribute('aria-activedescendant'); return; }
    li.classList.add('active');
    langMenu.setAttribute('aria-activedescendant', li.id);
    li.scrollIntoView({ block: 'nearest' });
  }

  let langOpen = false;
  langMenu.hidden = true;
  function openLangMenu() {
    if (langOpen) return;
    langOpen = true;
    langMenu.hidden = false;
    langBtn.setAttribute('aria-expanded', 'true');
    $('langPick').classList.add('open');
    markLangActive(langMenu.querySelector('li[aria-selected="true"]') || langMenu.firstElementChild);
    requestAnimationFrame(() => { if (langOpen) langMenu.classList.add('shown'); });   // escorre para baixo (CSS)
    langMenu.focus({ preventScroll: true });
  }

  function closeLangMenu(focusBtn) {
    if (!langOpen) return;
    langOpen = false;
    langMenu.classList.remove('shown');
    langBtn.setAttribute('aria-expanded', 'false');
    $('langPick').classList.remove('open');
    const done = () => { if (!langOpen) langMenu.hidden = true; };
    if (root.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches) done();
    else setTimeout(done, 180);
    if (focusBtn) langBtn.focus();
  }

  function pickLang(code) {
    closeLangMenu(true);
    // um idioma: troca na hora; "Automático": o C# responde com o idioma do Windows (mensagem language)
    if (code === 'auto') { langPref = 'auto'; showLangPick(); } else setLanguage(code, code);
    post({ type: 'setLanguage', lang: code });
  }

  langBtn.addEventListener('click', () => (langOpen ? closeLangMenu(false) : openLangMenu()));
  langBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openLangMenu(); }
  });
  langMenu.addEventListener('click', (e) => {
    const li = e.target.closest('li[role="option"]');
    if (li) pickLang(li.dataset.value);
  });
  langMenu.addEventListener('mousemove', (e) => {
    const li = e.target.closest('li[role="option"]');
    if (li && li !== langActive) markLangActive(li);
  });
  langMenu.addEventListener('keydown', (e) => {
    const items = [...langMenu.querySelectorAll('li')];
    let i = items.indexOf(langActive);
    if (e.key === 'ArrowDown') { e.preventDefault(); markLangActive(items[Math.min(items.length - 1, i + 1)]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); markLangActive(items[Math.max(0, i - 1)]); }
    else if (e.key === 'Home') { e.preventDefault(); markLangActive(items[0]); }
    else if (e.key === 'End') { e.preventDefault(); markLangActive(items[items.length - 1]); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (langActive) pickLang(langActive.dataset.value); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLangMenu(true); }
    else if (e.key === 'Tab') closeLangMenu(false);
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      // primeira letra: pula para o próximo idioma que começa com ela
      const k = e.key.toLocaleLowerCase();
      const next = items.slice(i + 1).concat(items.slice(0, i + 1)).find((li) => li.textContent.trim().toLocaleLowerCase().startsWith(k));
      if (next) markLangActive(next);
    }
  });
  document.addEventListener('pointerdown', (e) => { if (!$('langPick').contains(e.target)) closeLangMenu(false); });

  function setLanguage(value, pref) {
    lang = V.I18N[value] ? value : 'en';
    if (pref) langPref = pref;
    root.lang = V.langTag(lang);
    showLangPick();
    V.applyI18n(lang);
    document.title = `Volum — ${t('settings')}`;
    showHotkey();
    showWater();
    showFocus();
    showIsland();
    showMixerHidden();
    showAbout();
    setCollapsed(app.classList.contains('collapsed'));   // dica do botão no idioma novo
    stripKey = '';
    drawMixer();
    queueRender();
  }

  $('themeSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    setTheme(b.dataset.value);
    post({ type: 'setTheme', mode: b.dataset.value });
  }));


  $('autostart').addEventListener('change', (e) => post({ type: 'setAutostart', enabled: e.target.checked }));
  $('lite').addEventListener('change', (e) => { root.classList.toggle('lite', e.target.checked); post({ type: 'setLightMode', enabled: e.target.checked }); });   // modo leve: a janela também para de animar

  /* ---------------- Atalho para abrir ---------------- */
  // Quem registra o atalho no Windows é o C#; aqui só mostramos o atual e gravamos um novo.
  // Mods = soma de Alt 1, Ctrl 2, Shift 4 (como no Windows); key = código da tecla (VK); 0 = desligado.
  // Dois gravadores iguais: o do mixer (página Atalho) e o da ilha (página Ilha, 0.11.0). Um grava por vez.
  const hotkeyBtn = $('hotkeyBtn');
  const hotkeyHint = $('hotkeyHint');
  let hotkey = { mods: 2 | 1, key: 86 };
  let recording = false;
  let islandHotkey = { mods: 0, key: 0 };
  let islandRecording = false;

  const keyName = (vk) =>
    (vk >= 65 && vk <= 90) || (vk >= 48 && vk <= 57) ? String.fromCharCode(vk)
      : vk >= 112 && vk <= 135 ? 'F' + (vk - 111) : '?';

  const hotkeyLabel = (h) => !h.key ? t('hotkeyOff')
    : [h.mods & 2 && 'Ctrl', h.mods & 1 && 'Alt', h.mods & 4 && 'Shift', keyName(h.key)].filter(Boolean).join(' + ');

  // Tecla física → código do Windows: letras, números e F1–F24 (não depende do layout do teclado)
  function codeToVk(code) {
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1].charCodeAt(0);
    if ((m = /^Digit(\d)$/.exec(code))) return 48 + +m[1];
    if ((m = /^F(\d{1,2})$/.exec(code)) && +m[1] <= 24) return 111 + +m[1];
    return 0;
  }

  function showHotkey(hint) {
    hotkeyBtn.textContent = recording ? t('hotkeyPress') : hotkeyLabel(hotkey);
    hotkeyBtn.classList.toggle('recording', recording);
    hotkeyHint.textContent = hint || t(recording ? 'hotkeyRecordHint' : 'hotkeyHint');
  }

  // Gravando, o C# solta o atalho atual (senão apertar as mesmas teclas abriria o mixer)
  function setRecording(on) {
    if (recording === on) return;
    recording = on;
    post({ type: 'hotkeyRecord', on });
    showHotkey();
  }

  function saveHotkey(mods, key) {
    recording = false;
    showHotkey();
    post({ type: 'setHotkey', mods, key });         // o C# responde com "hotkey" (ok ou em uso)
  }

  hotkeyBtn.addEventListener('click', () => { setIslandRecording(false); setRecording(!recording); });
  hotkeyBtn.addEventListener('blur', () => setRecording(false));

  /* Atalho da ilha: abre/fecha a ilha de qualquer lugar (o C# registra; padrão desligado).
     Mesmas regras do atalho do mixer; não pode ser igual a ele. Resposta do C#: "islandHotkey" { ok, mods, key }. */
  const islandHotkeyBtn = $('islandHotkeyBtn');
  function showIslandHotkey(hint) {
    islandHotkeyBtn.textContent = islandRecording ? t('hotkeyPress') : hotkeyLabel(islandHotkey);
    islandHotkeyBtn.classList.toggle('recording', islandRecording);
    $('islandHotkeyHint').textContent = hint || t(islandRecording ? 'hotkeyRecordHint' : 'islandHotkeyHint');
  }
  function setIslandRecording(on) {
    if (islandRecording === on) return;
    islandRecording = on;
    post({ type: 'islandHotkeyRecord', on });
    showIslandHotkey();
  }
  function saveIslandHotkey(mods, key) {
    islandRecording = false;
    if (key && mods === hotkey.mods && key === hotkey.key) {   // igual ao do mixer: avisa e não troca
      post({ type: 'islandHotkeyRecord', on: false });
      return showIslandHotkey(t('islandHotkeySame'));
    }
    showIslandHotkey();
    post({ type: 'setIslandHotkey', mods, key });
  }
  islandHotkeyBtn.addEventListener('click', () => { setRecording(false); setIslandRecording(!islandRecording); });
  islandHotkeyBtn.addEventListener('blur', () => setIslandRecording(false));

  document.addEventListener('keydown', (e) => {
    if (!recording && !islandRecording) return;
    e.preventDefault();
    const island = islandRecording;
    const stop = () => (island ? setIslandRecording(false) : setRecording(false));
    const save = (mods, key) => (island ? saveIslandHotkey(mods, key) : saveHotkey(mods, key));
    if (e.key === 'Escape') return stop();
    if (e.key === 'Backspace' || e.key === 'Delete') return save(0, 0);
    const vk = codeToVk(e.code);
    if (!vk) return;                                // só Ctrl/Alt/Shift até agora: espera a tecla
    const mods = (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.shiftKey ? 4 : 0);
    // Sem Ctrl ou Alt, a tecla (ou Shift + tecla) pararia de funcionar em todos os apps e jogos
    if (!(mods & 3)) return island ? showIslandHotkey(t('hotkeyNeedMod')) : showHotkey(t('hotkeyNeedMod'));
    save(mods, vk);
  });

  /* ---------------- Lembrete de água ---------------- */
  // Quem lembra e guarda tudo é o C# (Water.cs). Meta e copo: os botões − e + andam nestas listas.
  // Intervalo: livre (a pessoa digita os minutos); − e + andam de 5 em 5.
  const WATER_STEPS = {
    goalMl: [1000, 1500, 2000, 2500, 3000, 3500, 4000],
    cupMl: [150, 200, 250, 300, 330, 350, 500],   // 330 ml: a latinha / copo americano grande (pedido de 11/11)
  };
  const EVERY_MIN = 5, EVERY_MAX = 480, EVERY_STEP = 5;
  const clampEvery = (m) => Math.min(EVERY_MAX, Math.max(EVERY_MIN, Math.round(m) || 60));
  const everyInput = $('waterEvery');
  let water = { enabled: false, goalMl: 2000, intervalMin: 60, cupMl: 250, todayMl: 0, sound: true };

  // Posição na lista mais perto do valor atual (o C# pode ter guardado um valor fora da lista)
  const nearest = (list, v) => list.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(list[best] - v) ? i : best), 0);

  function showWater() {
    $('waterOn').checked = water.enabled;
    $('waterSound').checked = water.sound !== false;
    $('waterOptions').hidden = !water.enabled;
    document.querySelectorAll('#waterOptions .stepper').forEach((st) => {
      const field = st.dataset.field;
      if (field === 'intervalMin') {
        if (document.activeElement !== everyInput) everyInput.value = water.intervalMin;   // não atrapalha quem está digitando
        st.querySelector('[data-step="-1"]').disabled = water.intervalMin <= EVERY_MIN;
        st.querySelector('[data-step="1"]').disabled = water.intervalMin >= EVERY_MAX;
        return;
      }
      const list = WATER_STEPS[field], i = nearest(list, water[field]);
      st.querySelector('output').textContent = V.fmtMl(water[field], lang);
      st.querySelector('[data-step="-1"]').disabled = i <= 0;
      st.querySelector('[data-step="1"]').disabled = i >= list.length - 1;
    });
    $('waterToday').textContent = water.enabled
      ? t('waterToday').replace('{0}', t('waterOf').replace('{0}', V.fmtMl(water.todayMl, lang)).replace('{1}', V.fmtMl(water.goalMl, lang)))
      : '';
  }

  const saveWater = () => post({
    type: 'setWater', enabled: water.enabled, goalMl: water.goalMl, intervalMin: water.intervalMin, cupMl: water.cupMl, sound: water.sound !== false,
  });

  $('waterOn').addEventListener('change', (e) => {
    water.enabled = e.target.checked;
    showWater();
    saveWater();
  });

  document.querySelectorAll('#waterOptions .stepper').forEach((st) => st.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const field = st.dataset.field, step = Number(b.dataset.step);
    if (field === 'intervalMin') {
      // − / +: vai para o próximo múltiplo de 5 (ex.: 47 → 45 ou 50)
      const m = water.intervalMin;
      water.intervalMin = clampEvery(step > 0 ? Math.floor(m / EVERY_STEP) * EVERY_STEP + EVERY_STEP
                                              : Math.ceil(m / EVERY_STEP) * EVERY_STEP - EVERY_STEP);
    } else {
      const list = WATER_STEPS[field];
      water[field] = list[Math.min(list.length - 1, Math.max(0, nearest(list, water[field]) + step))];
    }
    showWater();
    saveWater();
  }));

  // Intervalo digitado: vale ao sair do campo ou com Enter (de 5 a 480 minutos)
  const applyEvery = () => {
    const m = clampEvery(Number(everyInput.value));
    everyInput.value = m;
    if (m === water.intervalMin) return;
    water.intervalMin = m;
    showWater();
    saveWater();
  };
  everyInput.addEventListener('change', applyEvery);
  everyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') everyInput.blur(); });

  $('waterSound').addEventListener('change', (e) => { water.sound = e.target.checked; saveWater(); });
  $('waterTest').addEventListener('click', () => post({ type: 'testWater' }));

  /* ---------------- Ilha ---------------- */
  let islandOn = false;
  $('islandOn').addEventListener('change', (e) => {
    islandOn = e.target.checked;
    showFocus();
    showAppNotes('');
    post({ type: 'setIsland', enabled: islandOn });
  });
  /* Notificações dos apps: só na versão da Store (o Windows exige); na do GitHub fica desligada com o aviso */
  let appNotesSupported = false;
  function showAppNotes(msg) {
    $('appNotesOn').disabled = !appNotesSupported || !islandOn;
    $('appNotesHint').textContent = msg || (appNotesSupported ? t('appNotesHint') : t('appNotesStoreOnly'));
  }
  $('appNotesOn').addEventListener('change', (e) => {
    showAppNotes(e.target.checked ? t('appNotesAsking') : '');
    post({ type: 'setAppNotes', on: e.target.checked });
  });

  /* ---------- Mudar de forma: carregando e botões ---------- */
  // Texto de status com a forma que se transforma na frente (carregando)
  function busyText(el, text) {
    const sp = document.createElement('span');
    sp.className = 'morph-spin';
    el.replaceChildren(sp, document.createTextNode(text));
  }
  // Botão que vira círculo carregando (busy), depois ✓ (done) e volta a ser botão (idle). A largura é animada
  // de um número para outro (auto não anima): mede antes, fixa, e solta quando volta.
  function morphButton(btn) {
    if (btn.classList.contains('morph')) return;
    btn.classList.add('morph');
    const label = document.createElement('span');
    label.className = 'bm-label';
    label.append(...btn.childNodes);
    if (btn.dataset.i18n) { label.dataset.i18n = btn.dataset.i18n; delete btn.dataset.i18n; }   // a tradução vai para o texto de dentro
    const spin = document.createElement('span'); spin.className = 'bm-icon bm-spin'; spin.innerHTML = '<span class="morph-spin"></span>';
    const ok = document.createElement('span'); ok.className = 'bm-icon bm-ok'; ok.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>';
    btn.append(label, spin, ok);
  }
  function setMorph(btn, state) {
    morphButton(btn);
    clearTimeout(btn._morphT);
    const h = btn.offsetHeight;
    if (state === 'idle') {
      if (!btn.style.width) return;
      btn.style.width = btn._fullW + 'px';
      btn.classList.remove('busy', 'done');
      btn._morphT = setTimeout(() => { btn.style.width = ''; }, 450);
      return;
    }
    if (!btn.style.width) { btn._fullW = btn.offsetWidth; btn.style.width = btn._fullW + 'px'; void btn.offsetWidth; }
    btn.style.width = h + 'px';
    btn.classList.toggle('busy', state === 'busy');
    btn.classList.toggle('done', state === 'done');
    if (state === 'done') btn._morphT = setTimeout(() => setMorph(btn, 'idle'), 1300);
  }

  /* Agenda: salva o endereço iCal e o C# baixa para conferir */
  $('calSave').addEventListener('click', () => {
    const url = $('calUrl').value.trim();
    $('calSave').disabled = true;
    $('calStatus').classList.remove('bad');
    if (url) { busyText($('calStatus'), t('calLoading')); setMorph($('calSave'), 'busy'); } else $('calStatus').textContent = '';
    post({ type: 'setCalendar', url });
  });
  $('calUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('calSave').click(); });

  /* Clima: salva a cidade e o C# procura e baixa a previsão para conferir */
  $('wxSave').addEventListener('click', () => {
    const city = $('wxCity').value.trim();
    $('wxSave').disabled = true;
    $('wxStatus').classList.remove('bad');
    if (city) { busyText($('wxStatus'), t('wxLoading')); setMorph($('wxSave'), 'busy'); } else $('wxStatus').textContent = '';
    post({ type: 'setWeather', city });
  });
  $('wxCity').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('wxSave').click(); });

  /* ---------------- Temas ----------------
     Cartões com prévia (mini mixer + mascote). Para um tema novo: o nome aqui, as regras no skins.css e o nome aceito no
     "setSkin" do SettingsForm.cs. tag: etiqueta do cartão (ex.: grátis). group: seção da página (SKIN_GROUPS, nessa ordem). */
  const SKIN_GROUPS = [['classic', 'skinGroupClassic'], ['summer', 'skinGroupSummer'], ['winter', 'skinGroupWinter']];
  const SKINS = [
    { id: 'default', name: 'skinDefault', group: 'classic' },
    { id: 'glass', name: 'skinGlass', tag: 'skinFree', group: 'classic' },
    { id: 'miami', name: 'skinMiami', tag: 'skinFree', group: 'summer' },
    { id: 'sunset', name: 'skinSunset', tag: 'skinFree', group: 'summer' },
    { id: 'christmas', name: 'skinChristmas', tag: 'skinFree', group: 'winter' },
    { id: 'snowy', name: 'skinSnowy', tag: 'skinFree', group: 'winter' },
    { id: 'candy', name: 'skinCandy', tag: 'skinFree', group: 'winter' },
    { id: 'sleigh', name: 'skinSleigh', tag: 'skinFree', group: 'winter' },
  ];
  let skin = 'default';
  $('surveyBtn')?.addEventListener('click', () => post({ type: 'openSite', section: 'survey' }));   // pesquisa no site
  function showSkins() {
    const list = $('skinList');
    if (!list.children.length) {
      // Uma seção por grupo: título (ocupa a linha toda) e os cartões do grupo
      const cards = SKINS.map((k) => {
        const b = document.createElement('button');
        b.className = 'skin-card';
        b.dataset.skin = k.id;
        b.setAttribute('role', 'radio');
        // A prévia usa o próprio tema (data-skin no cartão): mini cartão do mixer com o mascote e um slider
        b.innerHTML = '<span class="skin-prev" data-skin="' + k.id + '"><div class="deco" aria-hidden="true"><i class="d-snow1"></i><i class="d-snow2"></i><i class="d-cap"></i><i class="d-base"></i><i class="d-l d-l0"></i><i class="d-l d-l1"></i><i class="d-l d-l2"></i><i class="d-l d-l3"></i><i class="d-pile"></i><i class="d-sleigh"></i></div><span class="sp-mascot"></span><span class="sp-bar"><i></i></span><span class="sp-bar short"><i></i></span></span>' +
          '<span class="skin-name"></span>' + (k.tag ? '<span class="skin-tag"></span>' : '');
        b.querySelector('.sp-mascot').innerHTML = V.MASCOT_PX;
        b.querySelector('.skin-name').textContent = t(k.name);
        if (k.tag) b.querySelector('.skin-tag').textContent = t(k.tag);
        b.addEventListener('click', () => { skin = k.id; showSkins(); post({ type: 'setSkin', skin: k.id }); });
        return b;
      });
      list.replaceChildren(...SKIN_GROUPS.flatMap(([g, title]) => {
        const h = document.createElement('div');
        h.className = 'skin-group';
        h.dataset.title = title;
        return [h, ...cards.filter((b) => SKINS.find((k) => k.id === b.dataset.skin).group === g)];
      }));
    }
    list.querySelectorAll('.skin-group').forEach((h) => { h.textContent = t(h.dataset.title); });
    list.querySelectorAll('.skin-card').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.skin === skin));
      b.querySelector('.skin-name').textContent = t(SKINS.find((k) => k.id === b.dataset.skin).name);
    });
  }

  /* Uso das IAs (Ilha → Páginas): ligar, o que fica na ilha fechada e os tokens */
  const AI_NAMES = VolumAI.names;   // nomes e ícones: ai-brands.js
  let ai = { on: false, pin: 'none', tokens: true, apps: [] };
  function showAiOpts() {
    $('aiOn').checked = !!ai.on;
    $('aiTokensOn').checked = ai.tokens !== false;
    $('aiBubbleOn').checked = !!ai.bubble;
    $('aiPinRow').hidden = $('aiTokRow').hidden = $('aiBubRow').hidden = $('aiAppsRow').hidden = $('aiPrivacyNote').hidden = !ai.on;
    showAiApps();
    // Uma IA fixada pela ilha (clique na lista): nenhum botão aceso e o nome dela embaixo
    const one = AI_NAMES[ai.pin];
    selectSegment($('aiPinSeg'), one ? '' : ai.pin);
    $('aiPinSeg').classList.toggle('none-on', !!one);
    $('aiPinnedNote').hidden = !one;
    if (one) $('aiPinnedNote').textContent = t('aiPinnedOne').replace('{0}', one);
  }
  // Lista das IAs: ícone, nome, se foi achada neste PC e a chave (desligada até achar; liga sozinha no C#)
  function showAiApps() {
    const box = $('aiApps');
    const apps = (ai.apps && ai.apps.length) ? ai.apps : VolumAI.ids.map((id) => ({ id, on: false, found: false }));
    box.replaceChildren(...apps.map((a) => {
      const row = document.createElement('div'); row.className = 'ai-app' + (a.on ? ' on' : '');
      const ico = document.createElement('span'); ico.className = 'ai-app-ico'; ico.innerHTML = VolumAI.icon(a.id);   // desenho fixo do ai-brands.js
      const txt = document.createElement('span'); txt.className = 'ai-app-text';
      const b = document.createElement('b'); b.textContent = AI_NAMES[a.id] || a.id;
      const sm = document.createElement('small'); sm.textContent = t(a.found ? 'aiFound' : 'aiNotFound');
      txt.append(b, sm);
      const sw = document.createElement('label'); sw.className = 'switch';
      const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!a.on;
      inp.setAttribute('aria-label', b.textContent);
      inp.addEventListener('change', () => { a.on = inp.checked; row.classList.toggle('on', a.on); post({ type: 'setAiApp', id: a.id, on: a.on }); });
      sw.append(inp, document.createElement('span'));
      row.append(ico, txt, sw);
      return row;
    }));
  }
  const saveAi = () => post({ type: 'setAi', on: !!ai.on, pin: ai.pin, tokens: ai.tokens !== false, bubble: !!ai.bubble });
  $('aiOn').addEventListener('change', (e) => { ai.on = e.target.checked; showAiOpts(); saveAi(); });
  $('aiTokensOn').addEventListener('change', (e) => { ai.tokens = e.target.checked; saveAi(); });
  $('aiBubbleOn').addEventListener('change', (e) => { ai.bubble = e.target.checked; saveAi(); });
  $('aiPinSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { ai.pin = b.dataset.value; showAiOpts(); saveAi(); }));

  /* Sistema (Ilha → Páginas): ligar e o que fica na ilha fechada */
  let sysCfg = { on: false, pin: 'none' };
  function showSysOpts() {
    $('sysOn').checked = !!sysCfg.on;
    $('sysPinRow').hidden = !sysCfg.on;
    selectSegment($('sysPinSeg'), sysCfg.pin || 'none');
  }
  const saveSys = () => post({ type: 'setSys', on: !!sysCfg.on, pin: sysCfg.pin });
  $('sysOn').addEventListener('change', (e) => { sysCfg.on = e.target.checked; showSysOpts(); saveSys(); });
  $('sysPinSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { sysCfg.pin = b.dataset.value; showSysOpts(); saveSys(); }));

  /* Alarmes (Bem-estar): ligar, lista editável (cada mudança salva na hora), som e soneca.
     O id de um alarme novo nasce aqui (o C# aceita). Enquanto a pessoa digita, a lista não é redesenhada. */
  let alarmCfg = { on: false, sound: 'bell', snooze: 10, list: [] };
  const newId = () => Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  const saveAlarm = (a) => post({ type: 'alarmSave', alarm: { id: a.id, time: a.time, name: a.name || '', days: a.days | 0, on: !!a.on } });
  function alarmRow(a) {
    const row = document.createElement('div');
    row.className = 'alarm-row' + (a.on ? '' : ' off');
    const time = document.createElement('input');
    time.type = 'time'; time.value = a.time; time.required = true;
    time.setAttribute('aria-label', t('alarmTitle'));
    time.addEventListener('change', () => { if (!/^\d\d:\d\d$/.test(time.value)) return; a.time = time.value; saveAlarm(a); });
    const name = document.createElement('input');
    name.type = 'text'; name.maxLength = 40; name.value = a.name || ''; name.placeholder = t('alarmNamePh');
    name.setAttribute('aria-label', t('alarmNamePh'));
    name.addEventListener('change', () => { a.name = name.value.trim(); saveAlarm(a); });
    const days = document.createElement('div'); days.className = 'alarm-days';
    const tag = V.langTag(lang);
    for (let i = 0; i < 7; i++) {
      const d = (1 + i) % 7;   // segunda primeiro; domingo no fim
      const b = document.createElement('button');
      b.textContent = new Date(2023, 0, 1 + d).toLocaleDateString(tag, { weekday: 'narrow' });
      b.title = new Date(2023, 0, 1 + d).toLocaleDateString(tag, { weekday: 'long' });
      b.setAttribute('aria-pressed', String(!!(a.days & (1 << d))));
      b.addEventListener('click', () => { a.days ^= (1 << d); b.setAttribute('aria-pressed', String(!!(a.days & (1 << d)))); saveAlarm(a); });
      days.append(b);
    }
    const sw = document.createElement('label'); sw.className = 'switch';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!a.on; inp.setAttribute('aria-label', a.time);
    inp.addEventListener('change', () => { a.on = inp.checked; row.classList.toggle('off', !a.on); saveAlarm(a); });
    sw.append(inp, document.createElement('span'));
    const del = document.createElement('button');
    del.className = 'alarm-del'; del.title = t('alarmDelete'); del.setAttribute('aria-label', t('alarmDelete'));
    del.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 4h4M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7"/></svg>';   // desenho fixo daqui
    del.addEventListener('click', () => { alarmCfg.list = alarmCfg.list.filter((x) => x !== a); row.remove(); post({ type: 'alarmDelete', id: a.id }); });
    const top = document.createElement('div'); top.className = 'alarm-row-top';
    top.append(time, name, sw, del);
    row.append(top, days);
    return row;
  }
  function showAlarmOpts(force) {
    $('alarmOn').checked = !!alarmCfg.on;
    $('alarmOptions').hidden = !alarmCfg.on;
    $('feat-alarm').classList.toggle('on', !!alarmCfg.on);
    selectSegment($('alarmSoundSeg'), alarmCfg.sound || 'bell');
    selectSegment($('alarmSnoozeSeg'), String(alarmCfg.snooze || 10));
    $('alarmTest').disabled = !islandOn;
    const box = $('alarmRows');
    if (!force && box.contains(document.activeElement)) return;   // digitando: não apaga o campo
    box.replaceChildren(...alarmCfg.list.map(alarmRow));
  }
  const saveAlarmOpts = () => post({ type: 'setAlarmOpts', on: !!alarmCfg.on, sound: alarmCfg.sound, snooze: alarmCfg.snooze });
  $('agendaOn').addEventListener('change', (e) => {   // a página Agenda na ilha (o endereço iCal é opcional)
    agendaOn = e.target.checked;
    $('agendaOptions').hidden = !agendaOn;
    post({ type: 'setAgenda', on: agendaOn });
    renderCountsSoon();
  });
  $('alarmOn').addEventListener('change', (e) => { alarmCfg.on = e.target.checked; showAlarmOpts(); saveAlarmOpts(); renderCountsSoon(); });
  $('alarmSoundSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { alarmCfg.sound = b.dataset.value; showAlarmOpts(); saveAlarmOpts(); }));
  $('alarmSnoozeSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { alarmCfg.snooze = +b.dataset.value; showAlarmOpts(); saveAlarmOpts(); }));
  $('alarmTest').addEventListener('click', () => post({ type: 'alarmTest' }));
  $('alarmAddBtn').addEventListener('click', () => {
    const now = new Date(); now.setMinutes(now.getMinutes() + 60 - now.getMinutes() % 5);
    const a = { id: newId(), time: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes() % 60).padStart(2, '0'), name: '', days: 0, on: true };
    alarmCfg.list.push(a);
    saveAlarm(a);
    const row = alarmRow(a);
    $('alarmRows').append(row);
    row.querySelector('input[type=time]').focus();
  });
  function renderCountsSoon() { queueRender(); }   // contador do Bem-estar no menu

  /* Clima: o que aparece na ilha fechada e a unidade */
  const wxOpts = { show: 'both', unit: 'auto' };
  [['wxShowSeg', 'show'], ['wxUnitSeg', 'unit']].forEach(([id, key]) =>
    $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      selectSegment($(id), b.dataset.value);
      wxOpts[key] = b.dataset.value;
      post({ type: 'setWeatherOpts', ...wxOpts });
    })));

  $('islandStyleSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    selectSegment($('islandStyleSeg'), b.dataset.value);
    post({ type: 'setIslandStyle', style: b.dataset.value });
  }));

  /* ---------------- Pomodoro e lembrete para levantar (página Ilha) ---------------- */
  const FOCUS_STEPS = {
    focusMin: [15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90],
    shortMin: [3, 5, 10, 15],
    longMin: [10, 15, 20, 25, 30],
    every: [2, 3, 4, 5, 6],
    standMin: [30, 45, 60, 75, 90, 120],
    autoHideSec: [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 120, 180, 300],   // esconder a ilha depois de (segundos, 1–300)
    hoverMs: [0, 150, 300, 500, 750, 1000, 1500],   // passar o mouse: espera antes de abrir (0 = na hora)
    pomoSound: ['chime', 'drops', 'bell', 'none'],   // som do fim do Pomodoro (nomes no PomodoroSound do C#)
  };
  let focus = { pomodoro: true, focusMin: 25, shortMin: 5, longMin: 15, every: 4, pomoSound: 'chime', osd: true, otherScreen: true, tuck: true, todo: true, standUp: true, standMin: 60, monitor: 'primary', monitors: [], posH: 'center', posV: 'top' };

  /* Ilha 0.11.0 (sugestões dos usuários): quando mostrar, como abrir, avisos por tipo, som da rodinha e visual.
     Cada bloco tem a própria mensagem (setIslandShow, setIslandOpen, setOsdKinds, setScrollSound, setIslandLook). */
  const OSD_KINDS = ['caps', 'num', 'volume', 'brightness', 'media', 'charger', 'audioOut', 'privacy', 'devices'];
  const isl = { show: 'always', autoHideSec: 10, openMode: 'hover', hoverMs: 0, scrollSound: true,
    kinds: Object.fromEntries(OSD_KINDS.map((k) => [k, true])), look: { hideWave: false, hideBattery: false, hideClockPlaying: false, navIcons: true, coverBurn: true, coverArt: false } };
  const ISL_KEYS = new Set(['autoHideSec', 'hoverMs']);   // steppers que moram no "isl" (os outros, no "focus")
  const stepObj = (key) => (ISL_KEYS.has(key) ? isl : focus);

  const fmtSec = (v) => v.toLocaleString(V.langTag(lang), { maximumFractionDigits: 2 }) + ' s';
  const fmtFocus = (v, unit) => unit === 'sound' ? t('snd_' + v) : unit === 'cycles' ? `${v} ${t('pomoEveryUnit')}`
    : unit === 'time' ? V.fmtMin(v) : unit === 'sec' ? (v < 60 ? `${v} s` : V.fmtMin(v / 60))
    : unit === 'ms' ? (v ? fmtSec(v / 1000) : t('hoverNow')) : `${v} min`;

  function showIsland() {
    selectChoice($('showSeg'), isl.show);
    $('autoHideOptions').hidden = isl.show === 'always';
    $('autoHideAfterLabel').textContent = t(isl.show === 'events' ? 'showEventsAfter' : 'autoHideAfter');
    selectSegment($('openSeg'), isl.openMode);
    $('hoverOptions').hidden = isl.openMode !== 'hover';
    $('openClickNote').hidden = isl.openMode !== 'click';
    // A chave geral vale só para os indicadores de teclas; as atividades seguem a própria chave (como antes da 0.11.0)
    const KEY_KINDS = new Set(['caps', 'num', 'volume', 'brightness', 'media']);
    $('osdOffNote').hidden = focus.osd !== false;
    $('osdKinds').querySelectorAll('input').forEach((c) => {
      c.checked = isl.kinds[c.dataset.kind] !== false;
      c.disabled = focus.osd === false && KEY_KINDS.has(c.dataset.kind);
      c.closest('.kind').classList.toggle('off', c.disabled);
    });
    $('scrollSoundOn').checked = isl.scrollSound !== false;
    $('hideWaveOn').checked = !!isl.look.hideWave;
    $('hideBatteryOn').checked = !!isl.look.hideBattery;
    $('hideClockOn').checked = !!isl.look.hideClockPlaying;
    $('navIconsOn').checked = isl.look.navIcons !== false;
    $('coverBurnOn').checked = isl.look.coverBurn !== false;
    $('coverArtOn').checked = !!isl.look.coverArt;
    showIslandHotkey();
  }
  // Escolha em lista (Quando mostrar a ilha): marca a opção, sem pílula deslizando
  function selectChoice(box, value) {
    box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === value)));
  }
  $('showSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    isl.show = b.dataset.value;
    showIsland();
    post({ type: 'setIslandShow', mode: isl.show, sec: isl.autoHideSec });
  }));
  $('openSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    isl.openMode = b.dataset.value;
    showIsland();
    post({ type: 'setIslandOpen', mode: isl.openMode, hoverMs: isl.hoverMs });
  }));
  $('osdKinds').addEventListener('change', (e) => {
    const c = e.target.closest('input[data-kind]');
    if (!c) return;
    isl.kinds[c.dataset.kind] = c.checked;
    post({ type: 'setOsdKinds', kinds: { ...isl.kinds } });
  });
  $('scrollSoundOn').addEventListener('change', (e) => { isl.scrollSound = e.target.checked; post({ type: 'setScrollSound', on: isl.scrollSound }); });
  [['hideWaveOn', 'hideWave'], ['hideBatteryOn', 'hideBattery'], ['hideClockOn', 'hideClockPlaying'], ['navIconsOn', 'navIcons'], ['coverBurnOn', 'coverBurn'], ['coverArtOn', 'coverArt']].forEach(([id, key]) =>
    $(id).addEventListener('change', (e) => { isl.look[key] = e.target.checked; post({ type: 'setIslandLook', ...isl.look }); }));

  /* ---------------- Ícone da bandeja (Geral) ----------------
     Prévias desenhadas aqui, parecidas com o que o IconFactory do C# desenha: o logo, o mascote em pixel e o alto-falante */
  const LOGO_SVG = (cls) => '<svg class="' + cls + '" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15.5" fill="#090909" stroke="#fff" stroke-opacity=".27"/><g stroke="#fff" stroke-width="2.5" stroke-linecap="round"><line x1="9" y1="7" x2="9" y2="25"/><line x1="16" y1="7" x2="16" y2="25"/><line x1="23" y1="7" x2="23" y2="25"/></g><g fill="#fff"><circle cx="9" cy="20" r="3.5"/><circle cx="16" cy="11" r="3.5"/><circle cx="23" cy="17" r="3.5"/></g></svg>';
  const SPEAKER_SVG = (cls) => '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.5" fill="#090909" stroke="#fff" stroke-opacity=".27"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15.2 9.6a3.3 3.3 0 0 1 0 4.8M17.3 7.5a6.3 6.3 0 0 1 0 9"/></g></svg>';
  // Mascote: as mesmas linhas do IconFactory.Mascot (16×10, contorno escuro para não sumir na barra clara)
  const TRAY_FACE = ['..WWWWWWWWWWWW..', '.WWWWWWWWWWWWWW.', 'WWWaaWWWWWWaaWWW', 'WWWbbWWWWWWbbWWW', 'WWWccWWWWWWccWWW',
    'WWWddWWWWWWddWWW', 'WWWWWWWWWWWWWWWW', 'WWWWWWWWWWWWWWWW', 'SWWWWWWWWWWWWWWS', '.SSSSSSSSSSSSSS.'];
  const TRAY_PAL = { W: '#f9f9f9', S: '#c9ced6', a: '#002e5f', b: '#0d4077', c: '#3d6a99', d: '#a9c0d9' };
  const MASCOT_SVG = (cls) => {
    let edge = '', px = '';
    TRAY_FACE.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '.') return;
      edge += `<rect x="${x - 0.12}" y="${y - 0.12}" width="1.24" height="1.24"/>`;
      px += `<rect x="${x}" y="${y}" width="1" height="1" fill="${TRAY_PAL[ch]}"/>`;
    }));
    return '<svg class="' + cls + '" viewBox="-0.5 -3.5 17 17" shape-rendering="crispEdges" aria-hidden="true"><g fill="rgba(9,9,9,.8)">' + edge + '</g>' + px + '</svg>';
  };
  const TRAY_PREV = { default: LOGO_SVG, mascot: MASCOT_SVG, speaker: SPEAKER_SVG };
  document.querySelectorAll('.tray-prev').forEach((el) => { const f = TRAY_PREV[el.dataset.prev]; el.innerHTML = f('s16') + f('s32'); });
  let trayIcon = 'default';
  $('traySeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    trayIcon = b.dataset.value;
    selectChoice($('traySeg'), trayIcon);
    post({ type: 'setTrayIcon', icon: trayIcon });
  }));

  /* ---------------- Mixer: linhas ocultas e ordem ----------------
     Ocultar e arrastar acontecem no próprio mixer (app.js → setMixerLayout). Aqui só mostra de novo e restaura. */
  const SYSTEM_ROWS = { __master: 'master', __mic: 'mic', __system: 'systemSounds' };
  let mixerHidden = [];
  function showMixerHidden() {
    $('hiddenRows').replaceChildren(...mixerHidden.map((h) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = SYSTEM_ROWS[h.id] ? t(SYSTEM_ROWS[h.id]) : h.name || h.id;   // nome de app: só texto
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = t('mixerShow');
      b.addEventListener('click', () => {
        mixerHidden = mixerHidden.filter((x) => x.id !== h.id);
        showMixerHidden();
        post({ type: 'setMixerHidden', show: h.id });   // o C# tira só esta da lista salva
      });
      li.append(name, b);
      return li;
    }));
    $('hiddenEmpty').hidden = mixerHidden.length > 0;
    drawMixer();   // as barras do Mixer mostram só as linhas visíveis
  }
  $('mixerReset').addEventListener('click', () => {
    mixerHidden = [];
    showMixerHidden();
    post({ type: 'resetMixerLayout' });   // o C# zera a ordem e as ocultas e manda o "settings" de novo
  });

  function showFocus() {
    $('pomoOn').checked = focus.pomodoro;
    $('standOn').checked = focus.standUp;
    $('osdOn').checked = focus.osd !== false;
    $('otherScreenOn').checked = focus.otherScreen !== false;
    $('tuckOn').checked = focus.tuck !== false;
    $('tuckLineOn').checked = !!focus.tuckLine;
    $('tuckLineRow').hidden = focus.tuck === false;   // só faz sentido com a ilha saindo da frente
    $('todoOn').checked = focus.todo !== false;
    $('devicesOn').checked = focus.devices !== false;
    $('devDiagRow').hidden = focus.devices === false;
    showMonitors();
    selectSegment($('posHSeg'), focus.posH || 'center');
    selectSegment($('posVSeg'), focus.posV || 'top');
    $('posNote').hidden = focus.posV !== 'bottom';
    // Embaixo é sempre flutuante: o "Grudada no topo" fica apagado
    $('islandStyleSeg').classList.toggle('disabled', focus.posV === 'bottom');
    $('pomoOptions').hidden = !focus.pomodoro;
    $('standOptions').hidden = !focus.standUp;
    $('standTest').disabled = !islandOn;
    document.querySelectorAll('.needs-island').forEach((n) => { n.hidden = islandOn; });   // com a ilha desligada, avisa que depende dela
    document.querySelectorAll('.fstep').forEach((st) => {
      const key = st.dataset.key, list = FOCUS_STEPS[key], o = stepObj(key), i = typeof o[key] === 'string' ? Math.max(0, list.indexOf(o[key])) : nearest(list, o[key]);
      st.querySelector('output').textContent = fmtFocus(o[key], st.dataset.unit);
      st.querySelector('[data-step="-1"]').disabled = i <= 0;
      st.querySelector('[data-step="1"]').disabled = i >= list.length - 1;
    });
  }

  // "autoHide" antigo não vai mais: quem decide é o setIslandShow (modo always/idle/events)
  const saveFocus = () => { const f = { ...focus }; delete f.autoHide; delete f.autoHideSec; post({ type: 'setFocus', ...f }); };

  $('pomoOn').addEventListener('change', (e) => { focus.pomodoro = e.target.checked; showFocus(); saveFocus(); });
  $('standOn').addEventListener('change', (e) => { focus.standUp = e.target.checked; showFocus(); saveFocus(); });
  $('osdOn').addEventListener('change', (e) => { focus.osd = e.target.checked; showIsland(); saveFocus(); });
  $('otherScreenOn').addEventListener('change', (e) => { focus.otherScreen = e.target.checked; saveFocus(); });
  $('tuckOn').addEventListener('change', (e) => { focus.tuck = e.target.checked; showFocus(); saveFocus(); });
  $('tuckLineOn').addEventListener('change', (e) => { focus.tuckLine = e.target.checked; saveFocus(); });
  $('todoOn').addEventListener('change', (e) => { focus.todo = e.target.checked; saveFocus(); });
  $('devicesOn').addEventListener('change', (e) => { focus.devices = e.target.checked; saveFocus(); showFocus(); });
  // Diagnóstico dos aparelhos (receptores USB conectados): o C# monta o texto e copia
  $('devDiag').addEventListener('click', () => {
    $('devDiag').disabled = true;
    $('devDiagStatus').textContent = t('devDiagBusy');
    post({ type: 'devDiag' });
  });
  // Monitores: um botão para cada, da esquerda para a direita ("Principal", "Monitor 2", ...); o nome completo na dica
  let monitorSig = '';
  function showMonitors() {
    const list = focus.monitors || [];
    $('monitorRow').hidden = list.length < 2;
    if (list.length < 2) return;
    const sig = list.map((m) => m.id).join('|');
    if (sig !== monitorSig) {
      monitorSig = sig;
      const seg = $('monitorSeg');
      seg.style.setProperty('--n', list.length);
      seg.replaceChildren(...list.map((m, i) => {
        const b = document.createElement('button');
        b.setAttribute('role', 'radio');
        b.dataset.value = m.id;
        b.textContent = m.primary ? t('monitorPrimary') : t('monitorN').replace('{0}', i + 1);
        b.title = `${b.textContent} · ${m.w}×${m.h}`;
        b.addEventListener('click', () => { focus.monitor = m.id; selectSegment(seg, m.id); saveFocus(); });
        return b;
      }));
    }
    // "other" (versão anterior) = o primeiro que não é o principal; monitor desconectado = principal
    let cur = focus.monitor === 'other' ? (list.find((m) => !m.primary) || {}).id : focus.monitor;
    if (!list.some((m) => m.id === cur)) cur = 'primary';
    selectSegment($('monitorSeg'), cur);
  }
  [['posHSeg', 'posH'], ['posVSeg', 'posV']].forEach(([id, key]) =>
    $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      focus[key] = b.dataset.value;
      showFocus();
      saveFocus();
    })));
  document.querySelectorAll('.fstep').forEach((st) => st.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const key = st.dataset.key, list = FOCUS_STEPS[key];
    const o = stepObj(key), at = typeof o[key] === 'string' ? Math.max(0, list.indexOf(o[key])) : nearest(list, o[key]);
    o[key] = list[Math.min(list.length - 1, Math.max(0, at + Number(b.dataset.step)))];
    if (key === 'pomoSound') post({ type: 'testPomoSound', sound: o[key] });   // toca o som escolhido
    showFocus();
    if (key === 'autoHideSec') post({ type: 'setIslandShow', mode: isl.show, sec: isl.autoHideSec });
    else if (key === 'hoverMs') post({ type: 'setIslandOpen', mode: isl.openMode, hoverMs: isl.hoverMs });
    else saveFocus();
  }));
  $('standTest').addEventListener('click', () => post({ type: 'testStand' }));

  /* ---------------- Sobre ---------------- */
  function showAbout() {
    $('aboutVersion').textContent = version ? t('aboutVersion').replace('{0}', version) : '';
    $('aboutNews').replaceChildren(...V.newsItems(lang, fromStore));
  }

  // Sobre: procurar atualização (GitHub: confere, baixa e oferece "Reiniciar e atualizar"; Store: pede para a Store instalar)
  let updState = '';
  function showUpdate(m) {
    updState = m.state;
    const btn = $('updBtn'), st = $('updStatus');
    btn.disabled = m.state === 'checking' || m.state === 'applying';
    btn.textContent = m.state === 'ready' ? t(m.store ? 'updApplyStore' : 'updApply') : t('updCheck');
    btn.classList.toggle('primary', m.state === 'ready');
    const key = { checking: 'updChecking', latest: 'updLatest', error: 'updError', dev: 'updDev', applying: 'updApplying',
      ready: m.store ? 'updReadyStore' : 'updReady' }[m.state];
    const txt = key ? t(key).replace('{0}', m.version || '') : '';
    if (m.state === 'checking' || m.state === 'applying') busyText(st, txt); else st.textContent = txt;
    st.classList.toggle('ok', m.state === 'latest' || m.state === 'ready');
  }
  $('updBtn').addEventListener('click', () => {
    if (updState === 'ready') { showUpdate({ state: 'applying' }); post({ type: 'applyUpdate' }); return; }
    showUpdate({ state: 'checking' });
    post({ type: 'checkUpdate' });
  });
  $('siteBtn').addEventListener('click', () => post({ type: 'openSite' }));
  $('feedbackBtn').addEventListener('click', () => post({ type: 'openSite', section: 'feedback' }));
  $('githubBtn').addEventListener('click', () => post({ type: 'openSite', section: 'github' }));
  /* Apoiar o Volum: Pix (Brasil) copia o código pelo C#; Ko-fi abre no navegador */
  $('kofiBtn').addEventListener('click', () => post({ type: 'openSite', section: 'kofi' }));
  $('pixBtn').addEventListener('click', () => {
    post({ type: 'copyPix' });
    $('pixBtn').textContent = t('supportCopied');
    $('pixHint').hidden = false;
    setTimeout(() => { $('pixBtn').textContent = t('supportPix'); }, 3000);
  });
  $('aboutNews').addEventListener('click', (e) => {   // botão dentro de uma novidade (ex.: Microsoft Store)
    const b = e.target.closest('[data-site]');
    if (!b) return;
    // 'support': já estamos nas configurações, é só ir para a página Apoiar (o SettingsForm não trata openSupport)
    if (b.dataset.site === 'support') showPage('support');
    else post({ type: 'openSite', section: b.dataset.site });
  });

  /* ---------------- Mensagens do C# ---------------- */
  let rateAsked = false;   // 0.12.0: o pop-up "Curtindo o Volum?" sai uma vez por janela aberta
  function applySettings(s) {
    if (s.ratePrompt && !rateAsked && V.showRatePrompt && !(V.tourPending && V.tourPending(s.version, s.tourSeen))) { rateAsked = true; setTimeout(() => V.showRatePrompt(document.body, t, post), 900); }
    if (typeof s.systemDark === 'boolean') systemDark = s.systemDark;
    version = s.version || '';
    fromStore = !!s.store;
    skin = s.skin || 'default';
    showSkins();
    // No Brasil, o Pix é o botão principal; de fora, só o Ko-fi
    brazil = !!s.brazil;
    $('pixBtn').hidden = !s.brazil;
    $('pixQr').hidden = !s.brazil;
    $('kofiBtn').classList.toggle('primary', !s.brazil);
    if (s.hotkey) hotkey = s.hotkey;
    if (s.water) water = s.water;
    recording = false;
    $('autostart').checked = !!s.autostart;
    $('lite').checked = !!s.lite;
    root.classList.toggle('lite', !!s.lite);
    $('islandOn').checked = islandOn = !!s.island;
    selectSegment($('islandStyleSeg'), s.islandStyle === 'float' ? 'float' : 'notch');
    appNotesSupported = !!s.appNotesSupported;
    $('appNotesOn').checked = !!s.appNotes;
    $('calUrl').value = calSaved = s.calendarUrl || '';
    agendaOn = s.agendaOn !== false;
    $('agendaOn').checked = agendaOn;
    $('agendaOptions').hidden = !agendaOn;
    $('wxCity').value = wxSaved = s.weatherCity || '';
    wxOpts.show = s.weatherShow || 'both';
    wxOpts.unit = s.weatherUnit || 'auto';
    selectSegment($('wxShowSeg'), wxOpts.show);
    selectSegment($('wxUnitSeg'), wxOpts.unit);
    if (s.ai) { ai = { ...ai, ...s.ai }; showAiOpts(); }
    if (s.sys) { sysCfg = { ...sysCfg, ...s.sys }; showSysOpts(); }
    if (s.alarms) { alarmCfg = { ...alarmCfg, ...s.alarms }; showAlarmOpts(); }
    showAppNotes('');
    if (s.focus) focus = s.focus;
    // 0.11.0: campos da ilha no "settings" (sem eles, versão antiga do C#: vem do focus.autoHide)
    isl.show = ['always', 'idle', 'events'].includes(s.islandShow) ? s.islandShow : focus.autoHide ? 'idle' : 'always';
    isl.autoHideSec = Math.min(300, Math.max(1, Number(s.autoHideSec ?? focus.autoHideSec) || 10));
    isl.openMode = s.openMode === 'click' ? 'click' : 'hover';
    isl.hoverMs = Math.min(1500, Math.max(0, Number(s.hoverMs) || 0));
    isl.scrollSound = s.scrollSound !== false;
    OSD_KINDS.forEach((k) => { isl.kinds[k] = !s.osdKinds || s.osdKinds[k] !== false; });
    isl.look = { hideWave: !!(s.look && s.look.hideWave), hideBattery: !!(s.look && s.look.hideBattery), hideClockPlaying: !!(s.look && s.look.hideClockPlaying),
      navIcons: !(s.look && s.look.navIcons === false), coverBurn: !(s.look && s.look.coverBurn === false), coverArt: !!(s.look && s.look.coverArt) };   // 0.11.0/0.12.0: padrão ligado
    if (s.islandHotkey) islandHotkey = s.islandHotkey;
    islandRecording = false;
    trayIcon = ['mascot', 'speaker'].includes(s.trayIcon) ? s.trayIcon : 'default';
    selectChoice($('traySeg'), trayIcon);
    mixerHidden = Array.isArray(s.mixerHidden) ? s.mixerHidden.filter((h) => h && h.id) : [];
    mixerOrder = Array.isArray(s.mixerOrder) ? s.mixerOrder.filter((x) => typeof x === 'string') : [];
    setTheme(s.theme || 'system');
    setLanguage(s.language || 'en', s.languagePref || s.language);                // também redesenha atalho, água e "Sobre"
  }

  window.chrome.webview.addEventListener('message', (e) => {
    const m = e.data;
    switch (m.type) {
      case 'settings':    applySettings(m); tourOffer(m); if (!painted) { painted = true; requestAnimationFrame(() => requestAnimationFrame(() => { const n = performance.getEntriesByType('navigation')[0] || {}; post({ type: 'painted', t: Math.round(performance.now()), nav: { fetch: n.fetchStart | 0, resp: n.responseEnd | 0, inter: n.domInteractive | 0, dcl: n.domContentLoadedEventEnd | 0 } }); })); } break;
      case 'update':      showUpdate(m); break;
      case 'language':    setLanguage(m.language, m.languagePref); break;   // resposta do setLanguage (resolve o "Automático")
      case 'devDiag':     // diagnóstico copiado (ou não)
        $('devDiag').disabled = false;
        $('devDiagStatus').textContent = t(m.ok ? 'devDiagDone' : 'devDiagFail');
        clearTimeout($('devDiagStatus')._t);
        $('devDiagStatus')._t = setTimeout(() => { $('devDiagStatus').textContent = ''; }, 6000);
        break;
      case 'page':        showPage(m.page); break;   // ex.: o coração do mixer abre "Apoiar"; aceita "island:alerts" e os nomes antigos
      case 'mixerState':  mixer = m; if (Array.isArray(m.rows)) m.rows = sortByOrder(m.rows); if (!slideRow && !dragRow) drawMixer(); break;   // resposta do getMixerState (página Mixer)
      case 'focusToday':  focusToday = { cycles: m.cycles || 0, phase: m.phase || 'idle', leftMin: m.leftMin || 0 }; break;
      case 'devicesSummary': devSummary = { count: m.count || 0, withBattery: m.withBattery || 0 }; break;
      case 'systemTheme': systemDark = m.dark; applyScheme(); break;   // trocou o tema do Windows
      case 'hotkey':      hotkey = m; showHotkey(m.ok ? '' : t('hotkeyBusy')); break;   // resposta do setHotkey
      case 'islandHotkey': islandHotkey = m; showIslandHotkey(m.ok ? '' : t('hotkeyBusy')); break;   // resposta do setIslandHotkey
      case 'water':       water = m.water; showWater(); break;          // contador mudou (mixer ou aviso)
      case 'appNotes':    // resposta do setAppNotes (o Windows pode ter negado a permissão)
        $('appNotesOn').checked = !!m.on;
        showAppNotes(m.denied ? t('appNotesDenied') : '');
        break;
      case 'weatherCity': // resposta do setWeather: a cidade achada, ou erro
        $('wxSave').disabled = false;
        $('wxStatus').textContent = m.empty ? '' : m.place == null ? t(m.error === 'notFound' ? 'wxNotFound' : 'wxError')
          : t('wxOk').replace('{0}', m.place);
        $('wxStatus').classList.toggle('bad', !m.empty && m.place == null);
        wxSaved = m.empty ? '' : m.place != null ? $('wxCity').value.trim() : wxSaved;
        setMorph($('wxSave'), !m.empty && m.place != null ? 'done' : 'idle');
        break;
      case 'calendar':    // resposta do setCalendar: quantos compromissos hoje e amanhã, ou erro
        $('calSave').disabled = false;
        $('calStatus').textContent = m.empty ? '' : m.count < 0 ? t(m.error === 'notIcs' ? 'calNotIcs' : m.error === 'https' ? 'calHttps' : 'calError')
          : t('calOk').replace('{0}', m.count);
        $('calStatus').classList.toggle('bad', !m.empty && m.count < 0);
        calSaved = m.empty ? '' : m.count >= 0 ? $('calUrl').value.trim() : calSaved;
        setMorph($('calSave'), !m.empty && m.count >= 0 ? 'done' : 'idle');
        break;
    }
    queueRender();
  });

  /* =========================================================
     Desenho "C" (dez/2026): menu com subitens, caminho, recolher o menu, busca, cartões de destaque,
     prévia da ilha e o Mixer com barras. Por cima dos controles de sempre (mesmos ids e mensagens).
     Mensagens novas (contrato-config-c): getMixerState/mixerState, setAppVolume, setAppMute, setMixerLayout,
     waterAdd, focusToday, devicesSummary, openMixer, openIsland. Páginas com subpágina "pagina:sub"; nomes antigos mapeados.
     ========================================================= */
  const app = $('app');
  const PAGES = ['general', 'island', 'mixer', 'wellbeing', 'connections', 'appearance', 'support', 'about'];
  const OLD_PAGES = { shortcut: 'general', themes: 'appearance', focus: 'wellbeing:pomodoro', water: 'wellbeing:water',
    agenda: 'connections:agenda', weather: 'connections:weather' };
  const SUBS = { island: ['place', 'behavior', 'alerts', 'look', 'pages'], wellbeing: ['pomodoro', 'water', 'standup'], connections: ['agenda', 'weather', 'devices'] };
  const SUB_LABEL = { place: 'tabPlace', behavior: 'tabBehavior', alerts: 'tabAlerts', look: 'tabLook', pages: 'tabPages',
    pomodoro: 'pomoTitle', water: 'pageWater', standup: 'standShort', alarm: 'tabAlarm', agenda: 'calTitle', weather: 'wxTitle', devices: 'tabDevices' };
  const still = () => root.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let page = 'general', islandTab = 'place', block = '';

  // Página (e subpágina) na tela. Aceita os nomes antigos: shortcut, themes, focus, water, agenda, weather
  function showPage(spec) {
    spec = OLD_PAGES[spec] || spec || 'general';
    let [p, sub] = String(spec).split(':');
    if (!PAGES.includes(p)) p = 'general';
    const changed = p !== page;
    page = p;
    navItems.forEach((b) => { if (b.dataset.page === p) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    document.querySelectorAll('.page').forEach((s) => { s.hidden = s.id !== 'page-' + p; });
    if (changed) { $('main').scrollTop = 0; block = ''; expandFor(p); }
    if (p === 'island') { islandTab = SUBS.island.includes(sub) ? sub : changed ? 'place' : islandTab; showIslandTab(); }
    else if (sub && SUBS[p] && SUBS[p].includes(sub)) {
      block = sub;
      const el = document.querySelector('#page-' + p + ' [data-block="' + sub + '"]');
      if (el) flash(el.querySelector('.feat-head') || el);
    }
    if (p === 'mixer') startMixerPoll(); else stopMixerPoll();
    if (p === 'connections' && changed) post({ type: 'getDevicesSummary' });   // o C# responde com devicesSummary
    renderC();
  }
  function showIslandTab() {
    document.querySelectorAll('#page-island .tab-panel').forEach((x) => { x.hidden = x.dataset.panel !== islandTab; });
    renderPath();
  }
  // Destaque rápido de uma opção (busca, subitem, link de outra página)
  function flash(el) {
    if (!el) return;
    const det = el.closest('details'); if (det) det.open = true;
    let target = el;
    while (target.closest('[hidden]') && target.parentElement) target = target.closest('[hidden]').parentElement.closest('.box, .setting-row') || target.parentElement;
    requestAnimationFrame(() => {
      target.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
      target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
      const f = target.querySelector('input:not([type="hidden"]), button, [tabindex="0"]');
      if (f) setTimeout(() => f.focus({ preventScroll: true }), 250);
    });
  }

  // Itens com subitens (acordeão: abre os da página atual)
  function expandFor(p) { document.querySelectorAll('.nav-item.has-sub').forEach((i) => i.setAttribute('aria-expanded', String(i.dataset.page === p))); }
  navItems.forEach((b) => b.addEventListener('click', () => {
    if (b.classList.contains('has-sub') && b.dataset.page === page) {
      b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
      return;
    }
    showPage(b.dataset.page);
  }));
  $('nav').addEventListener('keydown', (e) => {   // ↑/↓ andam pelos itens e subitens visíveis
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...document.querySelectorAll('.rail .nav-search, .rail .nav-item, .rail .nav-item[aria-expanded="true"] + .nav-sub .nav-subitem')].filter((x) => x.offsetParent);
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
  });
  document.querySelectorAll('.nav-subitem').forEach((s) => s.addEventListener('click', () => showPage(s.dataset.sub)));
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (!g) return;
    showPage(g.dataset.go);
    if (g.dataset.flash) flash(document.querySelector('[data-opt="' + g.dataset.flash + '"]'));
  });

  /* ---------- Caminho na barra de cima: Configurações / Ilha / Avisos ---------- */
  function renderPath() {
    const sec = $('page-' + page), title = sec ? sec.querySelector('h1').textContent : '';
    const sub = page === 'island' ? islandTab : block;
    const path = $('path');
    path.replaceChildren();
    const add = (text, go, strong) => {
      if (path.childElementCount) { const s = document.createElement('span'); s.className = 'sep'; s.textContent = '/'; path.append(s); }
      const el = document.createElement(strong ? 'b' : 'button');
      el.textContent = text;
      if (!strong) el.addEventListener('click', () => { if (go === page) { block = ''; $('main').scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' }); renderPath(); } else showPage(go); });
      path.append(el);
    };
    add(t('settings'), 'general', false);
    add(title, page, !sub);
    if (sub) add(t(SUB_LABEL[sub]), '', true);
    document.querySelectorAll('.nav-subitem').forEach((s) => s.setAttribute('aria-current', String(s.dataset.sub === page + ':' + sub)));
  }

  /* ---------- Recolher o menu (trilho de ícones); abaixo de 700 px recolhe sozinho ---------- */
  const narrow = matchMedia('(max-width: 700px)');
  function setCollapsed(on) {
    app.classList.toggle('collapsed', on);
    $('collapseBtn').setAttribute('aria-pressed', String(on));
    $('collapseBtn').setAttribute('aria-label', t(on ? 'expandMenu' : 'collapseMenu'));
    $('collapseBtn').title = t(on ? 'expandMenu' : 'collapseMenu');
    try { localStorage.setItem('volumSettingsCollapsed', on ? '1' : ''); } catch (e) { /* sem armazenamento: só não lembra */ }
  }
  $('collapseBtn').addEventListener('click', () => setCollapsed(!app.classList.contains('collapsed')));
  document.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key === '\\') { e.preventDefault(); setCollapsed(!app.classList.contains('collapsed')); } });
  let wasCollapsed = false;
  try { wasCollapsed = localStorage.getItem('volumSettingsCollapsed') === '1'; } catch (e) { /* */ }
  app.classList.toggle('collapsed', wasCollapsed);

  // Dica ao passar o mouse (ou focar pelo teclado) com o menu recolhido
  const tip = $('tip');
  document.querySelectorAll('.ws-btn, .nav-search, .nav-item').forEach((el) => {
    const show = () => {
      if (!app.classList.contains('collapsed') && !narrow.matches) return;
      const label = el.matches('.ws-btn') ? 'Volum ' + version : (el.querySelector('span') || el).textContent.trim();
      const r = el.getBoundingClientRect();
      tip.textContent = label;
      tip.style.left = (r.right + 10) + 'px';
      tip.style.top = (r.top + r.height / 2 - 13) + 'px';
      tip.classList.add('show');
    };
    const hide = () => tip.classList.remove('show');
    el.addEventListener('pointerenter', show);
    el.addEventListener('pointerleave', hide);
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) show(); });
    el.addEventListener('blur', hide);
    el.addEventListener('click', hide);
  });

  /* ---------- Menu do cabeçalho "Volum ⌄": abrir o mixer, abrir a ilha, procurar atualização ---------- */
  const wsBtn = $('wsBtn'), wsMenu = $('wsMenu');
  const wsOpen = (on) => { wsMenu.hidden = !on; wsBtn.setAttribute('aria-expanded', String(on)); if (on) wsMenu.querySelector('button').focus(); };
  wsBtn.addEventListener('click', () => wsOpen(wsMenu.hidden));
  wsMenu.addEventListener('keydown', (e) => {
    const all = [...wsMenu.querySelectorAll('button')], i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { wsOpen(false); wsBtn.focus(); }
  });
  document.addEventListener('pointerdown', (e) => { if (!wsMenu.hidden && !e.target.closest('.ws')) wsOpen(false); });
  wsMenu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    wsOpen(false); wsBtn.focus();
    if (b.dataset.act === 'checkUpdate') { showUpdate({ state: 'checking' }); post({ type: 'checkUpdate' }); }
    else post({ type: b.dataset.act });
  });

  /* ---------- Busca (Ctrl K, / ou F3): acha qualquer opção e leva até ela ---------- */
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const pop = $('searchPop'), scrim = $('scrim'), sInput = $('searchInput'), sList = $('searchList');
  let results = [], sel = 0, lastFocus = null;
  function searchIndex() {
    return [...document.querySelectorAll('[data-opt]')].map((el) => {
      const sec = el.closest('.page'); if (!sec) return null;
      const p = sec.id.replace('page-', ''), panel = el.closest('[data-panel]'), feat = el.closest('[data-block]');
      const labelEl = el.querySelector('.setting-text > span, .setting-text, .spot-label, b, span') || el;
      const label = (labelEl.textContent || '').replace(/\s+/g, ' ').trim();
      const hint = (el.querySelector('small') || {}).textContent || '';
      const sub = panel ? panel.dataset.panel : feat ? feat.dataset.block : '';
      const crumb = [sec.querySelector('h1').textContent, sub ? t(SUB_LABEL[sub]) : ''].filter(Boolean).join(' › ');
      return label ? { el, label, hint, kw: el.dataset.kw || '', go: sub ? p + ':' + sub : p, crumb } : null;
    }).filter(Boolean);
  }
  function doSearch(q) {
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return searchIndex().map((it) => {
      const L = norm(it.label), K = norm(it.kw + ' ' + it.crumb), H = norm(it.hint);
      let s = 0;
      for (const w of words) {
        if (L.startsWith(w)) s += 10; else if (L.includes(' ' + w)) s += 8; else if (L.includes(w)) s += 6;
        else if (K.includes(w)) s += 4; else if (H.includes(w)) s += 2; else return null;
      }
      return { ...it, s };
    }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 8);
  }
  function drawResults() {
    results = doSearch(sInput.value);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    sList.replaceChildren(...results.map((r, i) => {
      const li = document.createElement('li');
      li.id = 'sr' + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === sel));
      li.innerHTML = '<div><b></b><small></small></div>';
      li.querySelector('b').textContent = r.label;
      li.querySelector('small').textContent = r.crumb;
      li.addEventListener('click', () => pick(i));
      li.addEventListener('pointermove', () => { if (sel !== i) { sel = i; markSel(); } });
      return li;
    }));
    $('searchEmpty').hidden = !sInput.value.trim() || results.length > 0;
    sInput.setAttribute('aria-activedescendant', results.length ? 'sr' + sel : '');
  }
  const markSel = () => { sList.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', String(i === sel))); sInput.setAttribute('aria-activedescendant', 'sr' + sel); $('sr' + sel)?.scrollIntoView({ block: 'nearest' }); };
  function openSearch() { lastFocus = document.activeElement; pop.hidden = false; scrim.hidden = false; sInput.value = ''; sel = 0; drawResults(); sInput.focus(); }
  function closeSearch(back) { if (pop.hidden) return; pop.hidden = true; scrim.hidden = true; if (back && lastFocus) lastFocus.focus(); }
  function pick(i) { const r = results[i]; if (!r) return; closeSearch(false); showPage(r.go); flash(r.el); }
  $('searchBtn').addEventListener('click', openSearch);
  scrim.addEventListener('click', () => closeSearch(true));
  sInput.addEventListener('input', () => { sel = 0; drawResults(); });
  sInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); markSel(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); markSel(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSearch(true); }
  });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); sInput.focus(); } });
  document.addEventListener('keydown', (e) => {
    if (recording || islandRecording) return;
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if ((e.ctrlKey && e.key.toLowerCase() === 'k') || e.key === 'F3' || (e.key === '/' && !typing)) { e.preventDefault(); openSearch(); }
  });

  /* ---------- Toast ---------- */
  let toastT = 0;
  function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }

  /* ---------- Dados para os cartões de destaque ---------- */
  let agendaOn = true;   // 0.13: página Agenda na ilha, com ou sem endereço iCal
  let calSaved = '', wxSaved = '', focusToday = { cycles: 0, phase: 'idle', leftMin: 0 }, devSummary = null, brazil = false;
  let mixer = null;   // { master, muted, rows: [{ id, name, v, muted }] } (mixerState)
  ['genMascot', 'waterMascot', 'supportMascot', 'aboutMascot', 'hiddenMascot', 'searchMascot', 'topMascot'].forEach((id) => { if ($(id)) $(id).innerHTML = V.MASCOT_PX; });

  // Os cartões se refazem depois de qualquer mudança (um quadro só, mesmo com várias mensagens seguidas)
  let renderQueued = false;
  function queueRender() { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; renderC(); }); }

  const FEATS = () => [
    [islandOn, 'pageIsland', 'island', '<rect x="3" y="8.5" width="18" height="7" rx="3.5"/>'],
    [focus.pomodoro, 'pomoTitle', 'wellbeing:pomodoro', '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.8v3.9l2.5 1.6M9.5 2.8h5"/>'],
    [water.enabled, 'pageWater', 'wellbeing:water', '<path d="M12 3.2c3.6 4.3 6.2 7.6 6.2 10.9a6.2 6.2 0 0 1-12.4 0C5.8 10.8 8.4 7.5 12 3.2z"/>'],
    [focus.standUp, 'standShort', 'wellbeing:standup', '<circle cx="13" cy="4.5" r="1.8"/><path d="M9 21l3-6 2.5 2.5V21M12 15l-1.5-5 3.5-2 2.5 3 2.5 1"/>'],
    [agendaOn, 'calTitle', 'connections:agenda', '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'],
    [!!wxSaved, 'wxTitle', 'connections:weather', '<path d="M7.2 19h10.2a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.2 12.2 3.4 3.4 0 0 0 7.2 19z"/>'],
    [focus.devices !== false, 'tabDevices', 'connections:devices', '<path d="M4.5 15v-3a7.5 7.5 0 0 1 15 0v3"/><rect x="4" y="14" width="4" height="6.5" rx="1.6"/><rect x="16" y="14" width="4" height="6.5" rx="1.6"/>'],
    [focus.todo !== false, 'tabTodo', 'island:pages', '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>'],
  ];
  const ico = (d) => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const fmtPct = (v) => Math.round(v) + '%';

  function renderC() {
    // Cabeçalho do menu e versão
    $('wsVer').textContent = version ? version + ' · ' + t(updState === 'ready' ? 'updNew' : 'upToDate') : '';
    $('spotVer').textContent = version ? version + ' ' + t('upToDate') : '';
    $('aboutBig').textContent = version || '—';
    $('sub-about').textContent = version ? t('aboutVersion').replace('{0}', version) : '';
    $('navIslandDot').classList.toggle('show', !islandOn);
    // Geral
    const feats = FEATS(), on = feats.filter((f) => f[0]);
    $('spotOn').textContent = on.length;
    $('spotOnSub').textContent = t('spotOfN').replace('{0}', feats.length);
    const off = feats.length - on.length;
    $('featGrid').replaceChildren(...on.map(([, label, go, d]) => featPill(label, go, d, false)),
      ...(off ? [featPill(off === 1 ? 'offOne' : 'offN', feats.find((f) => !f[0])[2], '<path d="M12 6v12M6 12h12"/>', true, off)] : []));
    const pct = water.goalMl ? Math.round(water.todayMl / water.goalMl * 100) : 0;
    $('statWater').textContent = V.fmtMl(water.todayMl || 0, lang);
    $('statWaterSub').textContent = t('waterPctShort').replace('{0}', pct);
    $('statFocus').textContent = focusToday.cycles || 0;
    $('statFocusTag').textContent = !focus.pomodoro ? t('connOff') : focusToday.phase === 'focus' ? t('phaseFocus').replace('{0}', focusToday.leftMin)
      : focusToday.phase === 'short' || focusToday.phase === 'long' ? t('phaseBreak').replace('{0}', focusToday.leftMin) : t('phaseIdle').replace('{0}', focus.focusMin);
    // Ilha
    $('pvSummary').textContent = islandOn ? t('pvSum').replace('{0}', t(focus.posV === 'bottom' || $('islandStyleSeg').querySelector('[aria-checked="true"]')?.dataset.value === 'float' ? 'islandFloat' : 'islandNotch'))
      .replace('{1}', t({ left: 'posLeft', center: 'posCenter', right: 'posRight' }[focus.posH || 'center'])) : t('islandOffTitle');
    drawPreview();
    // Mixer
    const rows = mixer ? mixer.rows.filter((r) => !mixerHidden.some((h) => h.id === r.id)) : [];
    $('spotMaster').textContent = mixer ? Math.round((mixer.master ?? 0) * 100) : '—';
    $('spotMixerSub').textContent = mixer ? t('mixerWithSound').replace('{0}', rows.filter((r) => !/^__/.test(r.id)).length) + (mixerHidden.length ? ' · ' + t('mixerHiddenN').replace('{0}', mixerHidden.length) : '') : t('mixerLoading');
    $('cntMixer').textContent = mixer ? rows.length : '';
    // Bem-estar: água de hoje
    $('spotWater').textContent = V.fmtMl(water.todayMl || 0, lang);
    $('spotWaterSub').textContent = t('waterPct').replace('{0}', pct).replace('{1}', V.fmtMl(water.goalMl, lang)) + ' · ' + t('waterCups').replace('{0}', Math.floor((water.todayMl || 0) / (water.cupMl || 250)));
    $('cupAdd').textContent = '+ ' + V.fmtMl(water.cupMl || 250, lang);
    $('cupMinus').disabled = !(water.todayMl > 0);
    $('waterNext').textContent = !water.enabled ? t('waterOff') : water.nextAt != null ? t('waterNext').replace('{0}', Math.max(0, Math.round(water.nextAt))) : t('waterOnShort');
    const slots = Math.min(10, Math.ceil((water.goalMl || 2000) / (water.cupMl || 250))), cups = Math.floor((water.todayMl || 0) / (water.cupMl || 250));
    const cupBox = $('cups');
    if (cupBox.children.length !== slots) cupBox.replaceChildren(...Array.from({ length: slots }, () => document.createElement('i')));
    [...cupBox.children].forEach((c, i) => c.classList.toggle('on', i < cups));
    const wb = [focus.pomodoro, water.enabled, focus.standUp, alarmCfg.on].filter(Boolean).length;
    $('sub-wellbeing').textContent = t('subWellbeing').replace('{0}', wb);
    $('cntWellbeing').textContent = wb;
    $('feat-pomodoro').classList.toggle('on', !!focus.pomodoro);
    $('feat-water').classList.toggle('on', !!water.enabled);
    $('feat-standup').classList.toggle('on', !!focus.standUp);
    $('feat-devices').classList.toggle('on', focus.devices !== false);
    // Conexões
    const CONN = [[agendaOn, 'calTitle', 'connections:agenda', !agendaOn ? t('connOff') : calSaved ? t('connConnected') : t('connOn'), FEATS()[4][3]],
      [!!wxSaved, 'wxTitle', 'connections:weather', wxSaved || t('connOff'), FEATS()[5][3]],
      [focus.devices !== false, 'tabDevices', 'connections:devices', focus.devices === false ? t('connOff') : devSummary ? t('devicesN').replace('{0}', devSummary.count) : t('connOn'), FEATS()[6][3]]];
    const cOn = CONN.filter((c) => c[0]).length;
    $('spotConn').textContent = cOn;
    $('spotConnOf').textContent = ' ' + t('ofN').replace('{0}', 3);
    $('connList').replaceChildren(...CONN.map(([ok, label, go, st, d]) => {
      const b = document.createElement('button');
      b.className = 'conn-row' + (ok ? '' : ' off');
      b.dataset.go = go;
      b.innerHTML = '<span class="fi">' + ico(d) + '</span><span></span><span class="st"></span>';
      b.children[1].textContent = t(label);
      b.children[2].textContent = st;
      return b;
    }));
    $('sub-connections').textContent = t('subConnections').replace('{0}', cOn);
    $('cntConnections').textContent = cOn;
    // Aparência
    const cur = SKINS.find((k) => k.id === skin) || SKINS[0];
    $('spotSkins').textContent = SKINS.length;
    $('spotSkinSub').textContent = t('themeActive').replace('{0}', t(cur.name));
    $('sub-appearance').textContent = t(cur.name) + ' · ' + t(root.dataset.theme === 'light' ? 'light' : root.dataset.theme === 'dark' ? 'dark' : 'system');
    $('cntAppearance').textContent = SKINS.length;
    drawSkinStrip();
    // Rodapé do menu: água de hoje (ou Apoiar, com a água desligada)
    const fc = $('footCard');
    // água desligada: o cartão some (o 'Apoiar o Volum' já fica logo abaixo; antes aparecia repetido)
    fc.hidden = !water.enabled;
    fc.classList.toggle('support', !water.enabled);
    $('footTitle').textContent = water.enabled ? t('water') : t('pageSupportFull');
    $('footPct').textContent = water.enabled ? pct + '%' : '';
    $('footBar').style.width = Math.min(100, pct) + '%';
    fc.dataset.go = water.enabled ? 'wellbeing:water' : 'support';
    // Apoiar: o texto do Pix só no Brasil
    $('pixSteps').hidden = !brazil;
    // Atalhos repetidos como link em Ilha e Mixer
    $('hotkeyLink').textContent = hotkeyLabel(hotkey);
    $('islandHotkeyLink').textContent = hotkeyLabel(islandHotkey);
    renderPath();
  }
  function featPill(label, go, d, isOff, n) {
    const b = document.createElement('button');
    b.className = 'feat-pill' + (isOff ? ' off' : '');
    b.dataset.go = go;
    b.innerHTML = '<span class="fi">' + ico(d) + '</span><span></span>';
    b.lastChild.textContent = isOff ? t(label).replace('{0}', n) : t(label);
    return b;
  }
  // Fileira de miniaturas dos temas (as mesmas prévias dos cartões, pequenas)
  let stripKey = '';
  function drawSkinStrip() {
    const key = skin + '|' + lang;
    if (key === stripKey) return;
    stripKey = key;
    const shown = [SKINS.find((k) => k.id === skin) || SKINS[0], ...SKINS.filter((k) => k.id !== skin)].slice(0, 5);
    $('skinStrip').replaceChildren(...shown.map((k) => {
      const b = document.createElement('button');
      b.className = 'skin-thumb';
      b.title = t(k.name);
      b.setAttribute('aria-label', t(k.name));
      b.setAttribute('aria-pressed', String(k.id === skin));
      b.innerHTML = '<span class="skin-prev" data-skin="' + k.id + '"><span class="sp-mascot"></span><span class="sp-bar"><i></i></span></span>';
      b.querySelector('.sp-mascot').innerHTML = V.MASCOT_PX;
      b.addEventListener('click', () => { skin = k.id; showSkins(); post({ type: 'setSkin', skin: k.id }); });
      return b;
    }), (() => {
      const m = document.createElement('button');
      m.className = 'skin-thumb more';
      m.textContent = '+' + (SKINS.length - shown.length);
      m.addEventListener('click', () => $('skinList').scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' }));
      return m;
    })());
  }
  // Temas: Cartões ↔ Lista e densidade (troca com um fade curto)
  function fadeSkins(apply) {
    const g = $('skinList');
    if (still()) { apply(); return; }
    g.classList.add('fading');
    setTimeout(() => { apply(); requestAnimationFrame(() => g.classList.remove('fading')); }, 150);
  }
  $('skinView').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    selectSegment($('skinView'), b.dataset.value);
    fadeSkins(() => $('skinList').classList.toggle('as-list', b.dataset.value === 'list'));
  }));
  $('densityBtn').addEventListener('click', (e) => {
    const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
    e.currentTarget.setAttribute('aria-pressed', String(on));
    fadeSkins(() => $('skinList').classList.toggle('dense', on));
  });

  /* ---------- Água: + copo / − copo (o C# soma e responde com "water") ---------- */
  $('cupAdd').addEventListener('click', () => {
    post({ type: 'waterAdd', ml: water.cupMl || 250 });
    const m = $('waterMascot'); m.classList.remove('hop'); void m.offsetWidth; m.classList.add('hop');
  });
  $('cupMinus').addEventListener('click', () => post({ type: 'waterAdd', ml: -(water.cupMl || 250) }));

  /* ---------- Apoiar: outras formas de ajudar ---------- */
  $('waySuggest').addEventListener('click', () => post({ type: 'openSite', section: 'feedback' }));
  $('wayRate').addEventListener('click', () => post({ type: 'openSite', section: 'store' }));
  $('wayShare').addEventListener('click', () => post({ type: 'openSite' }));

  /* ---------- Prévia da ilha (desenho; reage às opções desta página) ---------- */
  const desk = $('pvDesk'), pvIsland = $('pvIsland');
  let pvOpen = false, pvHover = false, pvWake = false, hoverTimer = 0;
  const PV_ICONS = ['<path d="M9 18V5.5l11-2.2V16"/><circle cx="6.3" cy="18" r="2.7"/><circle cx="17.3" cy="16" r="2.7"/>'];
  function drawPreview() {
    const style = $('islandStyleSeg').querySelector('[aria-checked="true"]')?.dataset.value || 'notch';
    desk.classList.toggle('open', pvOpen || pvHover);
    desk.classList.toggle('float', style === 'float' || focus.posV === 'bottom');
    desk.classList.toggle('bottom', focus.posV === 'bottom');
    desk.classList.toggle('no-wave', !!isl.look.hideWave);
    desk.classList.toggle('no-batt', !!isl.look.hideBattery);
    desk.classList.toggle('no-clock', !!isl.look.hideClockPlaying);
    desk.classList.toggle('mode-idle', isl.show === 'idle');
    desk.classList.toggle('mode-events', isl.show === 'events');
    desk.classList.toggle('wake', pvWake);
    desk.classList.toggle('tuckline', !!focus.tuckLine);
    desk.style.setProperty('--px', { left: 0, center: .5, right: 1 }[focus.posH || 'center']);
    $('islandPreview').classList.toggle('island-off', !islandOn);
    const n = 1 + [focus.pomodoro, water.enabled, agendaOn, focus.todo !== false, !!wxSaved, focus.devices !== false].filter(Boolean).length;
    $('pvNav').innerHTML = n < 2 ? '' : Array.from({ length: n }, (_, i) => isl.look.navIcons !== false ? '<span class="ico-dot' + (i ? '' : ' on') + '"></span>' : '<span class="dot' + (i ? '' : ' on') + '"></span>').join('');
    const h = [t(isl.openMode === 'click' ? 'pvHintClick' : 'pvHintHover')];
    if (focus.tuck !== false && focus.posV !== 'bottom') h.push(t('pvHintTuck'));
    $('pvHint').textContent = h.join(' ');
    selectSegment($('pvSeg'), pvOpen ? 'open' : 'closed');
  }
  $('pvSeg').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { pvOpen = b.dataset.value === 'open'; drawPreview(); }));
  pvIsland.addEventListener('pointerenter', () => { if (isl.openMode !== 'hover') return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => { pvHover = true; drawPreview(); }, isl.hoverMs); });
  pvIsland.addEventListener('pointerleave', () => { clearTimeout(hoverTimer); if (pvHover) { pvHover = false; drawPreview(); } });
  pvIsland.addEventListener('click', () => { if (isl.openMode === 'click') { pvHover = !pvHover; drawPreview(); } });
  pvIsland.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pvHover = !pvHover; drawPreview(); } });
  desk.addEventListener('pointermove', (e) => {
    const r = desk.getBoundingClientRect(), y = e.clientY - r.top, near = focus.posV === 'bottom' ? y > r.height - 50 : y < 40;
    if (near !== pvWake) { pvWake = near; drawPreview(); }
  });
  desk.addEventListener('pointerleave', () => { pvWake = false; desk.classList.remove('tucked'); drawPreview(); });
  desk.querySelector('.pv-window').addEventListener('pointerenter', () => { if (focus.tuck !== false && focus.posV !== 'bottom') desk.classList.add('tucked'); });
  desk.querySelector('.pv-window').addEventListener('pointerleave', () => desk.classList.remove('tucked'));
  $('pvTurnOn').addEventListener('click', () => { $('islandOn').checked = true; $('islandOn').dispatchEvent(new Event('change')); });
  (function tick() {
    const d = new Date(), s = d.toLocaleTimeString(V.langTag(lang), { hour: '2-digit', minute: '2-digit' });
    $('spotClock').textContent = s; $('pvClock').textContent = s;
    setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
  })();

  /* ---------- Mixer: barras finas (volume de verdade; arrastar o ícone muda a ordem) ---------- */
  const SYS_ICON = { __master: '<path d="M5 9.5h3l4.5-4v13L8 14.5H5z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    __system: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>', __mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3"/>' };
  const APP_ICON = '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 9h16"/>';
  const FIXED = new Set(['__master', '__mic']);   // geral e microfone só escondem (não mudam de lugar), como no mixer
  // Ordem salva (mixerOrder, do C#): a página ordena por ela; ao salvar, os ids que não estão na tela agora (app fechado)
  // mantêm o lugar relativo no fim, como o saveLayout do app.js (senão a posição deles era apagada)
  let mixerOrder = [];
  function sortByOrder(rows) {
    const pos = (id) => { const i = mixerOrder.indexOf(id); return i < 0 ? 1e6 : i; };
    const movable = rows.filter((r) => !FIXED.has(r.id)).map((r, i) => [r, i]).sort((a, b) => (pos(a[0].id) - pos(b[0].id)) || (a[1] - b[1])).map((x) => x[0]);
    return [...rows.filter((r) => r.id === "__master"), ...movable, ...rows.filter((r) => r.id !== "__master" && FIXED.has(r.id))];
  }
  function saveMixerOrder(shown) {
    mixerOrder = shown.concat(mixerOrder.filter((id) => !shown.includes(id)));
    post({ type: "setMixerLayout", order: mixerOrder, hidden: mixerHidden });
  }
  let mixerPoll = 0;
  function startMixerPoll() {
    if (mixerPoll) return;
    post({ type: 'getMixerState' });
    mixerPoll = setInterval(() => { if (!document.hidden && page === 'mixer' && !slideRow && !dragRow) post({ type: 'getMixerState' }); }, 2000);
  }
  function stopMixerPoll() { clearInterval(mixerPoll); mixerPoll = 0; }
  const rowName = (r) => SYSTEM_ROWS[r.id] ? t(SYSTEM_ROWS[r.id]) : r.name || r.id;
  function drawMixer() {
    const box = $('mxBars');
    if (!mixer) { box.innerHTML = '<p class="mx-empty"></p>'; box.firstChild.textContent = t('mixerLoading'); return; }
    const rows = mixer.rows.filter((r) => !mixerHidden.some((h) => h.id === r.id));
    box.replaceChildren(...rows.map((r) => {
      const row = document.createElement('div');
      row.className = 'mx-row' + (r.muted ? ' muted' : '');
      row.dataset.id = r.id;
      row.tabIndex = 0;
      row.setAttribute('role', 'listitem');
      row.innerHTML = '<span class="h">' + ico(SYS_ICON[r.id] || APP_ICON) + '</span><span class="nm"><span></span><span class="bar"><i></i></span></span><button class="pc"></button>';
      row.querySelector('.nm > span').textContent = rowName(r);
      row.querySelector('.bar i').style.width = Math.round(r.v * 100) + '%';
      const pc = row.querySelector('.pc');
      pc.textContent = r.muted ? t('barMuted') : fmtPct(r.v * 100);
      pc.title = t(r.muted ? 'barUnmute' : 'barMute');
      row.setAttribute('aria-label', rowName(r) + ', ' + pc.textContent);
      if (FIXED.has(r.id)) row.querySelector('.h').classList.add('fixed');
      return row;
    }));
  }
  const findRow = (id) => mixer && mixer.rows.find((r) => r.id === id);
  let slideRow = null, dragRow = null, lastSent = 0;
  function setRowVolume(row, v, final) {
    const r = findRow(row.dataset.id); if (!r) return;
    r.v = Math.max(0, Math.min(1, v));
    if (r.id === '__master') mixer.master = r.v;
    row.querySelector('.bar i').style.width = Math.round(r.v * 100) + '%';
    row.querySelector('.pc').textContent = r.muted ? t('barMuted') : fmtPct(r.v * 100);
    if (r.id === '__master') $('spotMaster').textContent = Math.round(r.v * 100);
    const now = performance.now();
    if (final || now - lastSent > 60) { lastSent = now; post({ type: 'setAppVolume', id: r.id, v: Math.round(r.v * 100) / 100 }); }
  }
  const box = $('mxBars');
  box.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.mx-row'); if (!row || e.button !== 0) return;
    if (e.target.closest('.bar')) {
      e.preventDefault();
      slideRow = row; row.classList.add('sliding'); row.setPointerCapture(e.pointerId);
      const rc = row.querySelector('.bar').getBoundingClientRect();
      setRowVolume(row, (e.clientX - rc.left) / rc.width);
    } else if (e.target.closest('.h') && !FIXED.has(row.dataset.id)) {
      e.preventDefault();
      dragRow = { row, y0: e.clientY }; row.classList.add('dragging'); row.setPointerCapture(e.pointerId);
    }
  });
  box.addEventListener('pointermove', (e) => {
    if (slideRow) { const rc = slideRow.querySelector('.bar').getBoundingClientRect(); setRowVolume(slideRow, (e.clientX - rc.left) / rc.width); return; }
    if (!dragRow) return;
    const row = dragRow.row;
    row.style.transform = 'translateY(' + (e.clientY - dragRow.y0) + 'px)';
    const others = [...box.querySelectorAll('.mx-row')].filter((r) => r !== row && !FIXED.has(r.dataset.id));
    const before = others.find((r) => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
    const ref = before || (others.length ? others[others.length - 1].nextSibling : null);
    if (ref !== row.nextSibling && ref !== row) {
      // a linha continua embaixo do mouse: o deslocamento é refeito a partir do lugar novo
      const top = row.getBoundingClientRect().top, cur = e.clientY - dragRow.y0;
      box.insertBefore(row, ref);
      const tr = top - (row.getBoundingClientRect().top - cur);
      dragRow.y0 = e.clientY - tr;
      row.style.transform = 'translateY(' + tr + 'px)';
    }
  });
  const endMixerPointer = () => {
    if (slideRow) { const r = findRow(slideRow.dataset.id); if (r) post({ type: 'setAppVolume', id: r.id, v: Math.round(r.v * 100) / 100 }); slideRow.classList.remove('sliding'); slideRow = null; }
    if (dragRow) {
      dragRow.row.classList.remove('dragging'); dragRow.row.style.transform = ''; dragRow = null;
      const order = [...box.querySelectorAll('.mx-row')].map((r) => r.dataset.id).filter((id) => !FIXED.has(id));
      const byId = new Map(mixer.rows.map((r) => [r.id, r]));
      mixer.rows = [...mixer.rows.filter((r) => r.id === '__master'), ...order.map((id) => byId.get(id)), ...mixer.rows.filter((r) => r.id !== '__master' && !order.includes(r.id))];
      saveMixerOrder(order);
    }
  };
  box.addEventListener('pointerup', endMixerPointer);
  box.addEventListener('pointercancel', endMixerPointer);
  box.addEventListener('click', (e) => {   // a porcentagem liga/desliga o mudo
    const pc = e.target.closest('.pc'); if (!pc) return;
    const row = pc.closest('.mx-row'), r = findRow(row.dataset.id); if (!r) return;
    r.muted = !r.muted;
    post({ type: 'setAppMute', id: r.id, muted: r.muted });
    drawMixer();
  });
  function hideMixerRow(id) {
    const r = findRow(id); if (!r) return;
    mixerHidden = [...mixerHidden, { id, name: r.name || id }];
    saveMixerOrder(mixer.rows.map((x) => x.id).filter((x) => !FIXED.has(x)));
    showMixerHidden(); drawMixer(); toast(t('rowHidden'));
  }
  box.addEventListener('contextmenu', (e) => { const row = e.target.closest('.mx-row'); if (row) { e.preventDefault(); hideMixerRow(row.dataset.id); } });
  box.addEventListener('keydown', (e) => {
    const row = e.target.closest('.mx-row'); if (!row) return;
    const r = findRow(row.dataset.id); if (!r) return;
    if (!e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); setRowVolume(row, r.v + (e.key === 'ArrowRight' ? .05 : -.05), true); }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !FIXED.has(r.id)) {
      e.preventDefault();
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (!sib || FIXED.has(sib.dataset.id)) return;
      if (e.key === 'ArrowUp') box.insertBefore(row, sib); else box.insertBefore(sib, row);
      row.focus();
      dragRow = { row, y0: 0 }; endMixerPointer();
    } else if (e.key === 'Delete') { e.preventDefault(); hideMixerRow(r.id); }
  });

  expandFor('general');
  renderPath();

  document.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------------- Tour das novidades (0.13.0) ----------------
     Na primeira vez que as configurações abrem depois de atualizar: escurece a janela, ilumina a opção nova e mostra
     um cartão claro ao lado (Novidade · 1 de 5, título, texto, Pular / Próximo). Passos em V.TOUR.settings (shared.js);
     passo cujo alvo está escondido (ex.: bolha da IA com a IA desligada) fica de fora. Fim/pular → "tourDone". */
  let tourAsked = false, tourSteps = [], tourI = -1, tourEl = null;
  function tourOffer(s) {
    if (tourAsked || !V.TOUR || !V.tourPending || !V.tourPending(s.version, s.tourSeen)) return;
    tourAsked = true;
    setTimeout(tourBegin, 600);   // deixa a janela desenhar e a animação de abrir terminar
  }
  // O alvo existe e não está escondido por uma opção (página e aba escondidas não contam: o passo abre a página)
  const tourVisible = (el) => { const h = el && el.closest('[hidden]'); return !!el && (!h || h.matches('.page, .tab-panel')); };
  function tourBegin() {
    tourSteps = V.TOUR.settings.filter((st) => tourVisible($(st.target)));
    if (!tourSteps.length) { post({ type: 'tourDone' }); return; }
    const shade = document.createElement('div'); shade.className = 'tour-shade';   // bloqueia cliques fora do cartão
    const spot = document.createElement('div'); spot.className = 'tour-spot';
    const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog');
    card.innerHTML = '<small></small><h3></h3><p></p><div class="tour-row"><span class="tour-dots">' + tourSteps.map(() => '<i></i>').join('') +
      '</span><button class="tour-skip" type="button"></button><button class="tour-next" type="button"></button></div>';
    document.body.append(shade, spot, card);
    tourEl = { shade, spot, card };
    let at = 0;   // um clique = um passo (clique duplo não pula a novidade seguinte)
    card.querySelector('.tour-next').addEventListener('click', () => { if (performance.now() - at < 400) return; at = performance.now(); tourGo(tourI + 1); });
    card.querySelector('.tour-skip').addEventListener('click', tourStop);
    window.addEventListener('resize', tourPlace);
    $('main').addEventListener('scroll', tourPlace, { passive: true });
    document.addEventListener('keydown', tourKey, true);
    tourGo(0);
  }
  function tourKey(e) {
    if (!tourEl) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tourStop(); }
    else if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); tourGo(tourI + 1); }
  }
  function tourGo(i) {
    if (!tourEl) return;
    if (i >= tourSteps.length) { tourStop(); return; }
    tourI = i;
    const st = tourSteps[i], card = tourEl.card;
    showPage(st.page);
    card.querySelector('small').textContent = t('tourOf').replace('{0}', i + 1).replace('{1}', tourSteps.length);
    card.querySelector('h3').textContent = t(st.title);
    card.querySelector('p').textContent = t(st.text);
    card.querySelectorAll('.tour-dots i').forEach((x, k) => x.classList.toggle('on', k === i));
    card.querySelector('.tour-skip').textContent = t('tourSkip');
    card.querySelector('.tour-next').textContent = t(i === tourSteps.length - 1 ? 'tourFinish' : 'tourNext');
    const el = $(st.target);
    const box = el && (el.closest('.setting-row, article') || el);
    // depois do destaque do subitem (flash rola suave): rola na hora até a opção e posiciona com animação
    setTimeout(() => { if (box) box.scrollIntoView({ block: 'center', behavior: 'instant' }); requestAnimationFrame(() => tourPlace()); }, 30);
    card.querySelector('.tour-next').focus({ preventScroll: true });
  }
  let tourScrollT = 0;
  function tourPlace(e) {
    if (!tourEl || tourI < 0) return;
    if (e && e.type === 'scroll') {   // rolando: o holofote acompanha sem atraso (a animação é só entre passos)
      tourEl.spot.classList.add('still'); tourEl.card.classList.add('still');
      clearTimeout(tourScrollT);
      tourScrollT = setTimeout(() => { if (tourEl) { tourEl.spot.classList.remove('still'); tourEl.card.classList.remove('still'); } }, 150);
    }
    const el = $(tourSteps[tourI].target);
    const box = el && (el.closest('.setting-row, article') || el);
    if (!box) return;
    const r = box.getBoundingClientRect(), pad = 6, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    Object.assign(tourEl.spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const card = tourEl.card, cw = card.offsetWidth || 300, ch = card.offsetHeight || 170, gap = 12;
    const below = r.bottom + pad + gap + ch <= vh - 12;
    const top = below ? r.bottom + pad + gap : Math.max(12, r.top - pad - gap - ch);
    const left = Math.min(Math.max(12, r.right - cw), vw - cw - 12);
    Object.assign(card.style, { left: left + 'px', top: top + 'px' });
  }
  function tourStop() {
    if (!tourEl) return;
    const { shade, spot, card } = tourEl;
    const tourI0 = tourI;
    tourEl = null; tourI = -1;
    window.removeEventListener('resize', tourPlace);
    $('main').removeEventListener('scroll', tourPlace);
    document.removeEventListener('keydown', tourKey, true);
    [shade, spot, card].forEach((x) => x.classList.add('out'));
    setTimeout(() => { shade.remove(); spot.remove(); card.remove(); }, 260);
    post({ type: 'tourDone', at: tourI0 + '/' + tourSteps.length });
  }

  let painted = false;   // 1º desenho com os dados (o C# anota o tempo no --perf/--dev)
  post({ type: 'ready' });
})();
