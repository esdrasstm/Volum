/* =========================================================
   Volum — o que o mixer (app.js) e a janela de configurações (settings.js) usam juntos:
   textos nos 3 idiomas, novidades da versão e formatação de água.
   Carregar antes do app.js / settings.js.
   ========================================================= */
window.Volum = (() => {
  'use strict';

  /* ---------------- Idiomas ----------------
     Português é o padrão. Para traduzir um texto novo: coloque data-i18n="chave" no HTML
     (ou data-i18n-title para a dica do mouse) e a chave nos três idiomas abaixo. */
  const I18N = {
    pt: {
      settings: 'Configurações', minimize: 'Minimizar', theme: 'Tema', language: 'Idioma',
      system: 'Sistema', dark: 'Escuro', light: 'Claro',
      autostart: 'Iniciar com o Windows', lite: 'Modo leve', liteHint: 'Sem vidro e animações; usa menos memória',
      apps: 'Aplicativos', empty: 'Nenhum app usando áudio agora',
      master: 'Volume Geral', mic: 'Microfone', systemSounds: 'Sons do sistema',
      mute: 'Silenciar', unmute: 'Ativar som', micMute: 'Desligar microfone', micUnmute: 'Ligar microfone',
      micPick: 'Escolher microfone', outPick: 'Escolher saída de áudio', outLabel: 'Saída', mixerSub: 'Mixer', site: 'Site do Volum', feedback: 'Sugestões e bugs',
      hotkey: 'Atalho para abrir', hotkeyHint: 'Abre o mixer até no meio de um jogo', hotkeyPress: 'Pressione…',
      hotkeyRecordHint: 'Esc cancela · Backspace desliga', hotkeyNeedMod: 'Use Ctrl ou Alt junto',
      hotkeyBusy: 'Em uso por outro app', hotkeyOff: 'Desligado',
      kbLock: 'Travar teclado para limpar',
      newsEyebrow: 'Versão', newsTitle: 'O que tem de novo', newsOk: 'Entendi!', newsNext: 'Próximo', newsGo: 'Bora!',
      newsAgain: 'O que tem de novo', waterReminder: 'Lembrete de água', waterHint: 'Avisa de tempos em tempos e conta o que você bebeu',
      waterGoal: 'Meta por dia', waterEvery: 'Lembrar a cada', waterCup: 'Tamanho do copo', water: 'Água hoje',
      waterOf: '{0} de {1}', waterDone: 'Meta batida! {0}', waterGoalHit: 'Meta batida!', waterMinus: 'Tirar um copo',
      pageGeneral: 'Geral', pageShortcut: 'Atalho', pageWater: 'Água', pageAbout: 'Sobre',
      shortcutHint: 'Clique no botão e aperte as teclas que quiser usar. Funciona sobre jogos em janela ou em "janela em tela cheia".',
      waterToday: 'Hoje: {0}', aboutVersion: 'Versão {0}', updCheck: 'Procurar atualização', updChecking: 'Procurando…', updLatest: 'Você já tem a versão mais nova', updReady: 'Versão {0} pronta para instalar', updReadyStore: 'Tem versão nova na Microsoft Store', updApply: 'Reiniciar e atualizar', updApplyStore: 'Atualizar', updError: 'Não deu para conferir agora. Está sem internet?', updDev: 'Cópia de teste: não atualiza sozinha', updApplying: 'Atualizando…',
      aboutText: 'Mixer de volume leve para Windows, feito por Esdras. Grátis e de código aberto.',
      supportTitle: 'Apoiar o Volum ♥', supportText: 'O Volum é grátis e vai continuar grátis. Se ele te ajuda, qualquer valor faz diferença.',
      supportPix: 'Copiar código Pix', supportCopied: 'Copiado!', supportKofi: 'Apoiar pelo Ko-fi',
      supportPixHint: 'Agora, no app do seu banco: Pix → Pix Copia e Cola, cole o código e escolha o valor.',
      supportQrHint: 'Abra o app do seu banco, vá em Pix → Pagar com QR Code e aponte a câmera. Você escolhe o valor.',
      github: 'Código no GitHub',
      pageIsland: 'Ilha', islandToggle: 'Mostrar a ilha no topo da tela',
      pageThemes: 'Temas', themesHint: 'Mudam o visual da ilha e do mixer. Mais temas em breve.', skinDefault: 'Padrão', skinChristmas: 'Natal', skinSnowy: 'Noite de neve', skinCandy: 'Bengala', skinSleigh: 'Trenó', skinGlass: 'Vidro', skinMiami: 'Miami', skinSunset: 'Pôr do sol', skinGroupClassic: 'Clássicos', skinGroupSummer: 'Verão Vice', skinGroupWinter: 'Inverno', skinFree: 'Grátis', surveyTitle: 'O que você está achando dos temas?', surveyText: 'Conta do que gostou, o que mudaria e o que quer ver. Leva 2 minutos.', surveyBtn: 'Dar minha opinião',
      pageSupport: 'Apoiar', pageFocus: 'Foco', needsIsland: 'Isto aparece na ilha: ligue a ilha em Configurações → Ilha.', calField: 'Endereço da agenda (iCal)', wxField: 'Sua cidade',
      islandHint: 'Passe o mouse para ver a música tocando e a água; os avisos do Volum aparecem nela',
      islandStyle: 'Formato', islandNotch: 'Grudada no topo', islandFloat: 'Flutuante',
      privMic: 'Microfone', privCam: 'Câmera',
      appNotesToggle: 'Notificações dos apps', appNotesHint: 'WhatsApp, Discord, e-mail... aparecem na ilha. Ligue o "Não incomodar" do Windows para elas aparecerem só aqui',
      appNotesStoreOnly: 'Só na versão da Microsoft Store: o Windows exige para deixar um app ler as notificações', appNotesAsking: 'Confirme a permissão na janela do Windows...', appNotesDenied: 'O Windows não deu a permissão. Libere em Configurações do Windows → Privacidade → Notificações',
      calTitle: 'Agenda', calHint: 'Cole o endereço iCal (.ics) da sua agenda. No Google Agenda: Configurações → sua agenda → "Endereço secreto no formato iCal". A ilha avisa 10 min antes de cada compromisso',
      calSave: 'Salvar', calLoading: 'Lendo a agenda...', calOk: 'Pronto! {0} compromisso(s) hoje e amanhã', calError: 'Não consegui abrir esse endereço. Confira se ele está completo', calNotIcs: 'Esse endereço não é de uma agenda iCal (.ics)', calHttps: 'Use um endereço que comece com https:// (o da agenda é secreto e precisa ir protegido)',
      tabTodo: 'Tarefas', todoEmpty: 'Nada pendente. Anote algo!', todoCount: '{0} de {1} feitas', todoAdd: 'Nova tarefa', todoPlaceholder: 'Escreva e aperte Enter', todoClear: 'Limpar feitas', todoDelete: 'Apagar', todoCheck: 'Marcar como feita', todoPending: '{0} tarefas pendentes', todoOn: 'Lista de tarefas', todoOnHint: 'Uma página na ilha para anotar tarefas rápidas e riscar o que já fez', newsSoon: 'Em breve', newsBeta: 'Beta', langAuto: 'Automático (idioma do Windows)', devDiag: 'Copiar diagnóstico', devDiagHint: 'Seu aparelho sem fio não aparece? Copie o diagnóstico e mande pelo balão de sugestões: assim a gente adiciona a marca dele', devDiagBusy: 'Procurando aparelhos…', devDiagDone: 'Copiado! Cole na mensagem de sugestão.', devDiagFail: 'Não deu para copiar. Tente de novo.', devicesOn: 'Bateria dos aparelhos', devicesOnHint: 'Fone, mouse, teclado e caixinha sem fio: a bateria numa página da ilha e um aviso quando estiver fraca', tabDevices: 'Aparelhos', devCount1: '1 conectado', devCountN: '{0} conectados', devUnsupported: 'Bateria ainda não suportada', islandAgenda: 'Agenda', agendaEmpty: 'Nada na agenda hoje', agendaAllDay: 'Dia todo', agendaTomorrow: 'Amanhã', agendaNow: 'Agora',
      wxTitle: 'Clima', wxHint: 'Digite a sua cidade para ver o clima e as próximas horas na ilha. Se houver outra com o mesmo nome, coloque o estado (ex.: Ubá, MG). Deixe vazio para desligar', wxPlaceholder: 'Ex.: Ubá, MG',
      wxLoading: 'Procurando a cidade...', wxOk: 'Pronto! {0}', wxNotFound: 'Não achei essa cidade. Confira o nome', wxError: 'Não consegui buscar o clima agora. Confira a internet',
      islandWeather: 'Clima', wxMax: 'Máx.', wxMin: 'Mín.', wxNow: 'Agora', islandVolume: 'Volume', islandClose: 'Fechar', islandNextMon: 'Mudar de monitor ({0} de {1})', islandMute: 'Silenciar', islandUnmute: 'Ativar o som', tabMedia: 'Música', tabFocus: 'Foco', tabWater: 'Água', tabAgenda: 'Agenda', tabWeather: 'Clima',
      wxShowLabel: 'Na ilha fechada', wxShowBoth: 'Ícone e temperatura', wxShowIcon: 'Só o ícone', wxShowOff: 'Nada', wxUnitLabel: 'Unidade', wxUnitAuto: 'Automática',
      wx_clear: 'Céu limpo', wx_mostly: 'Quase limpo', wx_partly: 'Parcialmente nublado', wx_cloudy: 'Nublado', wx_fog: 'Neblina', wx_drizzle: 'Garoa', wx_rain: 'Chuva', wx_snow: 'Neve', wx_storm: 'Tempestade',
      islandNote: 'Com jogos e vídeos em tela cheia, a ilha some (ou vai para o outro monitor). Ligada, o Volum usa um pouco mais de memória.',
      islandNothing: 'Nada tocando agora', islandPrev: 'Anterior', islandPlay: 'Tocar / pausar', islandNext: 'Próxima',
      focus: 'Foco', focusShort: 'Pausa', focusLong: 'Pausa longa', focusPaused: 'pausado', focusReady: 'Pomodoro',
      focusReadyText: '{0} min de foco', focusCycle: 'Foco {0} de {1}', focusStart: 'Começar', focusPause: 'Pausar',
      focusResume: 'Continuar', focusSkip: 'Pular', focusStop: 'Parar',
      pomoToggle: 'Pomodoro na ilha', pomoHint: 'Foco e pausas com a contagem na ilha', pomoFocus: 'Foco', pomoShort: 'Pausa curta',
      pomoLong: 'Pausa longa', pomoEvery: 'Pausa longa a cada', pomoEveryUnit: 'focos',
      standToggle: 'Lembrete para levantar', standHint: 'Avisa pela ilha depois de um tempo sentado; zera quando você bloqueia a tela',
      standEvery: 'Avisar depois de', standTest: 'Testar aviso de levantar',
      focusNeedsIsland: 'Pomodoro e o lembrete para levantar funcionam com a ilha ligada.',
      pomoSound: 'Som do fim', snd_chime: 'Sininho', snd_drops: 'Gotinhas', snd_bell: 'Campainha', snd_none: 'Sem som',
      osdToggle: 'Indicadores na ilha', osdHint: 'Volume, músicas, brilho, Caps Lock, Num Lock e microfone mudo aparecem na ilha, no lugar dos avisos do Windows',
      autoHide: 'Esconder quando não estiver em uso', autoHideHint: 'Bom para telas OLED: a ilha some depois de um tempo e volta quando você passa o mouse no lugar dela. Avisos continuam aparecendo', autoHideAfter: 'Esconder depois de',
      islandMonitor: 'Monitor', monitorPrimary: 'Principal', monitorOther: 'Outro monitor', monitorN: 'Monitor {0}',
      islandPos: 'Posição', posLeft: 'Esquerda', posCenter: 'Centro', posRight: 'Direita', posTop: 'Em cima', posBottom: 'Embaixo',
      posBottomNote: 'Embaixo, a ilha fica logo acima da barra de tarefas e usa o formato flutuante',
      islandTuckLine: 'Deixar um tracinho no topo', islandTuckLineHint: 'Em vez de sumir de vez, a ilha vira um tracinho que só abre com o mouse parado em cima dele por 3 segundos. Passar o mouse pelas abas não abre nada', islandTuck: 'Sair da frente dos apps', islandTuckHint: 'Quando uma janela chega no topo da tela (navegador, Figma...), a ilha some para não cobrir abas e menus. Desligado, ela fica sempre à vista',
      otherScreen: 'Outro monitor em tela cheia', otherScreenHint: 'Com um jogo ou vídeo em tela cheia no monitor principal, a ilha vai para o outro monitor',
      waterTest: 'Testar aviso', waterSound: 'Tocar som no aviso',
      // 0.11.0: ilha (quando mostrar, abrir, avisos por tipo, visual), ícone da bandeja e linhas do mixer
      showLabel: 'Quando mostrar a ilha', showAlways: 'Sempre', showAlwaysHint: 'Fica no topo o tempo todo. Para ela nunca sair da frente das janelas, desligue "Sair da frente dos apps" logo abaixo',
      showIdle: 'Esconder quando parada', showIdleHint: 'Some depois de um tempo sem uso e volta quando você passa o mouse no lugar dela. Bom para telas OLED', showEvents: 'Só com avisos',
      showEventsHint: 'Fica escondida e só aparece com um aviso, uma música nova ou uma tecla de mídia; some logo depois', showEventsAfter: 'Esconder depois do aviso', openLabel: 'Abrir a ilha',
      openHover: 'Passar o mouse', openClick: 'Clicar', openClickHint: 'Clique na ilha fechada para abrir. Ela fecha quando o mouse sai', hoverWait: 'Esperar antes de abrir', hoverNow: 'Na hora',
      islandHotkey: 'Atalho da ilha', islandHotkeyHint: 'Abre e fecha a ilha de qualquer lugar, mesmo escondida', islandHotkeySame: 'Esse já é o atalho do mixer', osdGroup: 'Avisos na ilha',
      osdkCaps: 'Caps Lock', osdkNum: 'Num Lock', osdkVolume: 'Volume', osdkBright: 'Brilho', osdkMedia: 'Teclas de mídia', osdkCharger: 'Carregador', osdkAudioOut: 'Saída de áudio',
      osdkPrivacy: 'Câmera e microfone', osdkDevices: 'Aparelhos sem fio', scrollSound: 'Som ao mudar o volume pela ilha',
      scrollSoundHint: 'Um tique a cada passo da rodinha do mouse em cima da ilha', lookLabel: 'Visual da ilha', hideWave: 'Esconder a onda do som',
      hideBattery: 'Esconder a bateria do notebook', hideClockPlaying: 'Esconder a hora quando toca música', hideClockHint: 'Com música tocando, a ilha fechada mostra a música e o artista no lugar da hora',
      rateTitle: 'Curtindo o Volum?', rateText: 'Uma avaliação na Microsoft Store ajuda muita gente a encontrar o Volum. E conta pra gente o que achou da interface nova!',
      rateStore: 'Avaliar na Store', rateFeedback: 'Dar minha opinião', rateLater: 'Agora não',
      tabAi: 'IA', aiDay: 'Hoje', aiWeek: 'Semana', aiMonth: 'Mês', aiYear: 'Ano', aiSub1: '{0} · 1 IA', aiSubN: '{0} · {1} IAs', aiNone: 'Nada por aqui ainda', aiEmpty: 'Use uma IA e o tempo aparece aqui', aiTokens: '{0} tokens', aiPinThis: 'Fixar na ilha fechada', aiUnpin: 'Tirar da ilha fechada', aiAll: 'Todas as IAs',
      aiOn: 'Uso das IAs', aiOnHint: 'Quanto tempo você passa no Claude, ChatGPT, Gemini, Grok e outras, no app ou no navegador. Fica só neste PC', aiPinLabel: 'Na ilha fechada', aiPinNone: 'Nada', aiPinTop: 'A mais usada', aiPinAll: 'Todas somadas', aiPinnedOne: 'Fixada pela ilha: {0}', aiTokensOn: 'Tokens do Claude Code e do Codex', aiTokensHint: 'Lê os registros dessas ferramentas neste PC (só os números, nunca as conversas)', aiBubble: 'Bolha com tempo e tokens', aiBubbleHint: 'Ao lado da ilha fechada, como a do Pomodoro; na ilha fica só o ícone', aiPrivacy: 'O Volum só vê qual janela está na frente e o nome da aba; não lê o que você escreve. Clique numa IA na ilha para fixá-la.', aiAppsLabel: 'Quais IAs contar', aiAppsHint: 'Cada IA liga sozinha quando o Volum acha ela no PC ou você usa pela primeira vez. Desligue as que não quer contar', aiFound: 'Neste PC', aiNotFound: 'Não encontrada', agendaToday: 'Hoje', agendaNothing: 'Nada marcado', tabSys: 'Sistema', sysTemp: 'Temp.', sysDisk: 'Disco {0}', sysOn: 'Sistema', sysOnHint: 'Processador, placa de vídeo, memória, disco, temperatura e internet numa página da ilha. Clique num número para fixá-lo na ilha fechada', sysPinNet: 'Internet', tabAlarm: 'Alarmes', alarmNew: 'Novo alarme', alarmOnce: 'Uma vez', alarmDaily: 'Todo dia', alarmWeekdays: 'Seg a sex', alarmWeekend: 'Fim de semana', alarmNextIn: 'próximo em {0}', alarmTitle: 'Alarme', alarmEmpty: 'Nenhum alarme. Toque no + para criar', alarmToggle: 'Alarmes na ilha', alarmHint: 'Toca pela ilha na hora marcada, com som até você parar. O PC precisa estar ligado', alarmSound: 'Som', alarmSoundBell: 'Campainha', alarmSoundChime: 'Sininho', alarmSoundDrops: 'Gotas', alarmSnoozeLabel: 'Soneca', alarmNamePh: 'Nome (opcional)', alarmDelete: 'Apagar', alarmTest: 'Testar alarme', alarmOnceHint: 'Sem dia marcado, toca uma vez só',
      coverArt: 'Capa ocupando a ilha', coverArtHint: 'Com música tocando, a capa vira o fundo da ilha aberta',
      coverBurn: 'Capa queimando na troca de música', coverBurnHint: 'Na ilha aberta, a capa nova aparece queimando a antiga, como papel pegando fogo',
      navIcons: 'Páginas com ícones', navIconsHint: 'Na ilha aberta, ícones no lugar das bolinhas para ver e escolher a página', hideFor10: 'Esconder por 10 s',
      trayIcon: 'Ícone da bandeja', trayDefault: 'Original', trayMascot: 'Mascote', traySpeaker: 'Alto-falante', pageMixer: 'Mixer', mixerReorder: 'Ordem das linhas',
      mixerReorderHint: 'No mixer, arraste o ícone de uma linha para cima ou para baixo. Para esconder uma linha, clique nela com o botão direito', mixerReset: 'Restaurar ordem',
      mixerHidden: 'Linhas ocultas', mixerNoneHidden: 'Nenhuma linha oculta', mixerShow: 'Mostrar', rowHide: 'Ocultar do mixer',
      osdOffNote: 'Com "Indicadores na ilha" desligado, Caps Lock, Num Lock, volume, brilho e teclas de mídia voltam para o aviso do Windows. Carregador, saída de áudio, câmera/microfone e aparelhos seguem as próprias chaves.',
      rowDragHint: 'Arraste para mudar a ordem · botão direito para ocultar', rowHiddenSettings: 'Para mostrar de novo: Configurações → Mixer',
    },
    en: {
      settings: 'Settings', minimize: 'Minimize', theme: 'Theme', language: 'Language',
      system: 'System', dark: 'Dark', light: 'Light',
      autostart: 'Start with Windows', lite: 'Lite mode', liteHint: 'No glass or animations; uses less memory',
      apps: 'Apps', empty: 'No apps playing audio right now',
      master: 'Master volume', mic: 'Microphone', systemSounds: 'System sounds',
      mute: 'Mute', unmute: 'Unmute', micMute: 'Mute microphone', micUnmute: 'Unmute microphone',
      micPick: 'Choose microphone', outPick: 'Choose audio output', outLabel: 'Output', mixerSub: 'Mixer', site: 'Volum website', feedback: 'Suggestions and bugs',
      hotkey: 'Shortcut to open', hotkeyHint: 'Opens the mixer even mid-game', hotkeyPress: 'Press keys…',
      hotkeyRecordHint: 'Esc cancels · Backspace turns off', hotkeyNeedMod: 'Add Ctrl or Alt',
      hotkeyBusy: 'Used by another app', hotkeyOff: 'Off',
      kbLock: 'Lock keyboard to clean',
      newsEyebrow: 'Version', newsTitle: 'What’s new', newsOk: 'Got it!', newsNext: 'Next', newsGo: 'Let’s go!',
      newsAgain: 'What’s new', waterReminder: 'Water reminder', waterHint: 'Reminds you now and then and counts what you drink',
      waterGoal: 'Daily goal', waterEvery: 'Remind every', waterCup: 'Glass size', water: 'Water today',
      waterOf: '{0} of {1}', waterDone: 'Goal reached! {0}', waterGoalHit: 'Goal reached!', waterMinus: 'Remove a glass',
      pageGeneral: 'General', pageShortcut: 'Shortcut', pageWater: 'Water', pageAbout: 'About',
      shortcutHint: 'Click the button and press the keys you want. Works over games in windowed or borderless fullscreen mode.',
      waterToday: 'Today: {0}', aboutVersion: 'Version {0}', updCheck: 'Check for updates', updChecking: 'Checking…', updLatest: "You're on the latest version", updReady: 'Version {0} is ready to install', updReadyStore: 'A new version is on the Microsoft Store', updApply: 'Restart and update', updApplyStore: 'Update', updError: "Couldn't check right now. Are you offline?", updDev: "Test copy: doesn't update itself", updApplying: 'Updating…',
      aboutText: 'A lightweight volume mixer for Windows, made by Esdras. Free and open source.',
      supportTitle: 'Support Volum ♥', supportText: 'Volum is free and will stay free. If it helps you, any amount makes a difference.',
      supportPix: 'Copy Pix code', supportCopied: 'Copied!', supportKofi: 'Support on Ko-fi',
      supportPixHint: 'Now, in your bank app: Pix → Pix Copia e Cola, paste the code and choose the amount.',
      supportQrHint: 'Open your bank app, go to Pix → Pay with QR Code and point the camera. You choose the amount.',
      github: 'Code on GitHub',
      pageIsland: 'Island', islandToggle: 'Show the island at the top of the screen',
      pageThemes: 'Themes', themesHint: 'They change how the island and the mixer look. More themes coming soon.', skinDefault: 'Default', skinChristmas: 'Christmas', skinSnowy: 'Snowy night', skinCandy: 'Candy cane', skinSleigh: 'Sleigh ride', skinGlass: 'Glass', skinMiami: 'Miami', skinSunset: 'Sunset', skinGroupClassic: 'Classics', skinGroupSummer: 'Vice summer', skinGroupWinter: 'Winter', skinFree: 'Free', surveyTitle: 'What do you think of the themes?', surveyText: 'Tell us what you liked, what you would change and what you want to see. Takes 2 minutes.', surveyBtn: 'Share my opinion',
      pageSupport: 'Support', pageFocus: 'Focus', needsIsland: 'This shows up on the island: turn the island on in Settings → Island.', calField: 'Calendar address (iCal)', wxField: 'Your city',
      islandHint: 'Hover it to see what is playing and your water; Volum alerts show up there',
      islandStyle: 'Shape', islandNotch: 'Attached to the top', islandFloat: 'Floating',
      privMic: 'Microphone', privCam: 'Camera',
      appNotesToggle: 'App notifications', appNotesHint: 'WhatsApp, Discord, email... show up on the island. Turn on Windows "Do not disturb" so they only show up here',
      appNotesStoreOnly: 'Microsoft Store version only: Windows requires it to let an app read notifications', appNotesAsking: 'Confirm the permission in the Windows window...', appNotesDenied: 'Windows did not grant the permission. Allow it in Windows Settings → Privacy → Notifications',
      calTitle: 'Calendar', calHint: 'Paste your calendar iCal (.ics) address. In Google Calendar: Settings → your calendar → "Secret address in iCal format". The island alerts you 10 min before each event',
      calSave: 'Save', calLoading: 'Reading the calendar...', calOk: 'Done! {0} event(s) today and tomorrow', calError: "Couldn't open that address. Check that it's complete", calNotIcs: "That address isn't an iCal (.ics) calendar", calHttps: 'Use an address that starts with https:// (calendar addresses are secret and must be sent securely)',
      tabTodo: 'Tasks', todoEmpty: 'All clear. Jot something down!', todoCount: '{0} of {1} done', todoAdd: 'New task', todoPlaceholder: 'Type and press Enter', todoClear: 'Clear done', todoDelete: 'Delete', todoCheck: 'Mark as done', todoPending: '{0} pending tasks', todoOn: 'Task list', todoOnHint: 'A page in the island to jot down quick tasks and check them off', newsSoon: 'Coming soon', newsBeta: 'Beta', langAuto: 'Automatic (Windows language)', devDiag: 'Copy diagnostics', devDiagHint: 'Wireless device not showing up? Copy the diagnostics and send them through the feedback bubble so we can add its brand', devDiagBusy: 'Looking for devices…', devDiagDone: 'Copied! Paste it into your feedback message.', devDiagFail: 'Could not copy. Try again.', devicesOn: 'Device battery', devicesOnHint: 'Wireless headphones, mouse, keyboard and speaker: battery on an island page and a heads-up when it runs low', tabDevices: 'Devices', devCount1: '1 connected', devCountN: '{0} connected', devUnsupported: 'Battery not supported yet', islandAgenda: 'Calendar', agendaEmpty: 'Nothing on the calendar today', agendaAllDay: 'All day', agendaTomorrow: 'Tomorrow', agendaNow: 'Now',
      wxTitle: 'Weather', wxHint: 'Type your city to see the weather and the next hours on the island. If there are others with the same name, add the state or country (e.g.: Springfield, Illinois). Leave it empty to turn it off', wxPlaceholder: 'E.g.: London',
      wxLoading: 'Looking up the city...', wxOk: 'Done! {0}', wxNotFound: "Couldn't find that city. Check the name", wxError: "Couldn't get the weather right now. Check your internet",
      islandWeather: 'Weather', wxMax: 'H', wxMin: 'L', wxNow: 'Now', islandVolume: 'Volume', islandClose: 'Close', islandNextMon: 'Move to the next screen ({0} of {1})', islandMute: 'Mute', islandUnmute: 'Unmute', tabMedia: 'Music', tabFocus: 'Focus', tabWater: 'Water', tabAgenda: 'Agenda', tabWeather: 'Weather',
      wxShowLabel: 'On the closed island', wxShowBoth: 'Icon and temperature', wxShowIcon: 'Icon only', wxShowOff: 'Nothing', wxUnitLabel: 'Unit', wxUnitAuto: 'Automatic',
      wx_clear: 'Clear', wx_mostly: 'Mostly clear', wx_partly: 'Partly cloudy', wx_cloudy: 'Cloudy', wx_fog: 'Fog', wx_drizzle: 'Drizzle', wx_rain: 'Rain', wx_snow: 'Snow', wx_storm: 'Thunderstorm',
      islandNote: 'During fullscreen games and videos, the island hides (or moves to the other monitor). When on, Volum uses a bit more memory.',
      islandNothing: 'Nothing playing', islandPrev: 'Previous', islandPlay: 'Play / pause', islandNext: 'Next',
      focus: 'Focus', focusShort: 'Break', focusLong: 'Long break', focusPaused: 'paused', focusReady: 'Pomodoro',
      focusReadyText: '{0} min of focus', focusCycle: 'Focus {0} of {1}', focusStart: 'Start', focusPause: 'Pause',
      focusResume: 'Resume', focusSkip: 'Skip', focusStop: 'Stop',
      pomoToggle: 'Pomodoro on the island', pomoHint: 'Focus and breaks with a countdown on the island', pomoFocus: 'Focus', pomoShort: 'Short break',
      pomoLong: 'Long break', pomoEvery: 'Long break every', pomoEveryUnit: 'focuses',
      standToggle: 'Stand-up reminder', standHint: 'Reminds you on the island after sitting for a while; resets when you lock the screen',
      standEvery: 'Remind after', standTest: 'Test stand-up reminder',
      focusNeedsIsland: 'Pomodoro and the stand-up reminder work while the island is on.',
      pomoSound: 'End sound', snd_chime: 'Chime', snd_drops: 'Drops', snd_bell: 'Bell', snd_none: 'No sound',
      osdToggle: 'Island indicators', osdHint: 'Volume, music, brightness, Caps Lock, Num Lock and a muted microphone show up on the island instead of the Windows pop-ups',
      autoHide: 'Hide when not in use', autoHideHint: 'Good for OLED screens: the island hides after a while and comes back when you move the mouse to its spot. Alerts still show up', autoHideAfter: 'Hide after',
      islandMonitor: 'Monitor', monitorPrimary: 'Main', monitorOther: 'Other monitor', monitorN: 'Monitor {0}',
      islandPos: 'Position', posLeft: 'Left', posCenter: 'Center', posRight: 'Right', posTop: 'Top', posBottom: 'Bottom',
      posBottomNote: 'At the bottom, the island sits just above the taskbar and uses the floating shape',
      islandTuckLine: 'Leave a small line at the top', islandTuckLineHint: 'Instead of hiding completely, the island becomes a small line that only opens when you rest the mouse on it for 3 seconds. Moving across tabs opens nothing', islandTuck: 'Get out of the way of apps', islandTuckHint: 'When a window reaches the top of the screen (browser, Figma...), the island hides so it does not cover tabs and menus. Off, it always stays visible',
      otherScreen: 'Other monitor in full screen', otherScreenHint: 'With a game or video in full screen on the main monitor, the island moves to the other monitor',
      waterTest: 'Test reminder', waterSound: 'Play a sound',
      // 0.11.0: ilha (quando mostrar, abrir, avisos por tipo, visual), ícone da bandeja e linhas do mixer
      showLabel: 'When to show the island', showAlways: 'Always',
      showAlwaysHint: 'Stays at the top all the time. To keep it from ever moving out of the way of windows, turn off "Get out of the way of apps" below', showIdle: 'Hide when idle',
      showIdleHint: 'Hides after a while without use and comes back when you move the mouse to its spot. Good for OLED screens', showEvents: 'Only with alerts',
      showEventsHint: 'Stays hidden and only shows up with an alert, a new song or a media key, then hides again', showEventsAfter: 'Hide after the alert', openLabel: 'Open the island',
      openHover: 'Hover', openClick: 'Click', openClickHint: 'Click the closed island to open it. It closes when the mouse leaves', hoverWait: 'Wait before opening', hoverNow: 'Right away',
      islandHotkey: 'Island shortcut', islandHotkeyHint: 'Opens and closes the island from anywhere, even when hidden', islandHotkeySame: 'That is already the mixer shortcut',
      osdGroup: 'Alerts on the island', osdkCaps: 'Caps Lock', osdkNum: 'Num Lock', osdkVolume: 'Volume', osdkBright: 'Brightness', osdkMedia: 'Media keys', osdkCharger: 'Charger',
      osdkAudioOut: 'Audio output', osdkPrivacy: 'Camera and microphone', osdkDevices: 'Wireless devices', scrollSound: 'Sound when changing volume on the island',
      scrollSoundHint: 'A tick for each step of the mouse wheel over the island', lookLabel: 'Island look', hideWave: 'Hide the sound wave', hideBattery: 'Hide the laptop battery',
      hideClockPlaying: 'Hide the time while music plays', hideClockHint: 'While music plays, the closed island shows the song and artist where the time was',
      rateTitle: 'Enjoying Volum?', rateText: 'A rating on the Microsoft Store helps lots of people find Volum. And tell us what you think of the new look!',
      rateStore: 'Rate on the Store', rateFeedback: 'Share my feedback', rateLater: 'Not now',
      tabAi: 'AI', aiDay: 'Today', aiWeek: 'Week', aiMonth: 'Month', aiYear: 'Year', aiSub1: '{0} · 1 AI', aiSubN: '{0} · {1} AIs', aiNone: 'Nothing here yet', aiEmpty: 'Use an AI and the time shows up here', aiTokens: '{0} tokens', aiPinThis: 'Pin to the closed island', aiUnpin: 'Unpin from the closed island', aiAll: 'All AIs',
      aiOn: 'AI usage', aiOnHint: 'How much time you spend on Claude, ChatGPT, Gemini, Grok and others, in the app or the browser. Stays on this PC', aiPinLabel: 'On the closed island', aiPinNone: 'Nothing', aiPinTop: 'Most used', aiPinAll: 'All combined', aiPinnedOne: 'Pinned from the island: {0}', aiTokensOn: 'Claude Code and Codex tokens', aiTokensHint: 'Reads these tools’ logs on this PC (just the numbers, never the conversations)', aiBubble: 'Bubble with time and tokens', aiBubbleHint: 'Next to the closed island, like the Pomodoro one; the island keeps just the icon', aiPrivacy: 'Volum only sees which window is in front and the tab name; it never reads what you type. Click an AI on the island to pin it.', aiAppsLabel: 'Which AIs to count', aiAppsHint: 'Each AI turns on by itself when Volum finds it on this PC or you use it for the first time. Turn off the ones you don’t want counted', aiFound: 'On this PC', aiNotFound: 'Not found', agendaToday: 'Today', agendaNothing: 'Nothing scheduled', tabSys: 'System', sysTemp: 'Temp.', sysDisk: 'Disk {0}', sysOn: 'System', sysOnHint: 'Processor, graphics card, memory, disk, temperature and internet on an island page. Click a number to pin it to the closed island', sysPinNet: 'Internet', tabAlarm: 'Alarms', alarmNew: 'New alarm', alarmOnce: 'Once', alarmDaily: 'Every day', alarmWeekdays: 'Mon to Fri', alarmWeekend: 'Weekends', alarmNextIn: 'next in {0}', alarmTitle: 'Alarm', alarmEmpty: 'No alarms. Tap + to create one', alarmToggle: 'Alarms on the island', alarmHint: 'Rings through the island at the set time, with sound until you stop it. The PC must be on', alarmSound: 'Sound', alarmSoundBell: 'Bell', alarmSoundChime: 'Chime', alarmSoundDrops: 'Drops', alarmSnoozeLabel: 'Snooze', alarmNamePh: 'Name (optional)', alarmDelete: 'Delete', alarmTest: 'Test alarm', alarmOnceHint: 'No day selected rings only once',
      coverArt: 'Cover fills the island', coverArtHint: 'While music plays, the cover becomes the background of the open island',
      coverBurn: 'Burning cover on song change', coverBurnHint: 'On the open island, the new cover burns through the old one, like paper catching fire',
      navIcons: 'Pages with icons', navIconsHint: 'On the open island, icons instead of dots to see and pick the page', hideFor10: 'Hide for 10 s', trayIcon: 'Tray icon',
      trayDefault: 'Original', trayMascot: 'Mascot', traySpeaker: 'Speaker', pageMixer: 'Mixer', mixerReorder: 'Row order',
      mixerReorderHint: 'In the mixer, drag a row’s icon up or down. To hide a row, right-click it', mixerReset: 'Reset order', mixerHidden: 'Hidden rows', mixerNoneHidden: 'No hidden rows',
      mixerShow: 'Show', rowHide: 'Hide from mixer', rowDragHint: 'Drag to reorder · right-click to hide', rowHiddenSettings: 'To show it again: Settings → Mixer',
      osdOffNote: 'With "Island indicators" off, Caps Lock, Num Lock, volume, brightness and media keys go back to the Windows pop-up. Charger, audio output, camera/microphone and devices follow their own switches.',
    },
    es: {
      settings: 'Configuración', minimize: 'Minimizar', theme: 'Tema', language: 'Idioma',
      system: 'Sistema', dark: 'Oscuro', light: 'Claro',
      autostart: 'Iniciar con Windows', lite: 'Modo ligero', liteHint: 'Sin vidrio ni animaciones; usa menos memoria',
      apps: 'Aplicaciones', empty: 'Ninguna app está reproduciendo audio',
      master: 'Volumen general', mic: 'Micrófono', systemSounds: 'Sonidos del sistema',
      mute: 'Silenciar', unmute: 'Activar sonido', micMute: 'Silenciar micrófono', micUnmute: 'Activar micrófono',
      micPick: 'Elegir micrófono', outPick: 'Elegir salida de audio', outLabel: 'Salida', mixerSub: 'Mezclador', site: 'Sitio de Volum', feedback: 'Sugerencias y errores',
      hotkey: 'Atajo para abrir', hotkeyHint: 'Abre el mezclador incluso en pleno juego', hotkeyPress: 'Pulsa las teclas…',
      hotkeyRecordHint: 'Esc cancela · Retroceso desactiva', hotkeyNeedMod: 'Usa Ctrl o Alt',
      hotkeyBusy: 'En uso por otra app', hotkeyOff: 'Desactivado',
      kbLock: 'Bloquear teclado para limpiar',
      newsEyebrow: 'Versión', newsTitle: 'Novedades', newsOk: '¡Entendido!', newsNext: 'Siguiente', newsGo: '¡Vamos!',
      newsAgain: 'Novedades', waterReminder: 'Recordatorio de agua', waterHint: 'Te avisa cada tanto y cuenta lo que bebes',
      waterGoal: 'Meta diaria', waterEvery: 'Recordar cada', waterCup: 'Tamaño del vaso', water: 'Agua hoy',
      waterOf: '{0} de {1}', waterDone: '¡Meta cumplida! {0}', waterGoalHit: '¡Meta cumplida!', waterMinus: 'Quitar un vaso',
      pageGeneral: 'General', pageShortcut: 'Atajo', pageWater: 'Agua', pageAbout: 'Acerca de',
      shortcutHint: 'Haz clic en el botón y pulsa las teclas que quieras. Funciona sobre juegos en ventana o en pantalla completa sin bordes.',
      waterToday: 'Hoy: {0}', aboutVersion: 'Versión {0}', updCheck: 'Buscar actualización', updChecking: 'Buscando…', updLatest: 'Ya tienes la versión más nueva', updReady: 'La versión {0} está lista para instalar', updReadyStore: 'Hay una versión nueva en Microsoft Store', updApply: 'Reiniciar y actualizar', updApplyStore: 'Actualizar', updError: 'No se pudo comprobar ahora. ¿Estás sin internet?', updDev: 'Copia de prueba: no se actualiza sola', updApplying: 'Actualizando…',
      aboutText: 'Un mezclador de volumen ligero para Windows, hecho por Esdras. Gratis y de código abierto.',
      supportTitle: 'Apoyar a Volum ♥', supportText: 'Volum es gratis y seguirá siendo gratis. Si te ayuda, cualquier monto hace la diferencia.',
      supportPix: 'Copiar código Pix', supportCopied: '¡Copiado!', supportKofi: 'Apoyar en Ko-fi',
      supportPixHint: 'Ahora, en la app de tu banco: Pix → Pix Copia e Cola, pega el código y elige el monto.',
      supportQrHint: 'Abre la app de tu banco, ve a Pix → Pagar con QR Code y apunta la cámara. Tú eliges el monto.',
      github: 'Código en GitHub',
      pageIsland: 'Isla', islandToggle: 'Mostrar la isla arriba de la pantalla',
      pageThemes: 'Temas', themesHint: 'Cambian el aspecto de la isla y del mezclador. Más temas pronto.', skinDefault: 'Predeterminado', skinChristmas: 'Navidad', skinSnowy: 'Noche de nieve', skinCandy: 'Bastón de caramelo', skinSleigh: 'Trineo', skinGlass: 'Cristal', skinMiami: 'Miami', skinSunset: 'Atardecer', skinGroupClassic: 'Clásicos', skinGroupSummer: 'Verano Vice', skinGroupWinter: 'Invierno', skinFree: 'Gratis', surveyTitle: '¿Qué te parecen los temas?', surveyText: 'Cuéntanos qué te gustó, qué cambiarías y qué quieres ver. Son 2 minutos.', surveyBtn: 'Dar mi opinión',
      pageSupport: 'Apoyar', pageFocus: 'Enfoque', needsIsland: 'Esto aparece en la isla: activa la isla en Configuración → Isla.', calField: 'Dirección de la agenda (iCal)', wxField: 'Tu ciudad',
      islandHint: 'Pasa el mouse para ver lo que suena y el agua; los avisos de Volum aparecen ahí',
      islandStyle: 'Forma', islandNotch: 'Pegada arriba', islandFloat: 'Flotante',
      privMic: 'Micrófono', privCam: 'Cámara',
      appNotesToggle: 'Notificaciones de las apps', appNotesHint: 'WhatsApp, Discord, correo... aparecen en la isla. Activa "No molestar" de Windows para que aparezcan solo aquí',
      appNotesStoreOnly: 'Solo en la versión de Microsoft Store: Windows lo exige para dejar que una app lea las notificaciones', appNotesAsking: 'Confirma el permiso en la ventana de Windows...', appNotesDenied: 'Windows no dio el permiso. Actívalo en Configuración de Windows → Privacidad → Notificaciones',
      calTitle: 'Agenda', calHint: 'Pega la dirección iCal (.ics) de tu agenda. En Google Calendar: Configuración → tu calendario → "Dirección secreta en formato iCal". La isla avisa 10 min antes de cada evento',
      calSave: 'Guardar', calLoading: 'Leyendo la agenda...', calOk: '¡Listo! {0} evento(s) hoy y mañana', calError: 'No pude abrir esa dirección. Revisa que esté completa', calNotIcs: 'Esa dirección no es de una agenda iCal (.ics)', calHttps: 'Usa una dirección que empiece con https:// (la de la agenda es secreta y debe ir protegida)',
      tabTodo: 'Tareas', todoEmpty: 'Nada pendiente. ¡Anota algo!', todoCount: '{0} de {1} hechas', todoAdd: 'Nueva tarea', todoPlaceholder: 'Escribe y pulsa Enter', todoClear: 'Borrar hechas', todoDelete: 'Borrar', todoCheck: 'Marcar como hecha', todoPending: '{0} tareas pendientes', todoOn: 'Lista de tareas', todoOnHint: 'Una página en la isla para anotar tareas rápidas y tacharlas', newsSoon: 'Próximamente', newsBeta: 'Beta', langAuto: 'Automático (idioma de Windows)', devDiag: 'Copiar diagnóstico', devDiagHint: '¿Tu dispositivo inalámbrico no aparece? Copia el diagnóstico y envíalo por el globo de sugerencias para que agreguemos su marca', devDiagBusy: 'Buscando dispositivos…', devDiagDone: '¡Copiado! Pégalo en tu mensaje de sugerencia.', devDiagFail: 'No se pudo copiar. Inténtalo de nuevo.', devicesOn: 'Batería de los dispositivos', devicesOnHint: 'Auriculares, ratón, teclado y altavoz inalámbricos: la batería en una página de la isla y un aviso cuando esté baja', tabDevices: 'Dispositivos', devCount1: '1 conectado', devCountN: '{0} conectados', devUnsupported: 'Batería aún no compatible', islandAgenda: 'Agenda', agendaEmpty: 'Nada en la agenda hoy', agendaAllDay: 'Todo el día', agendaTomorrow: 'Mañana', agendaNow: 'Ahora',
      wxTitle: 'Clima', wxHint: 'Escribe tu ciudad para ver el clima y las próximas horas en la isla. Si hay otra con el mismo nombre, agrega la provincia o el país (ej.: Córdoba, Argentina). Déjalo vacío para desactivarlo', wxPlaceholder: 'Ej.: Madrid',
      wxLoading: 'Buscando la ciudad...', wxOk: '¡Listo! {0}', wxNotFound: 'No encontré esa ciudad. Revisa el nombre', wxError: 'No pude obtener el clima ahora. Revisa la conexión',
      islandWeather: 'Clima', wxMax: 'Máx.', wxMin: 'Mín.', wxNow: 'Ahora', islandVolume: 'Volumen', islandClose: 'Cerrar', islandNextMon: 'Cambiar de monitor ({0} de {1})', islandMute: 'Silenciar', islandUnmute: 'Activar sonido', tabMedia: 'Música', tabFocus: 'Foco', tabWater: 'Agua', tabAgenda: 'Agenda', tabWeather: 'Clima',
      wxShowLabel: 'En la isla cerrada', wxShowBoth: 'Icono y temperatura', wxShowIcon: 'Solo el icono', wxShowOff: 'Nada', wxUnitLabel: 'Unidad', wxUnitAuto: 'Automática',
      wx_clear: 'Despejado', wx_mostly: 'Casi despejado', wx_partly: 'Parcialmente nublado', wx_cloudy: 'Nublado', wx_fog: 'Niebla', wx_drizzle: 'Llovizna', wx_rain: 'Lluvia', wx_snow: 'Nieve', wx_storm: 'Tormenta',
      islandNote: 'Con juegos y videos en pantalla completa, la isla se esconde (o pasa al otro monitor). Activada, Volum usa un poco más de memoria.',
      islandNothing: 'No suena nada', islandPrev: 'Anterior', islandPlay: 'Reproducir / pausar', islandNext: 'Siguiente',
      focus: 'Enfoque', focusShort: 'Descanso', focusLong: 'Descanso largo', focusPaused: 'en pausa', focusReady: 'Pomodoro',
      focusReadyText: '{0} min de enfoque', focusCycle: 'Enfoque {0} de {1}', focusStart: 'Empezar', focusPause: 'Pausar',
      focusResume: 'Seguir', focusSkip: 'Saltar', focusStop: 'Detener',
      pomoToggle: 'Pomodoro en la isla', pomoHint: 'Enfoque y descansos con la cuenta en la isla', pomoFocus: 'Enfoque', pomoShort: 'Descanso corto',
      pomoLong: 'Descanso largo', pomoEvery: 'Descanso largo cada', pomoEveryUnit: 'enfoques',
      standToggle: 'Recordatorio para levantarse', standHint: 'Avisa en la isla después de un rato sentado; se reinicia al bloquear la pantalla',
      standEvery: 'Avisar después de', standTest: 'Probar aviso de levantarse',
      focusNeedsIsland: 'El Pomodoro y el recordatorio para levantarse funcionan con la isla activada.',
      pomoSound: 'Sonido al terminar', snd_chime: 'Campanita', snd_drops: 'Gotitas', snd_bell: 'Campana', snd_none: 'Sin sonido',
      osdToggle: 'Indicadores en la isla', osdHint: 'El volumen, la música, el brillo, Bloq Mayús, Bloq Num y el micrófono silenciado aparecen en la isla, en lugar de los avisos de Windows',
      autoHide: 'Ocultar cuando no se use', autoHideHint: 'Ideal para pantallas OLED: la isla se oculta después de un rato y vuelve cuando pasas el mouse por su lugar. Los avisos siguen apareciendo', autoHideAfter: 'Ocultar después de',
      islandMonitor: 'Monitor', monitorPrimary: 'Principal', monitorOther: 'Otro monitor', monitorN: 'Monitor {0}',
      islandPos: 'Posición', posLeft: 'Izquierda', posCenter: 'Centro', posRight: 'Derecha', posTop: 'Arriba', posBottom: 'Abajo',
      posBottomNote: 'Abajo, la isla queda justo encima de la barra de tareas y usa la forma flotante',
      islandTuckLine: 'Dejar una rayita arriba', islandTuckLineHint: 'En lugar de desaparecer del todo, la isla se vuelve una rayita que solo se abre al dejar el ratón encima 3 segundos. Pasar el ratón por las pestañas no abre nada', islandTuck: 'Apartarse de las apps', islandTuckHint: 'Cuando una ventana llega a la parte superior de la pantalla (navegador, Figma...), la isla se oculta para no tapar pestañas y menús. Desactivado, siempre queda visible',
      otherScreen: 'Otro monitor en pantalla completa', otherScreenHint: 'Con un juego o video en pantalla completa en el monitor principal, la isla pasa al otro monitor',
      waterTest: 'Probar aviso', waterSound: 'Reproducir sonido',
      // 0.11.0: ilha (quando mostrar, abrir, avisos por tipo, visual), ícone da bandeja e linhas do mixer
      showLabel: 'Cuándo mostrar la isla', showAlways: 'Siempre',
      showAlwaysHint: 'Se queda arriba todo el tiempo. Para que nunca se aparte de las ventanas, desactiva "Apartarse de las apps" más abajo', showIdle: 'Ocultar cuando esté quieta',
      showIdleHint: 'Se oculta tras un rato sin uso y vuelve cuando pasas el ratón por su lugar. Ideal para pantallas OLED', showEvents: 'Solo con avisos',
      showEventsHint: 'Se queda oculta y solo aparece con un aviso, una canción nueva o una tecla multimedia; luego se oculta', showEventsAfter: 'Ocultar tras el aviso', openLabel: 'Abrir la isla',
      openHover: 'Pasar el ratón', openClick: 'Hacer clic', openClickHint: 'Haz clic en la isla cerrada para abrirla. Se cierra cuando el ratón sale', hoverWait: 'Esperar antes de abrir',
      hoverNow: 'Al instante', islandHotkey: 'Atajo de la isla', islandHotkeyHint: 'Abre y cierra la isla desde cualquier lugar, aunque esté oculta',
      islandHotkeySame: 'Ese ya es el atajo del mezclador', osdGroup: 'Avisos en la isla', osdkCaps: 'Bloq Mayús', osdkNum: 'Bloq Num', osdkVolume: 'Volumen', osdkBright: 'Brillo',
      osdkMedia: 'Teclas multimedia', osdkCharger: 'Cargador', osdkAudioOut: 'Salida de audio', osdkPrivacy: 'Cámara y micrófono', osdkDevices: 'Dispositivos inalámbricos',
      scrollSound: 'Sonido al cambiar el volumen en la isla', scrollSoundHint: 'Un tic por cada paso de la rueda del ratón sobre la isla', lookLabel: 'Aspecto de la isla',
      hideWave: 'Ocultar la onda de sonido', hideBattery: 'Ocultar la batería del portátil', hideClockPlaying: 'Ocultar la hora cuando suena música',
      hideClockHint: 'Con música sonando, la isla cerrada muestra la canción y el artista en lugar de la hora',
      rateTitle: '¿Te gusta Volum?', rateText: 'Una reseña en Microsoft Store ayuda a mucha gente a encontrar Volum. ¡Y cuéntanos qué te parece la nueva interfaz!',
      rateStore: 'Calificar en la Store', rateFeedback: 'Dar mi opinión', rateLater: 'Ahora no',
      tabAi: 'IA', aiDay: 'Hoy', aiWeek: 'Semana', aiMonth: 'Mes', aiYear: 'Año', aiSub1: '{0} · 1 IA', aiSubN: '{0} · {1} IA', aiNone: 'Nada por aquí todavía', aiEmpty: 'Usa una IA y el tiempo aparece aquí', aiTokens: '{0} tokens', aiPinThis: 'Fijar en la isla cerrada', aiUnpin: 'Quitar de la isla cerrada', aiAll: 'Todas las IA',
      aiOn: 'Uso de las IA', aiOnHint: 'Cuánto tiempo pasas en Claude, ChatGPT, Gemini, Grok y otras, en la app o en el navegador. Se queda solo en este PC', aiPinLabel: 'En la isla cerrada', aiPinNone: 'Nada', aiPinTop: 'La más usada', aiPinAll: 'Todas sumadas', aiPinnedOne: 'Fijada desde la isla: {0}', aiTokensOn: 'Tokens de Claude Code y Codex', aiTokensHint: 'Lee los registros de esas herramientas en este PC (solo los números, nunca las conversaciones)', aiBubble: 'Burbuja con tiempo y tokens', aiBubbleHint: 'Junto a la isla cerrada, como la del Pomodoro; en la isla queda solo el icono', aiPrivacy: 'Volum solo ve qué ventana está al frente y el nombre de la pestaña; nunca lee lo que escribes. Haz clic en una IA en la isla para fijarla.', aiAppsLabel: 'Qué IA contar', aiAppsHint: 'Cada IA se activa sola cuando Volum la encuentra en el PC o la usas por primera vez. Desactiva las que no quieras contar', aiFound: 'En este PC', aiNotFound: 'No encontrada', agendaToday: 'Hoy', agendaNothing: 'Nada programado', tabSys: 'Sistema', sysTemp: 'Temp.', sysDisk: 'Disco {0}', sysOn: 'Sistema', sysOnHint: 'Procesador, tarjeta gráfica, memoria, disco, temperatura e internet en una página de la isla. Haz clic en un número para fijarlo en la isla cerrada', sysPinNet: 'Internet', tabAlarm: 'Alarmas', alarmNew: 'Nueva alarma', alarmOnce: 'Una vez', alarmDaily: 'Todos los días', alarmWeekdays: 'Lun a vie', alarmWeekend: 'Fines de semana', alarmNextIn: 'próxima en {0}', alarmTitle: 'Alarma', alarmEmpty: 'No hay alarmas. Toca + para crear una', alarmToggle: 'Alarmas en la isla', alarmHint: 'Suena por la isla a la hora fijada, con sonido hasta que la detengas. El PC debe estar encendido', alarmSound: 'Sonido', alarmSoundBell: 'Timbre', alarmSoundChime: 'Campanita', alarmSoundDrops: 'Gotas', alarmSnoozeLabel: 'Posponer', alarmNamePh: 'Nombre (opcional)', alarmDelete: 'Borrar', alarmTest: 'Probar alarma', alarmOnceHint: 'Sin día marcado, suena una sola vez',
      coverArt: 'Portada ocupando la isla', coverArtHint: 'Con música sonando, la portada se vuelve el fondo de la isla abierta',
      coverBurn: 'Portada que se quema al cambiar de canción', coverBurnHint: 'En la isla abierta, la portada nueva aparece quemando la anterior, como papel en llamas',
      navIcons: 'Páginas con iconos', navIconsHint: 'En la isla abierta, iconos en lugar de puntos para ver y elegir la página', hideFor10: 'Ocultar 10 s', trayIcon: 'Icono de la bandeja', trayDefault: 'Original', trayMascot: 'Mascota',
      traySpeaker: 'Altavoz', pageMixer: 'Mezclador', mixerReorder: 'Orden de las filas',
      mixerReorderHint: 'En el mezclador, arrastra el icono de una fila hacia arriba o abajo. Para ocultar una fila, haz clic derecho en ella', mixerReset: 'Restaurar orden',
      mixerHidden: 'Filas ocultas', mixerNoneHidden: 'Ninguna fila oculta', mixerShow: 'Mostrar', rowHide: 'Ocultar del mezclador', rowDragHint: 'Arrastra para reordenar · clic derecho para ocultar',
      osdOffNote: 'Con "Indicadores en la isla" desactivado, Bloq Mayús, Bloq Num, volumen, brillo y teclas multimedia vuelven al aviso de Windows. Cargador, salida de audio, cámara/micrófono y dispositivos siguen sus propios interruptores.',
      rowHiddenSettings: 'Para mostrarla de nuevo: Configuración → Mezclador',
    },
  };

  /* Idiomas do app. pt, en e es ficam aqui; os outros vêm do langs.js (carregado depois deste arquivo).
     Texto que faltar num idioma sai em inglês (o português só vale para o próprio português).
     Os nomes ficam sempre no próprio idioma. "auto" = o idioma do Windows (quem decide é o C#). */
  const LANGS = [
    ['pt', 'Português'], ['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['fr', 'Français'],
    ['it', 'Italiano'], ['tr', 'Türkçe'], ['pl', 'Polski'], ['id', 'Bahasa Indonesia'], ['vi', 'Tiếng Việt'],
    ['ru', 'Русский'], ['ar', 'العربية'], ['ja', '日本語'], ['ko', '한국어'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'],
  ];
  const RTL = new Set(['ar']);
  // A Sora só tem o latim básico: nos outros idiomas o texto sai na fonte do Windows (classe no <html>)
  const SORA_LANGS = new Set(['pt', 'en', 'es', 'de', 'fr', 'it', 'id']);
  const t = (lang, key) => (I18N[lang] && I18N[lang][key]) || (lang === 'pt' ? null : I18N.en[key]) || I18N.pt[key] || key;
  const langTag = (lang) => ({ pt: 'pt-BR' }[lang] || (I18N[lang] ? lang : 'pt-BR'));
  // Junta idiomas (langs.js): { de: { chave: 'texto', ... }, ... }
  function addLangs(map) { for (const [k, v] of Object.entries(map)) I18N[k] = Object.assign(I18N[k] || {}, v); }
  /* Janela de configurações, desenho "C" (dez/2026): textos novos em pt/en/es (os outros 13 idiomas no langs.js) */
  addLangs({
    "pt": {
      "wsMixer": "Abrir o mixer",
      "wsIsland": "Abrir a ilha",
      "search": "Buscar",
      "searchPh": "O que você quer ajustar?",
      "searchNothing": "Nada com esse nome.",
      "navSettings": "Ajustes",
      "navFeatures": "Recursos",
      "pageWellbeing": "Bem-estar",
      "pageConnections": "Conexões",
      "pageAppearance": "Aparência",
      "pageSupportFull": "Apoiar o Volum",
      "tabPlace": "Lugar",
      "tabBehavior": "Comportamento",
      "tabAlerts": "Avisos",
      "tabLook": "Visual",
      "tabPages": "Páginas",
      "pomoTitle": "Pomodoro",
      "standShort": "Levantar",
      "subGeneral": "Idioma, início com o Windows e atalhos",
      "subMixer": "A ordem, o volume e as linhas que aparecem no mixer",
      "subWellbeing": "{0} de 3 lembretes ligados",
      "subConnections": "{0} de 3 conectados",
      "spotOnLabel": "Recursos ligados agora",
      "spotOfN": "de {0} recursos",
      "offOne": "{0} desligado",
      "offN": "{0} desligados",
      "statFocus": "Foco hoje",
      "statCycles": "ciclos",
      "phaseFocus": "focando, faltam {0} min",
      "phaseBreak": "pausa, faltam {0} min",
      "phaseIdle": "próximo: {0} min",
      "upToDate": "em dia",
      "updNew": "versão nova",
      "shortcutsTitle": "Atalhos",
      "collapseMenu": "Recolher o menu",
      "expandMenu": "Abrir o menu",
      "pvLabel": "Prévia ao vivo",
      "pvClosed": "Fechada",
      "pvOpen": "Aberta",
      "pvSum": "{0} · {1}",
      "pvHintHover": "Passe o mouse na ilha para abrir.",
      "pvHintClick": "Clique na ilha para abrir.",
      "pvHintTuck": "Passe o mouse na janela: ela encosta no topo e a ilha sai da frente.",
      "islandOffTitle": "A ilha está desligada",
      "turnOn": "Ligar",
      "posVLabel": "Altura",
      "lookToThemes": "Cores e enfeites da ilha ficam em",
      "pagesIntro": "O que aparece quando a ilha abre. As de Bem-estar e Conexões se ajustam lá.",
      "mixerNow": "Volume geral agora",
      "mixerWithSound": "{0} apps com som",
      "mixerHiddenN": "{0} ocultas",
      "mixerLoading": "Lendo o volume dos apps…",
      "mixerBarsHint": "Arraste a barra para mudar o volume e o ícone para mudar a ordem. Clique no % para silenciar; botão direito esconde a linha.",
      "barMuted": "mudo",
      "barMute": "Silenciar",
      "barUnmute": "Tirar do mudo",
      "rowHidden": "Linha escondida",
      "moreOptions": "Mais opções",
      "waterPct": "{0}% da meta de {1}",
      "waterPctShort": "{0}% da meta",
      "waterCups": "{0} copos",
      "waterNext": "próximo lembrete em {0} min",
      "waterOnShort": "lembrete ligado",
      "waterOff": "lembrete desligado",
      "spotConnLabel": "Conectados",
      "ofN": "de {0}",
      "connConnected": "Conectada",
      "connOn": "Ligado",
      "connOff": "Desligado",
      "devicesN": "{0} aparelhos",
      "calShort": "Seus próximos compromissos na ilha, com aviso 10 min antes",
      "calHow": "Onde acho esse endereço?",
      "allThemes": "Todos os temas",
      "density": "Densidade",
      "viewCards": "Cartões",
      "viewList": "Lista",
      "themeActive": "Ativo: {0}",
      "supportHead": "Gostou do Volum?",
      "supportFree": "Grátis para sempre",
      "supportBig": "Um café ajuda a manter",
      "otherWays": "Outras formas de ajudar",
      "waySuggest": "Sugerir algo",
      "wayRate": "Avaliar na Store",
      "wayShare": "Indicar a alguém",
      "spotVersion": "Versão instalada",
      "spotVersionSub": "Grátis, sem anúncio, feito por uma pessoa"
    },
    "en": {
      "wsMixer": "Open the mixer",
      "wsIsland": "Open the island",
      "search": "Search",
      "searchPh": "What do you want to change?",
      "searchNothing": "Nothing with that name.",
      "navSettings": "Settings",
      "navFeatures": "Features",
      "pageWellbeing": "Wellbeing",
      "pageConnections": "Connections",
      "pageAppearance": "Appearance",
      "pageSupportFull": "Support Volum",
      "tabPlace": "Placement",
      "tabBehavior": "Behavior",
      "tabAlerts": "Alerts",
      "tabLook": "Look",
      "tabPages": "Pages",
      "pomoTitle": "Pomodoro",
      "standShort": "Stand up",
      "subGeneral": "Language, startup and shortcuts",
      "subMixer": "The order, volume and rows shown in the mixer",
      "subWellbeing": "{0} of 3 reminders on",
      "subConnections": "{0} of 3 connected",
      "spotOnLabel": "Features on right now",
      "spotOfN": "of {0} features",
      "offOne": "{0} off",
      "offN": "{0} off",
      "statFocus": "Focus today",
      "statCycles": "cycles",
      "phaseFocus": "focusing, {0} min left",
      "phaseBreak": "break, {0} min left",
      "phaseIdle": "next: {0} min",
      "upToDate": "up to date",
      "updNew": "new version",
      "shortcutsTitle": "Shortcuts",
      "collapseMenu": "Collapse menu",
      "expandMenu": "Expand menu",
      "pvLabel": "Live preview",
      "pvClosed": "Closed",
      "pvOpen": "Open",
      "pvSum": "{0} · {1}",
      "pvHintHover": "Hover the island to open it.",
      "pvHintClick": "Click the island to open it.",
      "pvHintTuck": "Hover the window: it reaches the top and the island gets out of the way.",
      "islandOffTitle": "The island is off",
      "turnOn": "Turn on",
      "posVLabel": "Vertical",
      "lookToThemes": "Island colors and decorations are in",
      "pagesIntro": "What shows up when the island opens. Wellbeing and Connections pages are set up there.",
      "mixerNow": "Master volume now",
      "mixerWithSound": "{0} apps playing",
      "mixerHiddenN": "{0} hidden",
      "mixerLoading": "Reading app volumes…",
      "mixerBarsHint": "Drag a bar to change the volume and the icon to reorder. Click the % to mute; right-click hides the row.",
      "barMuted": "muted",
      "barMute": "Mute",
      "barUnmute": "Unmute",
      "rowHidden": "Row hidden",
      "moreOptions": "More options",
      "waterPct": "{0}% of the {1} goal",
      "waterPctShort": "{0}% of goal",
      "waterCups": "{0} glasses",
      "waterNext": "next reminder in {0} min",
      "waterOnShort": "reminder on",
      "waterOff": "reminder off",
      "spotConnLabel": "Connected",
      "ofN": "of {0}",
      "connConnected": "Connected",
      "connOn": "On",
      "connOff": "Off",
      "devicesN": "{0} devices",
      "calShort": "Your next events on the island, with a heads-up 10 min before",
      "calHow": "Where do I find this address?",
      "allThemes": "All themes",
      "density": "Density",
      "viewCards": "Cards",
      "viewList": "List",
      "themeActive": "Active: {0}",
      "supportHead": "Enjoying Volum?",
      "supportFree": "Free forever",
      "supportBig": "A coffee helps keep it going",
      "otherWays": "Other ways to help",
      "waySuggest": "Suggest something",
      "wayRate": "Rate on the Store",
      "wayShare": "Tell a friend",
      "spotVersion": "Installed version",
      "spotVersionSub": "Free, no ads, made by one person"
    },
    "es": {
      "wsMixer": "Abrir el mezclador",
      "wsIsland": "Abrir la isla",
      "search": "Buscar",
      "searchPh": "¿Qué quieres ajustar?",
      "searchNothing": "Nada con ese nombre.",
      "navSettings": "Ajustes",
      "navFeatures": "Funciones",
      "pageWellbeing": "Bienestar",
      "pageConnections": "Conexiones",
      "pageAppearance": "Apariencia",
      "pageSupportFull": "Apoyar a Volum",
      "tabPlace": "Ubicación",
      "tabBehavior": "Comportamiento",
      "tabAlerts": "Avisos",
      "tabLook": "Aspecto",
      "tabPages": "Páginas",
      "pomoTitle": "Pomodoro",
      "standShort": "Levantarse",
      "subGeneral": "Idioma, inicio con Windows y atajos",
      "subMixer": "El orden, el volumen y las filas del mezclador",
      "subWellbeing": "{0} de 3 recordatorios activos",
      "subConnections": "{0} de 3 conectados",
      "spotOnLabel": "Funciones activas ahora",
      "spotOfN": "de {0} funciones",
      "offOne": "{0} desactivada",
      "offN": "{0} desactivadas",
      "statFocus": "Enfoque hoy",
      "statCycles": "ciclos",
      "phaseFocus": "enfocando, faltan {0} min",
      "phaseBreak": "pausa, faltan {0} min",
      "phaseIdle": "siguiente: {0} min",
      "upToDate": "al día",
      "updNew": "versión nueva",
      "shortcutsTitle": "Atajos",
      "collapseMenu": "Contraer el menú",
      "expandMenu": "Expandir el menú",
      "pvLabel": "Vista previa",
      "pvClosed": "Cerrada",
      "pvOpen": "Abierta",
      "pvSum": "{0} · {1}",
      "pvHintHover": "Pasa el ratón por la isla para abrirla.",
      "pvHintClick": "Haz clic en la isla para abrirla.",
      "pvHintTuck": "Pasa el ratón por la ventana: llega arriba y la isla se aparta.",
      "islandOffTitle": "La isla está desactivada",
      "turnOn": "Activar",
      "posVLabel": "Altura",
      "lookToThemes": "Los colores y adornos de la isla están en",
      "pagesIntro": "Lo que aparece al abrir la isla. Las de Bienestar y Conexiones se ajustan allí.",
      "mixerNow": "Volumen general ahora",
      "mixerWithSound": "{0} apps con sonido",
      "mixerHiddenN": "{0} ocultas",
      "mixerLoading": "Leyendo el volumen de las apps…",
      "mixerBarsHint": "Arrastra la barra para cambiar el volumen y el icono para reordenar. Haz clic en el % para silenciar; clic derecho oculta la fila.",
      "barMuted": "silencio",
      "barMute": "Silenciar",
      "barUnmute": "Activar sonido",
      "rowHidden": "Fila oculta",
      "moreOptions": "Más opciones",
      "waterPct": "{0}% de la meta de {1}",
      "waterPctShort": "{0}% de la meta",
      "waterCups": "{0} vasos",
      "waterNext": "próximo recordatorio en {0} min",
      "waterOnShort": "recordatorio activo",
      "waterOff": "recordatorio desactivado",
      "spotConnLabel": "Conectados",
      "ofN": "de {0}",
      "connConnected": "Conectada",
      "connOn": "Activado",
      "connOff": "Desactivado",
      "devicesN": "{0} dispositivos",
      "calShort": "Tus próximos eventos en la isla, con aviso 10 min antes",
      "calHow": "¿Dónde encuentro esta dirección?",
      "allThemes": "Todos los temas",
      "density": "Densidad",
      "viewCards": "Tarjetas",
      "viewList": "Lista",
      "themeActive": "Activo: {0}",
      "supportHead": "¿Te gusta Volum?",
      "supportFree": "Gratis para siempre",
      "supportBig": "Un café ayuda a mantenerlo",
      "otherWays": "Otras formas de ayudar",
      "waySuggest": "Sugerir algo",
      "wayRate": "Calificar en la Store",
      "wayShare": "Recomendar a alguien",
      "spotVersion": "Versión instalada",
      "spotVersionSub": "Gratis, sin anuncios, hecho por una persona"
    }
  });
  // Novidades traduzidas: { versão, de: [[título, texto], ...] } na ordem do NEWS.items. Versão diferente = ignora (sai em inglês)
  const NEWS_TR = {};
  function addNews(version, map) { if (version === NEWS.version) Object.assign(NEWS_TR, map); }
  const newsText = (item, i, lang) => item[lang] || (NEWS_TR[lang] && NEWS_TR[lang][i]) || item.en || item.pt;

  // Troca os textos marcados com data-i18n / data-i18n-title / data-i18n-aria
  function applyI18n(lang) {
    const root = document.documentElement;
    root.lang = langTag(lang);
    // Árabe: o layout continua o mesmo (a janela, os sliders e a ilha foram pensados assim); cada texto corre da
    // direita para a esquerda e se alinha pelo próprio sentido (unicode-bidi: plaintext, classe rtl-text no CSS)
    root.dir = 'ltr';
    root.classList.toggle('rtl-text', RTL.has(lang));
    root.classList.toggle('sys-font', !SORA_LANGS.has(lang));
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(lang, el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(lang, el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(lang, el.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(lang, el.dataset.i18nAria)); });
  }

  /* ---------------- Novidades ----------------
     Aparecem no popup do mixer (uma vez, depois de atualizar) e na página "Sobre" das configurações.
     Para a próxima versão: troque "version" e os itens (nos 3 idiomas). O ícone é uma chave de NEWS_ICONS. */
  const NEWS = {
    version: '0.13.0',
    // 0.12.0 (capa queimando, correções do Franklin) e anteriores: ver o histórico do git
    items: [
      { icon: 'sparkle', art: 'ai',
        pt: ['Uso das IAs', 'Veja quanto tempo você passa em cada IA, no app ou no navegador, e os tokens do Claude Code. Fixe na ilha ou ligue uma bolha ao lado dela. Tudo fica só no seu PC.'],
        en: ['AI usage', 'See how much time you spend on each AI, in the app or the browser, plus Claude Code tokens. Pin it to the island or turn on a bubble next to it. Everything stays on your PC.'],
        es: ['Uso de las IA', 'Mira cuánto tiempo pasas en cada IA, en la app o en el navegador, y los tokens de Claude Code. Fíjalo en la isla o activa una burbuja a su lado. Todo se queda en tu PC.'] },
      { icon: 'gauge', art: 'sys',
        pt: ['Página Sistema', 'Processador, placa de vídeo, memória, disco e internet numa página da ilha. Clique num número para fixá-lo na ilha fechada. Só mede enquanto você está olhando.'],
        en: ['System page', 'Processor, graphics card, memory, disk and internet on an island page. Click a number to pin it to the closed island. It only measures while you’re looking.'],
        es: ['Página Sistema', 'Procesador, tarjeta gráfica, memoria, disco e internet en una página de la isla. Haz clic en un número para fijarlo en la isla cerrada. Solo mide mientras la miras.'] },
      { icon: 'alarm', art: 'alarm',
        pt: ['Alarmes', 'Crie quantos quiser, escolha os dias da semana e o som. Na hora marcada, a ilha toca com Parar e Soneca.'],
        en: ['Alarms', 'Create as many as you want and pick the weekdays and the sound. At the set time, the island rings with Stop and Snooze.'],
        es: ['Alarmas', 'Crea todas las que quieras y elige los días de la semana y el sonido. A la hora fijada, la isla suena con Detener y Posponer.'] },
      { icon: 'calendar', art: 'month',
        pt: ['Agenda com o mês', 'A página da agenda mostra o mês inteiro, mesmo sem conectar uma agenda. Com o link do Google ou do Outlook, os seus compromissos aparecem junto.'],
        en: ['Agenda with the month', 'The agenda page shows the whole month, even without connecting a calendar. With your Google or Outlook link, your events show up too.'],
        es: ['Agenda con el mes', 'La página de la agenda muestra el mes entero, incluso sin conectar una agenda. Con el enlace de Google u Outlook, tus eventos también aparecen.'] },
      { icon: 'bolt', art: 'settings',
        pt: ['Mais leve e rápido', 'As configurações abrem na hora e a ilha gasta menos processador e memória. E, a cada atualização, um tour rápido mostra o que tem de novo.'],
        en: ['Lighter and faster', 'Settings open instantly and the island uses less processor and memory. And after each update, a quick tour shows what’s new.'],
        es: ['Más ligero y rápido', 'La configuración se abre al instante y la isla usa menos procesador y memoria. Y en cada actualización, un recorrido rápido muestra lo nuevo.'] },
      // Toda versão (inclusive de correção) termina com o apoio (link 'support' abre Configurações → Apoiar)
      { icon: 'heart', art: 'support', link: 'support',
        pt: ['Apoiar o Volum', 'O Volum é grátis, sem anúncio e feito por uma pessoa só. Se ele te ajuda no dia a dia, qualquer apoio ajuda a continuar. Sem pressão: usar e indicar já vale muito.', 'Apoiar o Volum'],
        en: ['Support Volum', 'Volum is free, has no ads and is made by just one person. If it helps you every day, any support helps keep it going. No pressure: using it and sharing it already means a lot.', 'Support Volum'],
        es: ['Apoya a Volum', 'Volum es gratis, sin anuncios y lo hace una sola persona. Si te ayuda en el día a día, cualquier apoyo ayuda a seguir. Sin presión: usarlo y recomendarlo ya vale mucho.', 'Apoyar a Volum'] },
    ],
  };

  // Ícones de traço em caixa de 24 (os mesmos do mixer e das configurações; classe .ico no style.css)
  const NEWS_ICONS = {
    gauge: '<path d="M4.5 16.5a8 8 0 1 1 15 0"/><path d="M12 14.5l3.5-4"/><circle cx="12" cy="15" r="1.3"/>',
    alarm: '<circle cx="12" cy="13" r="7.2"/><path d="M12 9.6v3.6l2.3 1.4M5.2 3.8 2.8 6.2M18.8 3.8l2.4 2.4"/>',
    monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/><path d="M8.5 7.5h7" stroke-width="2"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.2A9.6 9.6 0 0 1 12 5c5 0 8.5 4.6 9.3 6.2a1.7 1.7 0 0 1 0 1.6 15 15 0 0 1-2.6 3.3M6.5 6.6A15 15 0 0 0 2.7 11.2a1.7 1.7 0 0 0 0 1.6C3.5 14.4 7 19 12 19a9 9 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    speaker: '<path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5l4.5 4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    weather: '<path d="M8 2.8v1.4M3.3 4.7l1 1M1.8 9.3h1.4M12.7 4.7l-1 1"/><path d="M4.7 12a3.6 3.6 0 0 1 6.8-3.9"/><path d="M9 20h8.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.4 13.8 3.1 3.1 0 0 0 9 20z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01" stroke-width="2.2"/><path d="M8.5 14h7"/>',
    bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
    dock: '<rect x="3" y="15" width="18" height="5.5" rx="2"/><path d="M12 3v8M8.5 7.5 12 11l3.5-3.5"/>',
    chat: '<path d="M7 4.5h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5.5L7 21v-3.5a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z"/>',
    drop: '<path d="M12 2.8c3.7 4.3 6.6 8 6.6 11.4a6.6 6.6 0 0 1-13.2 0C5.4 10.8 8.3 7.1 12 2.8z"/>',
    cup: '<path d="M5 4h14l-1.6 15.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z"/><path d="M5.6 9.5h12.8"/>',
    sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    store: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
    fix: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L4 16.8V20h3.2l5.3-5.3a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.8-.8-.8-2.8z"/>',
    walk: '<circle cx="13" cy="4" r="1.8"/><path d="M9 21l3-6 2.5 2.5V21M12 15l-1.5-5 3.5-2 2.5 3 2.5 1M10.5 10l-3 1.5-1 3"/>',
    island: '<rect x="3" y="8" width="18" height="8" rx="4"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="M8.5 12.2l2.4 2.4 4.8-5"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="13.5" width="4.5" height="7" rx="1.8"/><rect x="16" y="13.5" width="4.5" height="7" rx="1.8"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  };

  // Etiqueta "Beta" (função nova ainda em testes): mesmo visual discreto do "Em breve"
  const betaTag = (lang) => { const tag = document.createElement('em'); tag.className = 'news-soon news-beta'; tag.textContent = t(lang, 'newsBeta'); return tag; };

  // Itens da lista de novidades (<li> com ícone, título e texto), no idioma pedido
  // store: a cópia veio da Microsoft Store (aí os itens "githubOnly" não aparecem)
  function newsItems(lang, store = false) {
    return NEWS.items.map((item, i) => [item, i]).filter(([item]) => !(item.githubOnly && store) && !(item.storeOnly && !store)).map(([item, i]) => {
      const [head, text, linkLabel] = newsText(item, i, lang);
      const li = document.createElement('li');
      li.innerHTML = '<div class="news-icon"><svg class="ico" viewBox="0 0 24 24">' + NEWS_ICONS[item.icon] +
        '</svg></div><div><b></b><span></span></div>';
      li.querySelector('b').textContent = head;
      if (item.soon) {
        const tag = document.createElement('em');
        tag.className = 'news-soon';
        tag.textContent = t(lang, 'newsSoon');
        li.querySelector('b').append(' ', tag);
      }
      if (item.beta) li.querySelector('b').append(' ', betaTag(lang));
      li.querySelector('span').textContent = text;
      if (item.link) {   // botão que abre um endereço fixo pelo C# (openSite)
        const btn = document.createElement('button');
        btn.className = 'news-link';
        btn.dataset.site = item.link;
        btn.textContent = linkLabel;
        li.lastElementChild.append(btn);
      }
      return li;
    });
  }

  // Ilustrações animadas das novidades (miniaturas em HTML/CSS; estilos no bloco "Novidades" do style.css)
  const WAVE6 = '<i></i><i></i><i></i><i></i><i></i><i></i>';
  const HELLO = { pt: 'Olá', en: 'Hello', es: 'Hola', de: 'Hallo', fr: 'Bonjour', it: 'Ciao', tr: 'Merhaba', pl: 'Cześć', id: 'Halo',
    vi: 'Xin chào', ru: 'Привет', ar: 'مرحبًا', ja: 'こんにちは', ko: '안녕하세요', 'zh-CN': '你好', 'zh-TW': '您好' };
  const NEWS_ARTS = {
    // 0.13.0 — Uso das IAs: a ilha fechada com o brilho da IA e a bolha saindo de trás dela pela esquerda (tempo e barrinha de tokens)
    ai: '<div class="na-ai"><div class="na-aib"><b>1h 42m</b><s></s></div><div class="na-island na-small"><svg class="na-spark" viewBox="0 0 24 24"><path d="M12 3c.6 4.6 3.4 7.4 8 8-4.6.6-7.4 3.4-8 8-.6-4.6-3.4-7.4-8-8 4.6-.6 7.4-3.4 8-8z" fill="currentColor"/></svg><b>14:30</b></div></div>',
    // 0.13.0 — Sistema: quatro anéis enchendo (o último passa de 65% e fica laranja, como na ilha)
    sys: '<div class="na-sys">' + [['32', 'CPU'], ['41', 'GPU'], ['62', 'RAM'], ['78', '']].map(([p, k], i) =>
      '<span style="--p:' + p + ';--d:' + (i * .15).toFixed(2) + 's"' + (+p >= 65 ? ' class="hot"' : '') + '><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="na-sys-bg"/><circle cx="18" cy="18" r="15" class="na-sys-fg"/></svg><b>' + p + '</b>' +
      (k ? '<em>' + k + '</em>' : '<em><svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="12" r="1.4" fill="currentColor"/></svg></em>') + '</span>').join('') + '</div>',
    // 0.13.0 — Alarmes: sino tremendo, a hora grande e fina e os dias da semana (seg a sex acesos)
    alarm: '<div class="na-alarm"><svg class="na-bell" viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.2"/><path d="M12 9.6v3.6l2.3 1.4M5.2 3.8 2.8 6.2M18.8 3.8l2.4 2.4"/></svg><b>07:30</b>' +
      '<span class="na-days">' + [0, 1, 1, 1, 1, 1, 0].map((on) => '<i' + (on ? ' class="on"' : '') + '></i>').join('') + '</span></div>',
    // 0.13.0 — Agenda com o mês: grade do mês (sem números: vale para todos os idiomas), hoje aceso e a escolha andando pelos dias com compromisso
    month: '<div class="na-month">' + Array.from({ length: 35 }, (_, i) => '<i' + (i === 16 ? ' class="today"' : [9, 19, 23, 30].includes(i) ? ' class="ev"' : i < 2 || i > 32 ? ' class="out"' : '') + '></i>').join('') + '<span class="na-pick"></span></div>',
    hello: (lang) => {
      const order = LANGS.map(([c]) => c);
      const start = Math.max(0, order.indexOf(lang));
      const list = order.slice(start).concat(order.slice(0, start));
      const names = Object.fromEntries(LANGS);
      return '<div class="na-hello" style="--n:' + list.length + '">' + list.map((c, i) =>
        '<span class="na-hi" style="--i:' + i + '" lang="' + langTag(c) + '"' + (RTL.has(c) ? ' dir="rtl"' : '') + '><b>' + HELLO[c] +
        '</b><small>' + names[c] + '</small></span>').join('') + '</div>';
    },
    island: '<div class="na-island"><i class="na-cover"></i><b>14:30</b><span class="na-wave">' + WAVE6 + '</span></div>',
    pomo: '<div class="na-pomo"><div class="na-island na-small"><i class="na-cover"></i><b>14:30</b></div>' +
      '<div class="na-bubble"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="13" class="na-ring-bg"/><circle cx="18" cy="18" r="13" class="na-ring"/></svg>' +
      '<svg class="na-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#efe2e2"/><path d="M12 6.5V12l3.6 2.2" fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round"/></svg></div></div>',
    themes: '<div class="na-themes"><i class="na-t na-xmas"></i><i class="na-t na-snow"></i><i class="na-t na-candy"></i><i class="na-t na-glass"></i></div>',
    glass: '<div class="na-tabs"><span class="na-pill"></span><i></i><i></i><i></i><i></i></div>',
    battery: '<div class="na-island na-bat"><i class="na-cover"></i><svg class="na-ring-bat" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" class="na-bat-bg"/>' +
      '<circle cx="12" cy="12" r="10" class="na-bat-fg"/><path d="M13.2 5.2 7.6 13.1h3.9l-1 5.7 5.7-8h-4z" fill="#3f3f3f"/></svg><b>14:30</b><span class="na-mute">' +
      '<svg viewBox="0 0 24 24"><path d="M3.5 9.2v5.6c0 .6.4 1 1 1h3l4.6 3.9c.6.5 1.4.1 1.4-.7V5c0-.8-.8-1.2-1.4-.7L7.5 8.2h-3c-.6 0-1 .4-1 1z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></div>',
    // Verão Vice: prints de verdade do mixer nos dois temas, alternando devagar (img/news-*.jpg, tirados da página de teste)
    vice: '<div class="na-shots"><img src="img/news-sunset.jpg" alt=""><img src="img/news-miami.jpg" alt=""></div>',
    // Pesquisa: as carinhas de nota da própria pesquisa; o "cursor" passa por elas e escolhe a última
    survey: '<div class="na-rate"><i>😕</i><i>😐</i><i>🙂</i><i>😄</i><i>🤩</i></div>',
    // Tarefas: a lista com a segunda tarefa sendo riscada (barrinhas no lugar do texto: vale para os 3 idiomas)
    todo: '<div class="na-todo"><p><i class="on"></i><b style="width:96px"></b></p><p><i class="tick"></i><b class="strike" style="width:124px"></b></p><p><i></i><b style="width:80px"></b></p></div>',
    // Aparelhos: três anéis de bateria (fone, mouse, teclado) enchendo até a carga de cada um
    devices: '<div class="na-devs">' + [['82', 'M4 15v-3a8 8 0 0 1 16 0v3', '<rect x="3.5" y="13.5" width="4.5" height="7" rx="1.8"/><rect x="16" y="13.5" width="4.5" height="7" rx="1.8"/>'],
      ['55', '', '<rect x="7" y="3" width="10" height="18" rx="5"/>'], ['24', '', '<rect x="2.5" y="7" width="19" height="10" rx="2.5"/>']]
      .map(([p, path, shapes]) => '<span style="--p:' + p + '"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="na-dev-bg"/><circle cx="18" cy="18" r="15" class="na-dev-fg"/></svg>' +
        '<svg class="na-dev-ico" viewBox="0 0 24 24">' + (path ? '<path d="' + path + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' : '') + shapes.replace(/\/>/g, ' fill="currentColor"/>') + '</svg><em>' + p + '%</em></span>').join('') + '</div>',
    fix: '<div class="na-fix"><span class="na-fix-icon"><svg class="ico" viewBox="0 0 24 24">' + NEWS_ICONS.fix + '</svg></span><i></i><i></i><i></i></div>',
    // Sua opinião: conversa entrando balão por balão (barrinhas no lugar do texto: vale para todos os idiomas); o último "digitando"
    voice: '<div class="na-voice"><p class="l"><b style="width:74px"></b></p><p class="r"><b style="width:48px"></b><b style="width:22px"></b></p>' +
      '<p class="l na-typing"><i></i><i></i><i></i></p></div>',
    // 0.11.0 — Cara nova: mini janela de configurações (menu em pílulas com o item aceso andando, cartão branco quente com o número)
    settings: '<div class="na-set"><div class="na-set-nav"><span class="na-set-on"></span><i class="q"></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="na-set-main"><div class="na-set-spot"><b>72</b><i><s></s></i></div><p><i></i><i></i></p></div></div>',
    // 0.11.0 — Mascote na água: o mesmo desenho da página Água da ilha (rosto feliz, bochechas), os copos enchendo e a comemoração
    waterpet: () => {
      const pal = Object.assign({}, M_PAL, { p: '#ffaec4', v: '#7fd4ff', V: '#1e8fe6', w: '#ffffff' });
      const face = pixels(M_FACE, M_PAL) + pixels(M_EYES.happy, pal, 0, 2) + pixels(['......a..a......', '.......aa.......'], pal, 0, 6) + pixels(['.pp..........pp.'], pal, 0, 6);
      const bits = [[-9, -6, 'v'], [9, -7, 'w'], [-12, 0, 'V'], [12, -1, 'p'], [-5, -9, 'w'], [5, -10, 'v'], [-13, -5, 'p'], [13, -5, 'V']];
      return '<div class="na-wpet"><svg class="na-wpet-m" viewBox="-1 -4 18 14">' +
        bits.map(([dx, dy, c], i) => '<rect class="na-wbit" x="7.5" y="3" width="1" height="1" fill="' + pal[c] + '" style="--dx:' + dx + 'px;--dy:' + dy + 'px;--d:' + (i * .03).toFixed(2) + 's"/>').join('') +
        '<g class="na-wpet-b">' + face + '</g></svg><span class="na-cups"><i></i><i></i><i></i><i></i></span></div>';
    },
    // 0.11.0 — Mixer e bandeja: três linhas do mixer; a de baixo é arrastada para o topo e as outras abrem espaço
    rows: '<div class="na-rows">' + [['#fb923c', 52], ['#34d399', 78], ['#818cf8', 96]].map(([c, w], i) =>
      '<p class="r' + i + '"><i style="background:' + c + '"></i><b><s style="width:' + w + '%"></s></b></p>').join('') + '</div>',
    // Apoiar: coração em pixel batendo (duas batidas) e coraçõezinhos subindo
    support: (() => {
      const pal = { R: '#ff5a7a', W: '#ffd6df', D: '#d63e60' };
      const big = ['.RRR.RRR.', 'RWWRRRRRR', 'RWRRRRRRD', 'RRRRRRRRD', '.RRRRRRD.', '..RRRRD..', '...RRD...', '....D....'];
      const small = ['RR.RR', 'RRRRR', '.RRR.', '..R..'];
      const mini = (x, d) => '<svg class="na-up" style="left:' + x + 'px;animation-delay:' + d + 's" viewBox="0 0 5 4">' + pixels(small, pal) + '</svg>';
      return '<div class="na-support"><svg class="na-heart" viewBox="0 0 9 8">' + pixels(big, pal) + '</svg>' +
        mini(30, 0) + mini(118, -.9) + mini(48, -1.8) + mini(100, -2.6) + '</div>';
    })(),
  };
  // Novidades em "slides" para o pop-up do mixer: ilustração + título + texto (+ botão, se tiver)
  function newsSlides(lang, store = false) {
    return NEWS.items.map((item, i) => [item, i]).filter(([item]) => !(item.githubOnly && store) && !(item.storeOnly && !store)).map(([item, i]) => {
      const [head, text, linkLabel] = newsText(item, i, lang);
      const s = document.createElement('section');
      s.className = 'news-slide';
      const art = typeof NEWS_ARTS[item.art] === 'function' ? NEWS_ARTS[item.art](lang) : NEWS_ARTS[item.art];
      s.innerHTML = '<div class="news-art">' + (art || '<span class="na-icon"><svg class="ico" viewBox="0 0 24 24">' + NEWS_ICONS[item.icon] + '</svg></span>') +
        '</div><b class="news-head"></b><p class="news-text"></p>';
      s.querySelector('.news-head').textContent = head;
      if (item.beta) s.querySelector('.news-head').append(' ', betaTag(lang));
      s.querySelector('.news-text').textContent = text;
      if (item.link) {
        const btn = document.createElement('button');
        btn.className = 'news-link';
        btn.dataset.site = item.link;
        btn.textContent = linkLabel;
        s.append(btn);
      }
      return s;
    });
  }

  // Compara versões tipo "0.1.10" e "0.1.9" número a número (negativo: a é menor)
  function compareVersions(a, b) {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  /* ---------------- Água ---------------- */
  // "250 ml", "2 L", "1,25 L" (vírgula ou ponto conforme o idioma) e "45 min", "1 h", "1 h 30"
  const fmtMl = (ml, lang) => (ml < 1000 ? `${ml} ml`
    : `${(ml / 1000).toLocaleString(langTag(lang), { maximumFractionDigits: 2 })} L`);
  const fmtMin = (m) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

  /* ---------------- Mascote em pixel art (16 bits) ----------------
     Usado na ilha (ociosa) e no mixer (cabeçalho e popup de novidades). As animações ficam no mascot.css.
     Os desenhos são mapas de caracteres: cada letra é um pixel de uma cor da paleta e "." é vazio. */
  // Junta pixels vizinhos da mesma cor numa linha só (menos <rect> na página)
  function pixels(rows, pal, ox = 0, oy = 0) {
    let out = '';
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const ch = row[x];
        if (ch === '.' || !pal[ch]) { x++; continue; }
        let w = 1;
        while (row[x + w] === ch) w++;
        out += `<rect x="${ox + x}" y="${oy + y}" width="${w}" height="1" fill="${pal[ch]}"/>`;
        x += w;
      }
    });
    return out;
  }

  // Mascote: rosto branco (sombra embaixo) e os olhos em "degradê" de 4 tons, do azul-escuro ao claro
  const M_PAL = { W: '#f9f9f9', S: '#c9ced6', a: '#002e5f', b: '#0d4077', c: '#3d6a99', d: '#a9c0d9' };
  const M_FACE = [
    '..WWWWWWWWWWWW..',
    '.WWWWWWWWWWWWWW.',
    'WWWWWWWWWWWWWWWW',
    'WWWWWWWWWWWWWWWW',
    'WWWWWWWWWWWWWWWW',
    'WWWWWWWWWWWWWWWW',
    'WWWWWWWWWWWWWWWW',
    'WWWWWWWWWWWWWWWW',
    'SWWWWWWWWWWWWWWS',
    '.SSSSSSSSSSSSSS.',
  ];
  // Só os olhos mudam de um quadro para outro (linhas 2 a 5 do rosto)
  const M_EYES = {
    open:  ['...aa......aa...', '...bb......bb...', '...cc......cc...', '...dd......dd...'],
    half:  ['................', '...bb......bb...', '...cc......cc...', '...dd......dd...'],   // pálpebra descendo
    blink: ['................', '................', '................', '...bb......bb...'],
    happy: ['................', '...aa......aa...', '..a..a....a..a..', '................'],
    left:  ['..aa......aa....', '..bb......bb....', '..cc......cc....', '..dd......dd....'],
    right: ['....aa......aa..', '....bb......bb..', '....cc......cc..', '....dd......dd..'],
  };
  // Gorro de Papai Noel (tema de Natal): fica escondido e só aparece com o tema (skins.css); ponta caída para a direita com pompom
  const HAT_PAL = { R: '#d7263d', r: '#a1162b', F: '#f2f2f2', f: '#cfd4da' };
  const M_HAT = [
    '...........FF...',
    '.........rRFFf..',
    '......RRRRRr....',
    '....RRRRRRRRr...',
    '..RRRRRRRRRRRr..',
    '.FFFFFFFFFFFFFF.',
    '.ffffffffffffff.',
  ];
  // Óculos escuros (tema Miami): armação preta e lentes em degradê rosa, roxo e pêssego; escondidos fora do tema (skins.css)
  const SHADES_PAL = { k: '#111111', P: '#ff6fa8', p: '#8f5cff', c: '#ffc078' };
  const M_SHADES = [
    '.kkkkkkkkkkkkkk.',
    '.kPPPk....kPPPk.',
    '.kppck....kppck.',
    '..kkk......kkk..',
  ];
  const MASCOT_PX =
    '<svg class="mascot px" viewBox="0 -1 16 11" aria-hidden="true">' +
    '<g class="px-body">' + pixels(M_FACE, M_PAL) +
    '<g class="px-hat">' + pixels(M_HAT, HAT_PAL, 0, -6) + '</g>' +
    Object.entries(M_EYES).map(([k, rows]) => `<g class="pe pe-${k}">${pixels(rows, M_PAL, 0, 2)}</g>`).join('') +
    '<g class="px-shades">' + pixels(M_SHADES, SHADES_PAL, 0, 2) + '</g>' +
    '</g></svg>';


  // Tema: o mixer e a ilha carregam só a parte comum (skins/base.css, link #skinBase) e o arquivo do tema escolhido.
  // Páginas com o skins.css inteiro (configurações, site) não têm o #skinBase: aí não faz nada.
  function useSkin(id) {
    const base = document.getElementById('skinBase');
    if (!base) return;
    let link = document.getElementById('skinCss');
    if (!id || id === 'default' || !/^[a-z-]+$/.test(id)) { if (link) link.remove(); return; }
    const href = base.getAttribute('href').replace(/base\.css$/, id + '.css');
    if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.id = 'skinCss'; base.after(link); }
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  }

  /* Pop-up "Curtindo o Volum?" (0.12.0): o mesmo no mixer e nas configurações. Pede a avaliação na Store e a opinião
     sobre a interface nova e o Volum. Cada botão manda { type: 'rate', act } ao C# (store / feedback / later / close),
     que decide se volta a aparecer. Textos sempre por textContent. Devolve o elemento (para medir a altura). */
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.87l-5.5 2.88 1.05-6.12L3.1 9.3l6.15-.9z"/></svg>';
  function showRatePrompt(host, t, post, onClose) {
    const old = host.querySelector(':scope > .rate');
    if (old) return old;
    const el = document.createElement('div');
    el.className = 'rate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML =
      '<div class="rate-box">' +
        '<button class="rate-x" data-act="close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>' +
        '<span class="rate-mascot">' + MASCOT_PX + '</span>' +
        '<div class="rate-stars">' + STAR.repeat(5) + '</div>' +
        '<h2 class="rate-title"></h2><p class="rate-text"></p>' +
        '<button class="rate-main" data-act="store"></button>' +
        '<button class="rate-sec" data-act="feedback"></button>' +
        '<button class="rate-later" data-act="later"></button>' +
      '</div>';
    const set = (sel, key) => { el.querySelector(sel).textContent = t(key); };
    set('.rate-title', 'rateTitle'); set('.rate-text', 'rateText'); set('.rate-main', 'rateStore');
    set('.rate-sec', 'rateFeedback'); set('.rate-later', 'rateLater');
    el.querySelector('.rate-x').setAttribute('aria-label', t('rateLater'));
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || el.classList.contains('out')) return;
      post({ type: 'rate', act: b.dataset.act });
      el.classList.add('out');
      setTimeout(() => { el.remove(); if (onClose) onClose(); }, 220);
    });
    host.appendChild(el);
    post({ type: 'rate', act: 'shown' });   // uma vez na vida: apareceu, não volta mais
    return el;
  }

  /* Tour das novidades (0.13.0): depois de atualizar, a ilha abre sozinha e passa pelas páginas novas, e as configurações
     iluminam as opções novas na primeira vez que abrem. Uma vez por versão (o C# guarda TourIslandSeen/TourSettingsSeen).
     A cada versão com recurso novo: trocar version e os passos (textos nos 16 idiomas: aqui pt/en/es, o resto no langs.js).
     island: page = data-page da ilha; feat = liga pelo botão "Ligar" se estiver desligado (sys/ai/alarm/agenda); needs = só com ela ligada.
     settings: page = página das configurações; target = elemento iluminado (passo some se ele estiver escondido). */
  const TOUR = {
    version: '0.13.0',
    island: [
      { page: 'sys', feat: 'sys', text: 'tourIslSys' },
      { page: 'ai', feat: 'ai', text: 'tourIslAi' },
      { page: 'alarm', feat: 'alarm', text: 'tourIslAlarm' },
      { page: 'agenda', feat: 'agenda', text: 'tourIslAgenda' },
    ],
    settings: [
      { page: 'island:pages', target: 'sysOn', title: 'tourSetSysT', text: 'tourSetSys' },
      { page: 'island:pages', target: 'aiOn', title: 'tourSetAiT', text: 'tourSetAi' },
      { page: 'island:pages', target: 'aiBubRow', title: 'tourSetBubT', text: 'tourSetBub' },
      { page: 'wellbeing:alarm', target: 'feat-alarm', title: 'tourSetAlarmT', text: 'tourSetAlarm' },
      { page: 'connections:agenda', target: 'feat-agenda', title: 'tourSetAgendaT', text: 'tourSetAgenda' },
    ],
  };
  // Tem tour desta versão para mostrar? (versão do app ≥ a do tour e a vista é mais antiga)
  const tourPending = (version, seen) => !!version && compareVersions(version, TOUR.version) >= 0 && (!seen || compareVersions(seen, TOUR.version) < 0);
  addLangs({
    pt: { tourNew: 'Novo', tourSkip: 'Pular', tourNext: 'Próximo', tourDone: 'Pronto', tourFinish: 'Concluir', tourTurnOn: 'Ligar', tourOf: 'Novidade · {0} de {1}',
      tourIslSys: 'Sistema: CPU, GPU e RAM', tourIslAi: 'Tempo e tokens de cada IA', tourIslAlarm: 'Alarmes com dias e soneca', tourIslAgenda: 'A agenda com o mês inteiro',
      tourSetSysT: 'Página Sistema', tourSetSys: 'CPU, GPU, RAM, disco e rede na ilha. Só mede quando você está olhando.',
      tourSetAiT: 'Uso das IAs', tourSetAi: 'Quanto tempo você passa em cada IA, no app ou no navegador, e os tokens do Claude Code.',
      tourSetBubT: 'Bolha da IA', tourSetBub: 'Tempo e tokens numa bolha ao lado da ilha fechada, como a do Pomodoro.',
      tourSetAlarmT: 'Alarmes', tourSetAlarm: 'Crie quantos quiser, escolha os dias e o som. Tocam na ilha com Parar e Soneca.',
      tourSetAgendaT: 'Agenda com o mês', tourSetAgenda: 'O mês inteiro na ilha, mesmo sem conectar uma agenda. Com o link, os compromissos de fora aparecem junto.',
      agendaToggle: 'Agenda na ilha', agendaToggleHint: 'O mês inteiro numa página da ilha, para ver as datas e os seus compromissos', calSync: 'Opcional: traz os compromissos do Google, Outlook ou outra agenda, com aviso 10 min antes' },
    en: { tourNew: 'New', tourSkip: 'Skip', tourNext: 'Next', tourDone: 'Done', tourFinish: 'Finish', tourTurnOn: 'Turn on', tourOf: 'What’s new · {0} of {1}',
      tourIslSys: 'System: CPU, GPU and RAM', tourIslAi: 'Time and tokens per AI', tourIslAlarm: 'Alarms with days and snooze', tourIslAgenda: 'The whole month in your agenda',
      tourSetSysT: 'System page', tourSetSys: 'CPU, GPU, RAM, disk and network on the island. It only measures while you’re looking.',
      tourSetAiT: 'AI usage', tourSetAi: 'How much time you spend on each AI, in the app or the browser, plus Claude Code tokens.',
      tourSetBubT: 'AI bubble', tourSetBub: 'Time and tokens in a bubble next to the closed island, like the Pomodoro one.',
      tourSetAlarmT: 'Alarms', tourSetAlarm: 'Create as many as you want, pick the days and the sound. They ring on the island with Stop and Snooze.',
      tourSetAgendaT: 'Agenda with the month', tourSetAgenda: 'The whole month on the island, even without connecting a calendar. With the link, outside events show up too.',
      agendaToggle: 'Agenda on the island', agendaToggleHint: 'The whole month on an island page, to check dates and your events', calSync: 'Optional: brings events from Google, Outlook or another calendar, with a reminder 10 min before' },
    es: { tourNew: 'Nuevo', tourSkip: 'Saltar', tourNext: 'Siguiente', tourDone: 'Listo', tourFinish: 'Terminar', tourTurnOn: 'Activar', tourOf: 'Novedad · {0} de {1}',
      tourIslSys: 'Sistema: CPU, GPU y RAM', tourIslAi: 'Tiempo y tokens de cada IA', tourIslAlarm: 'Alarmas con días y posponer', tourIslAgenda: 'La agenda con el mes entero',
      tourSetSysT: 'Página Sistema', tourSetSys: 'CPU, GPU, RAM, disco y red en la isla. Solo mide cuando la estás mirando.',
      tourSetAiT: 'Uso de las IA', tourSetAi: 'Cuánto tiempo pasas en cada IA, en la app o en el navegador, y los tokens de Claude Code.',
      tourSetBubT: 'Burbuja de la IA', tourSetBub: 'Tiempo y tokens en una burbuja junto a la isla cerrada, como la del Pomodoro.',
      tourSetAlarmT: 'Alarmas', tourSetAlarm: 'Crea todas las que quieras, elige los días y el sonido. Suenan en la isla con Detener y Posponer.',
      tourSetAgendaT: 'Agenda con el mes', tourSetAgenda: 'El mes entero en la isla, incluso sin conectar una agenda. Con el enlace, también aparecen los eventos de fuera.',
      agendaToggle: 'Agenda en la isla', agendaToggleHint: 'El mes entero en una página de la isla, para ver las fechas y tus eventos', calSync: 'Opcional: trae los eventos de Google, Outlook u otra agenda, con aviso 10 min antes' },
  });

  return { TOUR, tourPending, I18N, LANGS, RTL, addLangs, addNews, t, langTag, applyI18n, NEWS, newsItems, newsSlides, compareVersions, fmtMl, fmtMin, pixels, MASCOT_PX, useSkin, showRatePrompt,
    MASCOT_PARTS: { pal: M_PAL, face: M_FACE, eyes: M_EYES, hat: M_HAT, hatPal: HAT_PAL, shades: M_SHADES, shadesPal: SHADES_PAL } };   // o site monta o mascote interativo com estas peças; a ilha, o mascote da água
})();
