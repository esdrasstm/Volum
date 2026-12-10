using System;
using System.Diagnostics;
using System.Drawing;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>
/// Ilha (estilo Dynamic Island): pílula preta grudada no topo da tela principal, no centro.
/// - Fechada: bateria (ou a capa, com música), hora e a onda de áudio.
/// - Recolhida: vira um risquinho quando uma janela encosta no lugar dela (ex.: navegador maximizado).
/// - Aberta (mouse em cima): data e hora, player (capa, título, artista - álbum, tempo, ⏮ ⏯ ⏭) e a água.
/// Os avisos do Volum (ex.: lembrete de água) abrem a ilha por alguns segundos.
/// A janela é transparente (frame do DWM em toda a janela + WebView2 transparente): a pílula é desenhada
/// pelo CSS (island.html), com bordas suaves e animação de crescer/encolher.
/// Opcional (configurações → Ilha). Some com um app em tela cheia. Não rouba o foco (WS_EX_NOACTIVATE).
/// </summary>
sealed class IslandForm : Form
{
    // Tamanhos em "pixels CSS". A janela tem a pílula + as "orelhas" (curvas que ligam a pílula à borda da tela).
    // Precisam bater com o island.css (--closed-w, --tuck-w, --open-w, --ear...).
    const int Ear = 10;
    // Visual do Figma (10/11/2026): maior que antes, para os elementos respirarem. Precisa bater com o island.css.
    const int ClosedW = 270, ClosedH = 50, IdleH = 58, TuckW = 130, TuckH = 6, OpenW = 400, NoticeW = 400, NoticeH = 50;
    const int PomoH = 76;              // aviso do Pomodoro (fim do foco/da pausa): título grande e texto embaixo
    const int ActW = 330;              // largura da faixa de uma atividade (carregador, fone, microfone/câmera em uso)
    const int BubbleW = 50, BubbleGap = 8, ClosedMaxW = 560, AiBubbleMaxW = 200, BubbleRoom = 48;   // bolha do Pomodoro ao lado da ilha fechada (o JS avisa quando ela aparece)
    const int FloatGap = 8;            // ilha flutuante: distância da borda de cima da tela
    const int AnimMs = 1600;          // garantia: se o "animDone" do JS não vier, a janela fica do tamanho exato depois disso
    const int MoveSlack = 10;          // folga embaixo da janela enquanto a forma anima (a mola passa um pouquinho)
    const int NoticeMs = 12_000;       // quanto tempo um aviso fica aberto, se ninguém disser outro

    enum Mode { Tucked, Closed, Idle, Notice, Open }   // Notice = faixa fina com um aviso do Volum; Idle = ociosa, com o mascote maior

    static IslandForm? s_island;
    static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    /// <summary>O que fazer no alto-falante da ilha (o TrayController abre o mixer).</summary>
    public static Action? OpenMixer { get; set; }

    readonly WebView2 _web = new();
    readonly Timer _collapse = new() { Interval = 400 };   // espera o mouse sair de vez antes de fechar
    readonly Timer _noticeEnd = new() { Interval = NoticeMs };
    readonly Timer _watch = new() { Interval = 1500 };      // janela maximizada encostando? (2 chamadas ao Windows, nada pesado)
    readonly Timer _soundTimer = new() { Interval = 400 };  // tem som saindo? (lê o medidor do Windows; só com a ilha ligada)
    readonly Timer _petTimer = new() { Interval = 30_000 }; // mascote: o PC está parado? (uma pergunta ao Windows a cada 30 s)
    MediaService? _media;
    string? _postedCover;   // última capa mandada para a ilha
    Mode _mode = Mode.Closed;
    readonly Timer _dwell = new() { Interval = 100 };       // recolhida (escondida): o mouse parou no topo? (só roda escondida)
    readonly Timer _autoHide = new();                       // opção "esconder quando não estiver em uso": tempo parada até sumir
    bool _ready, _hover, _notice, _tuck, _idle, _hiddenByFullscreen, _hiddenByTuck, _hiddenByAuto, _dwellOpened;
    Point _dwellPt;
    int _dwellMs;
    string _noticeKind = "";   // "greet" (bom dia) e "walk" (levantar, com a cena animada) usam a ilha mais alta
    int _openH = 160, _watchTicks;
    int _aiBubbleW;   // bolha da IA à esquerda da ilha fechada (largura em px do CSS; 0 = sem bolha)
    bool _bubble;   // bolha do Pomodoro na tela: a janela alarga para a direita até ela
    IntPtr _winEventHook, _moveHook, _minHook;
    bool _checkQueued;   // vários avisos de janela juntos viram uma conferência só
    readonly Timer _displayRecheck = new() { Interval = 2000 };   // monitores mudaram ou o PC acordou: confere de novo (eles demoram a voltar)
    int _displayRechecks;
    WinEventProc? _winEventProc;   // guardado: o Windows chama este delegate enquanto o gancho existir
    Action? _noticeAction, _noticeAction2;

    /// <summary>Liga ou desliga a ilha (configurações → Ilha).</summary>
    public static void Apply(bool enabled)
    {
        if (enabled && (s_island == null || s_island.IsDisposed))
        {
            s_island = new IslandForm();
            s_island.Show();
        }
        else if (!enabled && s_island != null)
        {
            s_island.Close();
            s_island = null;
            Pomodoro.Stop();   // Pomodoro e o aviso de levantar só existem com a ilha
        }
        StandUp.Apply();
        Agenda.Apply(enabled);   // a agenda só avisa com a ilha ligada
        Weather.Apply(enabled);  // o clima só é baixado com a ilha ligada
        Devices.Apply(enabled && AppSettings.Current.DevicesEnabled);   // bateria dos aparelhos sem fio
        AiUsage.Apply(enabled && AppSettings.Current.AiEnabled, AppSettings.Current.AiTokens);   // uso das IAs
        Alarms.Apply(enabled && AppSettings.Current.AlarmsEnabled);   // alarmes
        ApplySysPin();
    }

    /// <summary>Ligou/desligou a página Sistema ou trocou o fixado na ilha fechada.</summary>
    public static void ApplySys()
    {
        ApplySysPin();
        if (!IsOn) return;
        if (!AppSettings.Current.SysEnabled) SystemStats.SetPageVisible(false);
        s_island!.PostSys();
    }

    static void ApplySysPin()
    {
        var s = AppSettings.Current;
        SystemStats.SetPinned(IsOn && s.SysEnabled ? s.SysPin : "none");
        if (!IsOn) SystemStats.SetPageVisible(false);
    }

    /// <summary>Ligou/desligou os alarmes ou mudou som/soneca nas configurações.</summary>
    public static void ApplyAlarms()
    {
        Alarms.Apply(IsOn && AppSettings.Current.AlarmsEnabled);
        if (IsOn) s_island!.PostAlarms();
    }

    /// <summary>Ligou/desligou o uso das IAs (ou os tokens, ou o fixado) nas configurações.</summary>
    public static void ApplyAi()
    {
        AiUsage.Apply(IsOn && AppSettings.Current.AiEnabled, AppSettings.Current.AiTokens);
        if (IsOn) s_island!.PostAi();
    }

    /// <summary>Ligou/desligou a bateria dos aparelhos nas configurações.</summary>
    public static void ApplyDevices()
    {
        Devices.Apply(IsOn && AppSettings.Current.DevicesEnabled);
        if (IsOn) s_island!.PostDevices();
    }

    /// <summary>Configurações → "Volum ⌄" → abrir a ilha: abre como o atalho (se já estiver aberta, deixa).</summary>
    public static void OpenFromSettings()
    {
        if (IsOn && s_island!._mode != Mode.Open) ToggleFromHotkey();
    }

    /// <summary>Atalho da ilha (0.11.0): abre a ilha aberta, mesmo escondida, como se o mouse tivesse passado; de novo, fecha.
    /// Sem o mouse em cima, fecha sozinha 6 s depois (um timer de uma vez, só depois do atalho).</summary>
    public static void ToggleFromHotkey()
    {
        if (!IsOn) return;
        var isl = s_island!;
        if (isl._mode == Mode.Open) { isl._hover = false; isl._hotkeyClose?.Stop(); isl.SetMode(isl.Resting); return; }
        if (isl._hiddenByFullscreen) return;
        isl._hiddenByAuto = false;
        isl._hiddenByTuck = false;
        if (isl._hiddenByUser) { isl._hiddenByUser = false; isl._userHide?.Stop(); }   // o atalho vence o "esconder por um tempo"
        isl.EndPeek(rehide: false);
        isl.UpdateShown();
        isl._collapse.Stop();
        isl.SetMode(Mode.Open);
        if (isl._hotkeyClose == null)
        {
            isl._hotkeyClose = new Timer { Interval = 6000 };
            isl._hotkeyClose.Tick += (_, _) =>
            {
                isl._hotkeyClose!.Stop();
                if (!isl.IsDisposed && isl._mode == Mode.Open && !isl._hover && !isl._typing && !isl._touring) isl.SetMode(isl.Resting);
            };
        }
        isl._hotkeyClose.Stop();
        isl._hotkeyClose.Start();
    }
    Timer? _hotkeyClose;

    /// <summary>Avisos por tipo (0.11.0): o IslandOsd é a chave geral; cada tipo pode ser desligado.</summary>
    static bool OsdAllowed(Func<OsdKindSet, bool> kind) { var s = AppSettings.Current; return s.IslandOsd && kind(s.OsdKinds); }
    // Atividades (carregador, saída de áudio, câmera/microfone, aparelhos): só a chave do tipo. A chave geral "Indicadores
    // na ilha" é das teclas (volume, brilho, mídia, Caps/Num), como era antes da 0.11.0 — quem a desligou não perde estes avisos.
    static bool ActivityAllowed(Func<OsdKindSet, bool> kind) => kind(AppSettings.Current.OsdKinds);

    /// <summary>Mudou algo nas configurações que a ilha mostra (ex.: Pomodoro ligado, tempos).</summary>
    public static void SettingsChanged()
    {
        if (!IsOn) return;
        s_island!.PostSettings();
        s_island.PostPomodoro();
    }

    public static bool IsOn => s_island != null && !s_island.IsDisposed;
    /// <summary>A ilha está aberta agora (a página Água comemora sozinha; o aviso de meta não precisa sair).</summary>
    public static bool IsOpenNow => IsOn && s_island!._mode == Mode.Open && s_island.Visible;

    /// <summary>Mostra um aviso do Volum na ilha (abre sozinha por alguns segundos).
    /// <paramref name="action"/> roda se a pessoa clicar no botão principal. Falso se a ilha não pode mostrar.</summary>
    /// <param name="queue">true: com a ilha escondida por tela cheia (ou ainda carregando), o aviso espera e aparece
    /// quando ela voltar (só um na fila; o mais novo ganha). Usado no Pomodoro, que não pode passar batido.</param>
    public static bool Notify(string icon, string title, string text, string? actionLabel, Action? action, int ms = NoticeMs,
        string? kind = null, bool queue = false, string? action2Label = null, Action? action2 = null)
    {
        if (!IsOn) return false;
        if (s_island!._hiddenByUser && s_island._ready && !s_island._hiddenByFullscreen)   // "esconder por um tempo": o aviso espera ela voltar
        {
            s_island._pending = () => s_island.ShowNotice(icon, title, text, actionLabel, action, ms, kind: kind, action2Label: action2Label, action2: action2);
            return true;
        }
        if (s_island._hiddenByFullscreen || !s_island._ready)
        {
            if (queue) s_island._pending = () => s_island.ShowNotice(icon, title, text, actionLabel, action, ms, kind: kind, action2Label: action2Label, action2: action2);
            return false;
        }
        s_island._pending = null;
        s_island.ShowNotice(icon, title, text, actionLabel, action, ms, kind: kind, action2Label: action2Label, action2: action2);
        return true;
    }

    /// <summary>Esse tipo de aviso está na tela agora (ou esperando a tela cheia acabar)?</summary>
    public static bool Showing(string kind) =>
        IsOn && (s_island!._notice && s_island._noticeKind == kind || s_island._pending != null);

    /// <summary>Tira um aviso desse tipo da tela (e da fila), se estiver lá.</summary>
    public static void Dismiss(string kind)
    {
        if (!IsOn) return;
        s_island!._pending = null;
        if (s_island._notice && s_island._noticeKind == kind) s_island.EndNotice();
    }

    Action? _pending;   // aviso esperando a tela cheia acabar (Notify com queue)

    void ShowPending()
    {
        if (_pending == null || _hiddenByFullscreen || _hiddenByUser || !_ready) return;
        var p = _pending;
        _pending = null;
        BeginInvoke(() => { if (!IsDisposed) p(); });
    }

    IslandForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        Text = "Volum";
        BackColor = Color.Black;                          // preto = transparente para o DWM (frame em toda a janela)
        _web.DefaultBackgroundColor = Color.Transparent;  // só a pílula do CSS aparece
        // O WebView NÃO acompanha o tamanho da janela: fica sempre do mesmo tamanho e parado no mesmo lugar da tela
        // (centralizado em cima), e a janela só recorta o pedaço que aparece (PlaceSize). Antes, ao fechar, a janela
        // encolhia e o WebView2 redesenhava com atraso: por um quadro o conteúdo aparecia deslocado (a hora "piscava").
        _web.Dock = DockStyle.None;
        Controls.Add(_web);
        Place(Mode.Closed);

        _collapse.Tick += (_, _) => { _collapse.Stop(); if (!_hover && !_notice && !_typing && !_touring) SetMode(Resting); };
        _noticeEnd.Tick += (_, _) => EndNotice();
        _watch.Tick += (_, _) => OnWatch();
        _soundTimer.Tick += (_, _) => CheckSound();
        _petTimer.Tick += (_, _) => CheckPet();
        _dwell.Tick += (_, _) => CheckDwell();
        _autoHide.Tick += (_, _) => { _autoHide.Stop(); if (CanAutoHide) { _hiddenByAuto = true; UpdateShown(); } };
        Water.Changed += OnWaterChanged;
        Todo.Changed += PostTodo;
        Pomodoro.Changed += PostPomodoro;
        Microsoft.Win32.SystemEvents.PowerModeChanged += OnPowerChanged;
        Microsoft.Win32.SystemEvents.DisplaySettingsChanged += OnDisplayChanged;
        Microsoft.Win32.SystemEvents.SessionSwitch += OnSessionSwitch;
        _displayRecheck.Tick += (_, _) => DisplayRecheck();
        _ = InitAsync();
    }

    // Monitor ligado/desligado, resolução ou ordem mudou: o nome \\.\DISPLAYn pode ter trocado de monitor.
    // Confere em 2 s e de novo em 6 s (depois do sono os monitores voltam aos poucos).
    void OnDisplayChanged(object? sender, EventArgs e)
    {
        try { BeginInvoke(new Action(ScheduleDisplayRecheck)); } catch { }
    }

    void ScheduleDisplayRecheck()
    {
        if (IsDisposed) return;
        _displayRechecks = 0;
        _displayRecheck.Stop();
        _displayRecheck.Interval = 2000;
        _displayRecheck.Start();
    }

    void DisplayRecheck()
    {
        if (IsDisposed) return;
        if (++_displayRechecks >= 2) _displayRecheck.Stop(); else _displayRecheck.Interval = 4000;   // 2 s e depois 6 s
        RefreshMonitorIds(force: true);
        var chosen = ChosenScreen();
        DevLog.Write($"monitores: {string.Join(", ", Screen.AllScreens.Select(s => $"{s.DeviceName}{(s.Primary ? "*" : "")} {s.Bounds}"))} → ilha em {chosen?.DeviceName ?? "principal"}");
        _otherScreen = null;   // força refazer o lugar (o objeto Screen guardado pode ser de antes da mudança)
        _fullWnd = IntPtr.Zero;
        CheckScreen();
        Place(_mode);
        BeginInvoke(() => { if (!IsDisposed) Place(_mode); });   // de novo depois do Windows ajustar a escala (DPI)
        PostMonitors();
    }

    // Desbloqueou a sessão: o Windows pode ter tirado o gancho das teclas (demorou a responder) e o monitor pode ter mudado
    void OnSessionSwitch(object? sender, Microsoft.Win32.SessionSwitchEventArgs e)
    {
        if (e.Reason != Microsoft.Win32.SessionSwitchReason.SessionUnlock) return;
        try { BeginInvoke(new Action(() => { if (_osdOn) MediaKeys.Restart(); ScheduleDisplayRecheck(); })); } catch { }
    }

    Mode Resting => _tuck ? Mode.Tucked : _idle ? Mode.Idle : Mode.Closed;

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x80 | 0x08000000;   // WS_EX_TOOLWINDOW (fora do Alt+Tab) | WS_EX_NOACTIVATE
            return cp;
        }
    }

    // Clicar na ilha não tira o foco do app que está na frente (menos na página Tarefas, que precisa do teclado)
    protected override void WndProc(ref Message m)
    {
        const int WM_MOUSEACTIVATE = 0x21, MA_ACTIVATE = 1, MA_NOACTIVATE = 3;
        if (m.Msg == WM_MOUSEACTIVATE)
        {
            if (_kbArmed)
            {
                var fg = GetForegroundWindow();
                if (fg != Handle && fg != IntPtr.Zero) _prevFg = fg;   // para devolver o foco depois
                m.Result = (IntPtr)MA_ACTIVATE;
            }
            else m.Result = (IntPtr)MA_NOACTIVATE;
            return;
        }
        if (m.Msg == 0x00FF /* WM_INPUT */) OnRawKey(m.LParam);   // Caps Lock / Num Lock (indicadores)
        base.WndProc(ref m);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            var margins = new MARGINS { Left = -1, Right = -1, Top = -1, Bottom = -1 };   // janela inteira "de vidro" = transparente
            DwmExtendFrameIntoClientArea(Handle, ref margins);
            int none = 1, square = 1;
            if (Environment.OSVersion.Version.Build >= 22621)
                DwmSetWindowAttribute(Handle, 38, ref none, sizeof(int));   // DWMWA_SYSTEMBACKDROP_TYPE: nenhum (sem acrílico)
            DwmSetWindowAttribute(Handle, 33, ref square, sizeof(int));     // sem o canto arredondado do Windows 11 (o CSS desenha)
        }
        catch { }
        // App da frente mudou: confere tela cheia e se alguém encosta na ilha (o Windows avisa, sem ficar checando)
        // Também quando uma janela termina de ser arrastada/redimensionada ou é minimizada/restaurada: "sair da frente"
        // vale para qualquer janela por cima do lugar da ilha, não só a da frente (relato do Franklin, 21/11).
        _winEventProc = (_, ev, hwnd, obj, _, _, _) =>
        {
            if (obj != 0 || _checkQueued || IsDisposed) return;   // só a janela inteira (não cursor, barras etc.)
            _checkQueued = true;
            try { BeginInvoke(new Action(() => { _checkQueued = false; if (ev == 3) KeepOnTop(raise: true); CheckScreen(); })); } catch { _checkQueued = false; }
        };
        _winEventHook = SetWinEventHook(3 /* EVENT_SYSTEM_FOREGROUND */, 3, IntPtr.Zero, _winEventProc, 0, 0, 0);
        _moveHook = SetWinEventHook(0x000B /* EVENT_SYSTEM_MOVESIZEEND */, 0x000B, IntPtr.Zero, _winEventProc, 0, 0, 0);
        _minHook = SetWinEventHook(0x0016 /* EVENT_SYSTEM_MINIMIZESTART */, 0x0017 /* MINIMIZEEND */, IntPtr.Zero, _winEventProc, 0, 0, 0);
        _watch.Start();
        _soundTimer.Start();
        _petTimer.Start();
        StartActivities();   // carregador, saída de áudio, microfone e câmera em uso
        if (AppSettings.Current.IslandOsd) StartOsd();
    }

    // ---------- tamanho e posição: centro do topo da tela principal, grudada na borda ----------

    // Tamanho da ilha num estado, em "pixels CSS" (sem as orelhas)
    Size SizeOf(Mode m)
    {
        bool greet = m == Mode.Notice && _noticeKind == "greet";   // "bom dia": do mesmo tamanho da ilha com o mascote
        bool tall = m == Mode.Notice && _noticeKind == "walk";     // levantar: largura do aviso, altura da ilha ociosa (cabe a cena)
        bool osd = m == Mode.Notice && _noticeKind == "osd";       // indicador rápido (volume, Caps Lock...): estreito
        bool act = m == Mode.Notice && _noticeKind == "act";       // atividade (carregador, fone, câmera...): um pouco mais larga
        bool pomo = m == Mode.Notice && _noticeKind is "pomo" or "alarm";   // fim do foco/pausa e alarme: mais alta, para chamar atenção
        int w = act ? ActW : greet || osd ? ClosedW : m switch { Mode.Open => OpenW, Mode.Notice => NoticeW, Mode.Tucked => TuckW, Mode.Closed => _closedW, _ => ClosedW };
        int h = pomo ? PomoH : greet || tall ? IdleH : m switch { Mode.Open => _openH, Mode.Notice => NoticeH, Mode.Tucked => TuckH, Mode.Idle => IdleH, _ => ClosedH };
        return new Size(w, h);
    }

    // Janela no tamanho exato do estado (quando a forma já parou)
    // Recolhida (em cima de abas, menus, botões) a ilha some de vez quando a forma termina de encolher
    void Place(Mode m)
    {
        _shown = SizeOf(m);
        _moving = false;
        PlaceSize(_shown, 0);
        if (m == Mode.Tucked && !_hiddenByTuck && !TuckLine) { _hiddenByTuck = true; UpdateShown(); }
    }

    // Opção "Tracinho no lugar da ilha" (sugestão de usuário): em cima das abas a ilha não some, vira um risquinho no topo
    // que só abre com clique (passar o mouse não abre nada). Desligada: some de vez e abre com o mouse parado no topo.
    static bool TuckLine => AppSettings.Current.IslandTuckLine;

    /// <summary>Ligou/desligou o tracinho nas configurações.</summary>
    public static void ApplyTuckLine()
    {
        if (!IsOn) return;
        var isl = s_island!;
        isl.PostSettings();
        if (TuckLine && isl._hiddenByTuck) { isl._hiddenByTuck = false; isl.UpdateShown(); }
        isl.Place(isl._mode);
    }

    // A forma vai mudar de tamanho (o que está na tela → o novo estado): janela com folga até ela parar
    void MoveTo(Mode m) { var to = SizeOf(m); _movingFrom = _shown; _moving = true; PlaceMoving(_shown, to); _shown = to; }
    bool _moving;   // forma animando (até o animDone)
    // A janela mudou por fora da animação (bolha, largura da fechada): no meio de uma animação continua cobrindo de onde
    // a forma veio; parada, vai direto ao tamanho certo. Antes ia direto sempre e cortava a ilha fechando (Esdras, 10/12).
    void Refit(bool moving)
    {
        if (moving) PlaceMoving(new Size(Math.Max(_movingFrom.Width, _shown.Width), Math.Max(_movingFrom.Height, _shown.Height)), _shown);
        else if (_moving) PlaceMoving(_shown, _shown);
        else PlaceSize(_shown, 0);
    }
    Size _movingFrom = new(ClosedW, ClosedH);   // de onde a forma veio na última animação (a janela cobre os dois até o animDone)
    Size _shown = new(ClosedW, ClosedH);
    int _closedW = ClosedW;   // ilha fechada mais larga com coisas fixadas (o JS mede e manda "closedW"; 270 a 480)
    float _webScale = 1f;   // quanto o WebView desenha a mais que a escala do monitor (ex.: "Tamanho do texto" do Windows em 125%)   // tamanho que a forma tem (ou para onde está indo)

    // Durante a animação: a janela fica com o maior dos dois tamanhos + uma folga embaixo, para a mola
    // (que passa um pouquinho do tamanho) não ser cortada. Quando a forma para, o JS manda "animDone".
    void PlaceMoving(Size from, Size to) =>
        PlaceSize(new Size(Math.Max(from.Width, to.Width), Math.Max(from.Height, to.Height)), MoveSlack);

    void PlaceSize(Size s, int slack)
    {
        float k = DeviceDpi / 96f * _webScale;
        int w = (int)Math.Round((s.Width + 2 * Ear) * k);
        int h = (int)Math.Round((s.Height + slack) * k);
        var box = IslandBox(w, h, k);
        // Bolha do Pomodoro: fica à direita da ilha fechada; a janela cresce só para a direita (a ilha não sai do lugar)
        if (_bubble)
        {
            // Animando: folga à direita, porque a gota passa um pouco do lugar e estica no sentido em que anda
            float right = _closedW / 2f + BubbleGap + BubbleW + (slack > 0 ? 12 : 0), half = s.Width / 2f + Ear;
            if (right > half) box.Width += (int)Math.Ceiling((right - half) * k);
            box.Height = Math.Max(box.Height, (int)Math.Round((ClosedH + slack) * k));
        }
        // Bolha da IA: à esquerda da ilha fechada; a janela cresce só para a esquerda
        if (_aiBubbleW > 0)
        {
            // Folga larga em volta (o Esdras viu a bolha cortada voltando para o lugar): ela sai de trás da ilha com uma
            // molinha que passa do tamanho; a janela reserva 48 px a mais à esquerda e 10 px embaixo
            float left = _closedW / 2f + BubbleGap + _aiBubbleW + BubbleRoom, half = s.Width / 2f + Ear;
            if (left > half) { int ex = (int)Math.Ceiling((left - half) * k); box.X -= ex; box.Width += ex; }
            int bh = (int)Math.Round((ClosedH + 10 + slack) * k);
            if (box.Height < bh) { if (AtBottom) box.Y -= bh - box.Height; box.Height = bh; }
        }
        SetBounds(box.X, box.Y, box.Width, box.Height);
        PostHz();
        // WebView do tamanho da maior ilha possível, sempre no mesmo lugar da tela: só a posição dele dentro da janela muda.
        // Embaixo, ele fica preso pela borda de baixo (a ilha cresce para cima).
        // Largura: a ilha aberta ou, se for maior, a fechada larga com as bolhas dos lados (IA à esquerda, Pomodoro à direita).
        // Antes era só a aberta (400) e a bolha da IA ao lado de uma ilha fechada larga saía cortada.
        // Tamanho fixo (a maior ilha fechada + a maior bolha): se mudasse junto com a bolha, a ilha pulava de lado por 1 quadro.
        const float webHalf = ClosedMaxW / 2f + BubbleGap + AiBubbleMaxW + BubbleRoom;
        int webW = (int)Math.Round((2 * webHalf + 2 * Ear) * k), webH = (int)Math.Round((400 + MoveSlack) * k);
        var web = IslandBox(webW, webH, k);
        if (AtBottom) web.Y = box.Bottom - webH;
        var wb = new Rectangle(web.X - box.X, web.Y - box.Y, webW, webH);
        if (_web.Bounds != wb) _web.Bounds = wb;
    }

    static bool AtBottom => AppSettings.Current.IslandPosV == "bottom";
    static bool Floating => AppSettings.Current.IslandStyle == "float" || AtBottom;   // embaixo não tem como "grudar" na borda: sempre flutuante
    static int TopGap(float k) => Floating ? (int)Math.Round(FloatGap * k) : 0;

    // Onde a ilha fica na tela (pixels de verdade) para um tamanho w×h: centro da tela ou perto do canto escolhido,
    // em cima (na borda) ou embaixo (acima da barra de tarefas). Nos cantos, o centro fica onde a ilha ABERTA encosta
    // na margem, para ela crescer e encolher sempre a partir do mesmo ponto (sem andar de lado).
    Rectangle IslandBox(int w, int h, float k)
    {
        var s = AppSettings.Current;
        var scr = IslandScreen;
        var area = AtBottom ? scr.WorkingArea : scr.Bounds;
        int half = (int)Math.Round((OpenW / 2f + Ear) * k), margin = (int)Math.Round(12 * k);
        int cx = s.IslandPosH switch
        {
            "left" => area.Left + margin + half,
            "right" => area.Right - margin - half,
            _ => area.Left + area.Width / 2,
        };
        int y = AtBottom ? area.Bottom - (int)Math.Round(FloatGap * k) - h : area.Top + TopGap(k);
        return new Rectangle(cx - w / 2, y, w, h);
    }

    /// <summary>Trocou o formato da ilha nas configurações (grudada no topo ou flutuante).</summary>
    public static void ApplyStyle()
    {
        if (!IsOn) return;
        s_island!.PostSettings();
        s_island.Place(s_island._mode);
    }

    static int Rank(Mode m) => m switch { Mode.Open => 5, Mode.Notice => 4, Mode.Idle => 3, Mode.Closed => 2, _ => 1 };

    // A janela vai antes para o maior dos dois tamanhos (+ folga), o JS anima a forma com a mola dentro dela
    // e, quando a forma para ("animDone"), a janela fica do tamanho exato. O temporizador é só por garantia.
    void SetMode(Mode m)
    {
        if (m == _mode) { ArmAutoHide(); return; }
        _mode = m;
        if (m != Mode.Tucked && _hiddenByTuck) { _hiddenByTuck = false; UpdateShown(); }   // aviso, lembrete ou saiu de cima das abas: aparece
        if (m is Mode.Open or Mode.Notice && _hiddenByAuto) { _hiddenByAuto = false; UpdateShown(); }   // escondida pela opção: aviso aparece
        ArmAutoHide();
        if (m is Mode.Open or Mode.Notice) UiSound.Warm();   // cliques (água, tarefas) com som na hora
        MoveTo(m);
        PostMode();
        var t = new Timer { Interval = AnimMs };
        int seq = _modeSeq;
        t.Tick += (_, _) => { t.Dispose(); if (seq == _modeSeq && !IsDisposed) Place(_mode); };
        t.Start();
    }

    int _modeSeq;   // cada troca de estado tem um número: um "animDone" atrasado, de antes da troca, é ignorado
    void PostMode() => Post(new { type = "mode", mode = _mode.ToString().ToLowerInvariant(), seq = ++_modeSeq });

    // ---------- tela cheia e janelas encostando ----------

    // ---------- tem som saindo? (a onda da ilha só aparece com som de verdade, de qualquer app) ----------

    NAudio.CoreAudioApi.MMDeviceEnumerator? _enum;
    NAudio.CoreAudioApi.MMDevice? _out;
    bool _soundOn;
    float _lastLevel;
    DateTime _lastSound;
    int _soundTicks;

    void CheckSound()
    {
        try
        {
            if (++_soundTicks % 75 == 0) { _out?.Dispose(); _out = null; }   // a cada ~30 s pega a saída padrão de novo (pode ter mudado)
            _enum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            _out ??= _enum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            float peak = _out.AudioMeterInformation.MasterPeakValue;
            if (peak > 0.003f) _lastSound = DateTime.UtcNow;
            // Com som saindo e a ilha na tela: manda o nível ~10 vezes por segundo (a onda acompanha o som de verdade)
            if (_soundOn && Visible && !_hiddenByFullscreen && Math.Abs(peak - _lastLevel) > 0.02f)
            {
                _lastLevel = peak;
                Post(new { type = "level", v = Math.Round(peak, 2) });
            }
        }
        catch { _out?.Dispose(); _out = null; }   // sem saída de áudio (ou trocou agora): tenta de novo no próximo
        bool on = (DateTime.UtcNow - _lastSound).TotalMilliseconds < 1500;   // segura 1,5 s (pausas curtas entre músicas)
        // Ritmo: com som e a ilha na tela, 10 vezes por segundo (a onda acompanha); sem som, devagar;
        // com a ilha escondida (jogo em tela cheia, recolhida em cima de um app), só 1 vez por segundo
        int every = !Visible || _hiddenByFullscreen ? 1000 : on ? 100 : 400;
        if (_soundTimer.Interval != every) _soundTimer.Interval = every;
        if (on == _soundOn) return;
        _soundOn = on;
        Post(new { type = "sound", on });
    }

    void OnWatch()
    {
        CheckScreen();
        if (++_watchTicks % 40 == 0) { PostBattery(); PostMonitors(); }   // bateria e monitores a cada ~1 min (e quando o Windows avisa)
    }

    // Monitor onde a ilha está: o principal; com ele em tela cheia, outro monitor (opção, ligada por padrão)
    Screen IslandScreen => (_otherScreen != null ? Screen.AllScreens.FirstOrDefault(s => s.DeviceName == _otherScreen.DeviceName) : null)
        ?? Screen.PrimaryScreen!;   // relido: o objeto guardado pode ter o tamanho/posição de antes de um monitor mudar
    Screen? _otherScreen;   // null = no principal
    IntPtr _fullWnd;        // janela em tela cheia no monitor principal que fez a ilha mudar de monitor

    void CheckScreen()
    {
        if (IsDisposed) return;
        KeepOnTop(raise: false);
        // O Windows às vezes não avisa que o mouse saiu (a janela muda de tamanho embaixo dele): a ilha achava que ainda
        // estava com o mouse em cima, não fechava e não escondia em cima do navegador. Confere de verdade aqui.
        if (_hover && !_typing && !_touring && MouseButtons == MouseButtons.None)
        {
            var b = Bounds; b.Inflate(6, 6);
            if (!Visible || !b.Contains(Cursor.Position))
            {
                _hover = false;
                if (!_notice) { _collapse.Stop(); _collapse.Start(); }
            }
        }
        // "Sempre no outro monitor" (opção): a ilha fica no primeiro monitor que não é o principal e some se ele estiver em tela cheia
        var second = ChosenScreen();
        if (second != null)
        {
            var fw = Fullscreen.ForegroundFullscreenWindow();
            bool fullThere = fw != IntPtr.Zero && Screen.FromHandle(fw).DeviceName == second.DeviceName;
            _fullWnd = IntPtr.Zero;
            if (second.DeviceName != _otherScreen?.DeviceName || second.Bounds != _otherScreen?.Bounds)
            {
                _otherScreen = second;
                Place(_mode);
                BeginInvoke(() => { if (!IsDisposed) Place(_mode); });
            }
            if (fullThere != _hiddenByFullscreen && (DateTime.UtcNow - _fullAt).TotalMilliseconds > 2000)
            {
                _fullAt = DateTime.UtcNow;
                _hiddenByFullscreen = fullThere;
                UpdateShown();
            }
            var fg2 = fullThere || AtBottom ? IntPtr.Zero : WindowTouchingIsland();
            if (fg2 == IntPtr.Zero) { SetTuck(false); return; }
            CheckObstruction(fg2);
            return;
        }
        var fullWnd = Fullscreen.ForegroundFullscreenWindow(primaryOnly: true);
        // Já mudou de monitor: fica lá enquanto aquela janela continuar em tela cheia no principal,
        // mesmo que a pessoa clique em algo no outro monitor (senão a ilha voltaria para cima do vídeo/jogo)
        if (fullWnd == IntPtr.Zero && _otherScreen != null && Fullscreen.StillFullscreen(_fullWnd, primaryOnly: true)) fullWnd = _fullWnd;
        _fullWnd = fullWnd;
        bool full = fullWnd != IntPtr.Zero;

        var other = full && AppSettings.Current.IslandOtherScreen ? Screen.AllScreens.FirstOrDefault(s => !s.Primary) : null;
        if (other?.DeviceName != _otherScreen?.DeviceName || other?.Bounds != _otherScreen?.Bounds)
        {
            _otherScreen = other;
            Place(_mode);
            BeginInvoke(() => { if (!IsDisposed) Place(_mode); });   // de novo depois do Windows ajustar a escala (DPI) do outro monitor
        }

        bool hide = full && other == null;   // um monitor só (ou opção desligada): some, como antes
        if (hide != _hiddenByFullscreen && (DateTime.UtcNow - _fullAt).TotalMilliseconds > 2000)
        {
            _fullAt = DateTime.UtcNow;
            _hiddenByFullscreen = hide;
            UpdateShown();
        }
        var fg = full || AtBottom ? IntPtr.Zero : WindowTouchingIsland();   // embaixo não fica em cima de abas
        if (fg == IntPtr.Zero) { SetTuck(false); return; }   // ninguém encosta: ilha fechada normal
        CheckObstruction(fg);
    }

    // Escondida por tela cheia ou por estar recolhida em cima das abas
    void UpdateShown()
    {
        bool hide = _hiddenByFullscreen || _hiddenByTuck || _hiddenByAuto || _hiddenByUser;
        ShowPending();   // saiu da tela cheia: mostra o aviso que estava esperando
        if (hide && Visible) Hide();
        else if (!hide && !Visible) ShowWindow(Handle, 4 /* SW_SHOWNOACTIVATE */);
        // "Só com avisos": escondida, o mouse no lugar dela não faz aparecer (só aviso, música nova, tecla de mídia ou o
        // atalho da ilha); assim nem precisa vigiar o mouse
        if ((_hiddenByTuck || _hiddenByAuto) && !_hiddenByFullscreen && !_hiddenByUser && !EventsOnly)
        {
            // Escondida por "esconder quando parada"/"só com avisos" (quase o tempo todo nesse modo): basta ver o mouse passar
            // 4×/s (só lê a posição do mouse: microssegundos por vez). Em cima das abas precisa do mouse PARADO: 10×/s.
            _dwell.Interval = _hiddenByAuto && !_hiddenByTuck ? 250 : 100;
            _dwellMs = 0; _dwell.Start();
        }
        else if (!_dwellOpened && !_peeking) _dwell.Stop();
    }

    // ---------- "esconder por um tempo" (botão – da ilha aberta, 0.11.0) ----------
    bool _hiddenByUser;
    Timer? _userHide;

    void HideFor(int sec)
    {
        sec = Math.Clamp(sec, 1, 60);
        EndPeek(rehide: false);
        _hover = false;
        _dwellOpened = false;
        _collapse.Stop();
        _hotkeyClose?.Stop();
        if (_notice) EndNotice();
        SetMode(Resting);
        _hiddenByUser = true;
        UpdateShown();
        _userHide ??= new Timer();
        _userHide.Stop();
        _userHide.Interval = sec * 1000;
        _userHide.Tick -= OnUserHideEnd;
        _userHide.Tick += OnUserHideEnd;
        _userHide.Start();
    }

    void OnUserHideEnd(object? sender, EventArgs e)
    {
        _userHide?.Stop();
        if (IsDisposed || !_hiddenByUser) return;
        _hiddenByUser = false;
        UpdateShown();      // volta ao normal (tela cheia, sair da frente e auto-esconder continuam valendo) e solta a fila
        ArmAutoHide();
        CheckScreen();
    }

    // ---------- espiar a ilha escondida (0.11.0) ----------
    // Mouse no lugar da ilha escondida (sair da frente, auto-esconder, só com avisos): ela aparece FECHADA (hora e data,
    // "peek" no JS). Passar o mouse / clicar abre como sempre (conforme o modo); saiu sem abrir: some de novo em ~1,5 s.
    bool _peeking;
    int _peekOutMs;

    // Tempo com o mouse parado no topo para espiar a ilha escondida em cima das abas: segue o "esperar" (IslandHoverMs),
    // mínimo 250 ms (não abrir sem querer ao mirar nas abas); 0 = 400 ms
    static int DwellMs => AppSettings.Current.IslandHoverMs <= 0 ? 400 : Math.Max(250, AppSettings.Current.IslandHoverMs);

    void StartPeek()
    {
        _peeking = true; _peekOutMs = 0; _dwellMs = 0;
        _hiddenByAuto = false;
        _hiddenByTuck = false;
        _collapse.Stop();
        if (_mode == Mode.Tucked) SetMode(Mode.Closed);   // SetMode só mostra a janela se _hiddenByTuck ainda for true…
        UpdateShown();                                    // …e ele já foi limpo acima: mostra aqui, em todos os caminhos
        Post(new { type = "peek", on = true });
        _dwell.Start();   // continua vigiando: abriu, ou o mouse saiu
    }

    void EndPeek(bool rehide)
    {
        if (!_peeking) return;
        _peeking = false;
        Post(new { type = "peek", on = false });
        if (!rehide) return;
        if (_tuck && _mode is Mode.Closed or Mode.Idle) SetMode(Mode.Tucked);   // volta a sumir em cima das abas
        else if (AppSettings.Current.ShowMode is "idle" or "events" && !_notice) { _hiddenByAuto = true; UpdateShown(); }
        else if (!_dwellOpened) _dwell.Stop();
    }

    // Escondida em cima das abas: espia só com o mouse PARADO na borda de cima, no meio da tela (tempo do DwellMs),
    // sem botão apertado (clicar e arrastar abas nunca abre). Depois de aberta, fecha quando o mouse sai.
    void CheckDwell()
    {
        var p = Cursor.Position;
        if (_peeking)
        {
            if (_mode == Mode.Open) { _peeking = false; Post(new { type = "peek", on = false }); _dwellOpened = true; return; }   // abriu: segue como aberta
            if (_notice) { EndPeek(rehide: false); return; }   // chegou um aviso: ele manda
            var pb = Bounds; pb.Inflate(6, 6);
            if (pb.Contains(p)) { _peekOutMs = 0; return; }
            if ((_peekOutMs += _dwell.Interval) < 1500) return;
            EndPeek(rehide: true);
            return;
        }
        if (_dwellOpened)
        {
            var b = Bounds; b.Inflate(4, 4);
            if (_mode != Mode.Open || !b.Contains(p))
            {
                _dwellOpened = false;
                if (_mode == Mode.Open && !b.Contains(p)) { _hover = false; _collapse.Stop(); _collapse.Start(); }
                if (!_hiddenByTuck) _dwell.Stop();
            }
            return;
        }
        if (_hiddenByUser || EventsOnly) { _dwell.Stop(); return; }   // "só com avisos": não espia pelo mouse
        if (!_hiddenByTuck && _hiddenByAuto && !_hiddenByFullscreen)
        {
            // Escondida pela opção: espia assim que o mouse passa no lugar dela (sem precisar ficar parado), sem botão apertado
            var zone = ClosedRect();
            var scr = IslandScreen.Bounds;
            var area = AtBottom ? Rectangle.FromLTRB(zone.Left, zone.Top - 2, zone.Right, scr.Bottom)
                                : Rectangle.FromLTRB(zone.Left, scr.Top, zone.Right, zone.Bottom + 2);
            if (!area.Contains(p) || MouseButtons != MouseButtons.None) { _dwellMs = 0; return; }
            if ((_dwellMs += _dwell.Interval) < 200) return;
            StartPeek();
            return;
        }
        if (!_hiddenByTuck || _hiddenByFullscreen) { _dwell.Stop(); return; }
        var r = ClosedRect();
        bool atTop = p.X >= r.Left && p.X < r.Right && p.Y <= IslandScreen.Bounds.Top + 1;
        bool still = Math.Abs(p.X - _dwellPt.X) <= 3 && Math.Abs(p.Y - _dwellPt.Y) <= 3;
        _dwellPt = p;
        if (!atTop || !still || MouseButtons != MouseButtons.None) { _dwellMs = 0; return; }
        if ((_dwellMs += _dwell.Interval) < DwellMs) return;
        StartPeek();
    }

    void SetTuck(bool tuck)
    {
        if (tuck == _tuck) return;
        if (!AllowFlip(_tuckGuard, tuck, "recolher")) return;
        _tuck = tuck;
        if (_mode is Mode.Closed or Mode.Tucked or Mode.Idle) SetMode(Resting);
        // "Só com avisos": a janela que cobria saiu, mas a ilha não volta só por isso
        if (!tuck && EventsOnly && !_notice && !_hover && !_pointerOver && _mode != Mode.Open && !_hiddenByAuto) { _hiddenByAuto = true; UpdateShown(); }
    }

    // Lugar da ilha fechada na tela (pixels de verdade)
    Rectangle ClosedRect()
    {
        float k = DeviceDpi / 96f * _webScale;
        int w = (int)((_closedW + 2 * Ear) * k), h = (int)(ClosedH * k);
        return IslandBox(w, h, k);
    }

    // A janela da frente ocupa o lugar da ilha fechada? Ex.: navegador maximizado. Devolve a janela (ou zero).
    IntPtr ForegroundTouchingIsland()
    {
        var fg = GetForegroundWindow();
        if (fg == IntPtr.Zero || fg == Handle) return IntPtr.Zero;
        GetWindowThreadProcessId(fg, out uint pid);
        if (pid == Environment.ProcessId) return IntPtr.Zero;
        var cls = new System.Text.StringBuilder(64);
        // Não deu para ler a janela (ex.: app como administrador fechando): "não sei" = não esconde
        if (GetClassName(fg, cls, cls.Capacity) == 0) return IntPtr.Zero;
        if (IsShellPart(cls.ToString())) return IntPtr.Zero;
        if (IsCloaked(fg)) return IntPtr.Zero;   // janela "escondida" pelo Windows (app suspenso, outra área de trabalho)
        var vis = VisibleRect(fg);
        if (vis.IsEmpty) return IntPtr.Zero;
        return vis.IntersectsWith(ClosedRect()) ? fg : IntPtr.Zero;
    }

    // Área de trabalho, barras de tarefas e peças do próprio Windows (Iniciar, busca, central de notificações,
    // avisos de volume, Alt+Tab, menus, dicas) não contam: elas aparecem e somem e faziam a ilha piscar
    static bool IsShellPart(string cls) => cls is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd"
        or "Windows.UI.Core.CoreWindow" or "XamlExplorerHostIslandWindow" or "TopLevelWindowForOverflowXamlIsland"
        or "NotifyIconOverflowWindow" or "MultitaskingViewFrame" or "ForegroundStaging" or "#32768" or "tooltips_class32"
        or "NativeHWNDHost";

    // Alguma janela (não só a da frente) ocupa o lugar da ilha? Ex.: navegador maximizado atrás de uma janelinha em foco.
    // Percorre as janelas de cima para baixo (ordem Z) e para na primeira que encosta ou na área de trabalho.
    // Custo: só roda quando a conferência já rodaria (a cada 1,5 s com a ilha ligada, troca de app, janela movida ou
    // minimizada), e cada janela invisível sai na primeira pergunta. Fora da da frente, não contam janelas que não
    // pegam foco nem clique (camadas de jogos/gravadores, outras "ilhas"), janelas de ferramenta e minimizadas.
    IntPtr WindowTouchingIsland()
    {
        var fg = ForegroundTouchingIsland();
        if (fg != IntPtr.Zero || !AppSettings.Current.IslandTuck) return fg;   // opção desligada: não precisa procurar
        _touchZone = ClosedRect();
        _touchFound = IntPtr.Zero;
        _touchCount = 0;
        _touchFg = GetForegroundWindow();
        _enumProc ??= EnumTouching;
        try { EnumWindows(_enumProc, IntPtr.Zero); } catch (Exception e) { DevLog.Write("ilha: EnumWindows " + e.Message); return IntPtr.Zero; }
        return _touchFound;
    }

    Rectangle _touchZone;
    IntPtr _touchFound, _touchFg;
    int _touchCount;
    EnumWindowsProc? _enumProc;   // guardado: não cria um delegate novo a cada conferência
    readonly System.Text.StringBuilder _clsBuf = new(64);

    bool EnumTouching(IntPtr hwnd, IntPtr _)
    {
        if (++_touchCount > 600) return false;                          // segurança: nunca passa disso
        if (hwnd == Handle || hwnd == _touchFg || !IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
        int ex = GetWindowLong(hwnd, GWL_EXSTYLE);
        if ((ex & (0x80 /* TOOLWINDOW */ | 0x20 /* TRANSPARENT */ | WS_EX_NOACTIVATE)) != 0) return true;
        if (!GetWindowRect(hwnd, out var wr) || !Rectangle.FromLTRB(wr.Left, wr.Top, wr.Right, wr.Bottom).IntersectsWith(_touchZone)) return true;
        _clsBuf.Clear();
        if (GetClassName(hwnd, _clsBuf, _clsBuf.Capacity) == 0) return true;   // não deu para ler: não conta
        var cls = _clsBuf.ToString();
        if (cls is "Progman" or "WorkerW") return false;                 // chegou na área de trabalho: ninguém por cima
        if (IsShellPart(cls)) return true;
        GetWindowThreadProcessId(hwnd, out uint pid);
        if (pid == 0 || pid == Environment.ProcessId) return true;
        if (IsCloaked(hwnd)) return true;
        var vis = VisibleRect(hwnd);
        if (vis.IsEmpty || !vis.IntersectsWith(_touchZone)) return true;
        _touchFound = hwnd;
        return false;
    }

    delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc proc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

    // A ilha precisa continuar "sempre por cima". Relato de 20/11: depois de focar um app aberto como administrador
    // (PowerToys), a ilha passou a ficar atrás das janelas e só aparecia na área de trabalho, como se tivesse perdido o
    // "sempre por cima". Confere o estilo a cada conferência (uma pergunta ao Windows) e, quando o app da frente muda,
    // sobe de novo para o topo da camada "sempre por cima" (outro app pode ter se colocado acima).
    void KeepOnTop(bool raise)
    {
        if (!IsHandleCreated || !Visible) return;
        bool lost = (GetWindowLong(Handle, GWL_EXSTYLE) & 0x8 /* WS_EX_TOPMOST */) == 0;
        if (!lost && !raise) return;
        if (lost) DevLog.Write("ilha: perdeu o \"sempre por cima\"; volta ao topo");
        SetWindowPos(Handle, new IntPtr(-1) /* HWND_TOPMOST */, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0200 /* NOSIZE|NOMOVE|NOACTIVATE|NOOWNERZORDER */);
    }

    // Retângulo que aparece de verdade na tela. O GetWindowRect inclui a borda invisível do Windows 10/11 (~7 px em volta,
    // usada para redimensionar): uma janela logo abaixo da ilha "encostava" nela sem encostar.
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT value, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out int value, int size);
    static Rectangle VisibleRect(IntPtr hwnd)
    {
        if (DwmGetWindowAttribute(hwnd, 9 /* DWMWA_EXTENDED_FRAME_BOUNDS */, out RECT r, Marshal.SizeOf<RECT>()) != 0
            && !GetWindowRect(hwnd, out r)) return Rectangle.Empty;
        return Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
    }
    static bool IsCloaked(IntPtr hwnd) =>
        DwmGetWindowAttribute(hwnd, 14 /* DWMWA_CLOAKED */, out int c, sizeof(int)) == 0 && c != 0;

    // Anti-pisca: cada resposta diferente da conferência (a cada 1,5 s) mudava a ilha na hora; uma janela que entra e sai
    // do lugar dela (ou uma conferência que oscila) fazia a ilha sumir e voltar sem parar. Agora:
    // - depois de mudar, só muda de volta na conferência seguinte que passar de 2,5 s;
    // - oscilando (5 trocas seguidas com menos de 6 s entre elas), fica à vista por 15 s.
    // Antes eram "4 trocas em 30 s → 60 s à vista": quem alternava entre o navegador e outras janelas caía nisso
    // e a ilha ficava travada sem esconder (relato do Esdras, 18/11).
    sealed class FlipGuard { public DateTime At, Since, CalmUntil; public int Count; }
    readonly FlipGuard _tuckGuard = new();
    DateTime _fullAt;

    static bool AllowFlip(FlipGuard g, bool toHidden, string what)
    {
        var now = DateTime.UtcNow;
        if (now < g.CalmUntil) return !toHidden;                        // acalmando: só deixa aparecer
        if ((now - g.At).TotalMilliseconds < 2500) return false;        // acabou de mudar: espera
        if ((now - g.At).TotalSeconds > 6) g.Count = 0;                  // troca isolada (ex.: trocou de app): não conta
        if (++g.Count > 4)
        {
            g.Count = 0;
            g.CalmUntil = now.AddSeconds(15);
            DevLog.Write($"ilha: {what} trocando sem parar; fica à vista por 15 s");
            if (toHidden) return false;
        }
        g.At = now;
        return true;
    }

    // Janela encostando no lugar da ilha = a ilha recolhe (some), como em cima das abas do navegador.
    // Antes só recolhia quando a acessibilidade do Windows achava abas/menus/botões ali (Obstruction.cs), mas apps que
    // desenham a própria interface (Figma, Photoshop, Electron) não mostram nada para ela; agora vale para qualquer app
    // que chegue no topo (todos têm barra de título, menus ou abas lá em cima). Tela cheia continua sendo outra regra.
    // Opção "Sair da frente dos apps" (Configurações → Ilha): desligada, a ilha fica à vista mesmo com a janela ali.
    void CheckObstruction(IntPtr fg) => SetTuck(AppSettings.Current.IslandTuck);

    // (conferência antiga pela acessibilidade, guardada caso precise voltar)
    bool _obstructionBusy;
    string _lastKey = "";
    DateTime _lastCheck;

    void CheckObstructionUia(IntPtr fg)
    {
        GetWindowRect(fg, out var r);
        var title = new System.Text.StringBuilder(256);
        GetWindowText(fg, title, title.Capacity);
        string key = $"{fg}|{title}|{r.Left},{r.Top},{r.Right},{r.Bottom}";
        if (_obstructionBusy || (key == _lastKey && (DateTime.UtcNow - _lastCheck).TotalSeconds < 10)) return;
        _obstructionBusy = true;
        _lastKey = key;
        _lastCheck = DateTime.UtcNow;

        float k = DeviceDpi / 96f * _webScale;
        var area = ClosedRect();
        area.Inflate((int)(24 * k), 0);                                // "chegar perto" também conta
        int bandBottom = area.Bottom + (int)(6 * k);
        System.Threading.Tasks.Task.Run(() => Obstruction.Check(fg, area, bandBottom)).ContinueWith(t =>
        {
            _obstructionBusy = false;
            if (IsDisposed || t.IsFaulted) return;
            bool tuck = t.Result;
            try { BeginInvoke(new Action(() => SetTuck(tuck))); } catch { }
        });
    }

    // ---------- bateria ----------

    void OnPowerChanged(object? sender, Microsoft.Win32.PowerModeChangedEventArgs e)
    {
        if (IsDisposed) return;
        BeginInvoke(new Action(() =>
        {
            PostBattery(); CheckCharger();
            if (e.Mode == Microsoft.Win32.PowerModes.Resume)
            {
                // Acordou do sono: o gancho das teclas pode ter sido tirado pelo Windows e os monitores podem ter trocado de nome
                if (_osdOn) MediaKeys.Restart();
                ScheduleDisplayRecheck();
            }
        }));
    }

    // ---------- atividades: o que está acontecendo no PC aparece sozinho na ilha ----------
    // Carregador ligado/desligado, saída de áudio trocada (fone conectado), microfone e câmera em uso.
    // Tudo por aviso do Windows (nada fica checando). Aparecem como a faixa rápida dos indicadores.

    PowerLineStatus _lastLine = SystemInformation.PowerStatus.PowerLineStatus;

    void CheckCharger()
    {
        var p = SystemInformation.PowerStatus;
        if (p.PowerLineStatus == _lastLine || p.PowerLineStatus == PowerLineStatus.Unknown) return;
        _lastLine = p.PowerLineStatus;
        if (p.BatteryChargeStatus is BatteryChargeStatus.NoSystemBattery or BatteryChargeStatus.Unknown) return;
        bool on = p.PowerLineStatus == PowerLineStatus.Online;
        int pct = (int)Math.Round(p.BatteryLifePercent * 100);
        var lang = AppSettings.Current.Language;
        bool chargerOn = ActivityAllowed(k => k.Charger);
        MarkOsdEvent("charger", chargerOn);   // o aviso do Windows do carregador sai só na ilha (se ligado)
        if (!chargerOn) return;   // aviso do carregador desligado (0.11.0)
        ShowActivity(on ? "charging" : "battery", Strings.Get(lang, on ? "actCharging" : "actOnBattery"), $"{pct}%", pct / 100.0);
    }

    // Faixa rápida de uma atividade: não atropela aviso de verdade (água, Pomodoro...) e some com tela cheia
    void ShowActivity(string icon, string title, string text, double level = -1)
    {
        if (!_ready || _hiddenByFullscreen || _hiddenByUser) return;   // escondida pelo botão –: atividades não aparecem
        if (_notice && _noticeKind is not ("osd" or "act")) return;
        ShowNotice(icon, title, text, null, null, 2600, level, kind: "act");
    }

    // Saída de áudio padrão trocou (ex.: fone Bluetooth conectou): mostra o nome do aparelho
    sealed class OutputWatch : NAudio.CoreAudioApi.Interfaces.IMMNotificationClient
    {
        public Action<string>? DefaultChanged;
        public void OnDefaultDeviceChanged(NAudio.CoreAudioApi.DataFlow flow, NAudio.CoreAudioApi.Role role, string id)
        {
            if (flow == NAudio.CoreAudioApi.DataFlow.Render && role == NAudio.CoreAudioApi.Role.Multimedia) DefaultChanged?.Invoke(id);
        }
        public void OnDeviceStateChanged(string id, NAudio.CoreAudioApi.DeviceState state) { }
        public void OnDeviceAdded(string id) { }
        public void OnDeviceRemoved(string id) { }
        public void OnPropertyValueChanged(string id, NAudio.CoreAudioApi.PropertyKey key) { }
    }

    NAudio.CoreAudioApi.MMDeviceEnumerator? _devEnum;
    OutputWatch? _outputWatch;
    string? _lastOutput;

    void StartActivities()
    {
        try
        {
            _devEnum = new NAudio.CoreAudioApi.MMDeviceEnumerator();
            try { using var d = _devEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia); _lastOutput = d.ID; } catch { }
            _outputWatch = new OutputWatch { DefaultChanged = id => { try { BeginInvoke(new Action(() => OnOutputChanged(id))); } catch { } } };
            _devEnum.RegisterEndpointNotificationCallback(_outputWatch);
        }
        catch { }
        _privacy = new PrivacyWatch();
        _privacy.Changed += (mic, cam) => { try { BeginInvoke(new Action(() => OnPrivacy(mic, cam))); } catch { } };
        Agenda.Changed += OnAgendaChanged;
        Agenda.Alert += OnAgendaAlert;
        Weather.Changed += OnWeatherChanged;
        Devices.Changed += OnDevicesChanged;
        AiUsage.Changed += OnAiChanged;
        SystemStats.Updated += OnSysData;
        Alarms.Changed += OnAlarmsChanged;
        Alarms.Ring += OnAlarmRing;
        Devices.Connected += OnDeviceConnected;
        Devices.Low += OnDeviceLow;
    }

    // ---------- aparelhos sem fio (Devices.cs): página na ilha + aviso ao conectar e com bateria fraca ----------

    void OnDevicesChanged() { try { if (!IsDisposed) BeginInvoke(new Action(PostDevices)); } catch { } }

    void PostDevices()
    {
        if (!_ready || IsDisposed) return;
        Post(new
        {
            type = "devices",
            on = AppSettings.Current.DevicesEnabled,
            items = Devices.List.Select(d => new { id = d.Id, name = d.Name, battery = d.Battery, kind = d.Kind }).ToArray(),
            // Reconhecidos sem bateria legível ("bateria ainda não suportada"): a ilha ainda não mostra; fica para a interface
            unsupported = AppSettings.Current.DevicesEnabled ? UsbBattery.Unsupported.Select(d => new { id = d.Id, name = d.Name, battery = (int?)null, supported = false, kind = d.Kind }).ToArray() : Array.Empty<object>(),
        });
    }

    // Conectou: "Pebble K380s · Conectado · 95%" com a barrinha (no lugar do "Fone conectado" da saída de áudio)
    void OnDeviceConnected(WirelessDevice d)
    {
        try
        {
            if (IsDisposed) return;
            if (!ActivityAllowed(k => k.Devices)) return;   // aviso de aparelho conectado desligado (0.11.0)
            BeginInvoke(new Action(() => ShowActivity("dev-" + d.Kind, d.Name, Strings.Get(AppSettings.Current.Language, "devConnected").Replace("{0}", d.Battery.ToString()), d.Battery / 100.0)));
        }
        catch { }
    }

    // Bateria fraca: fica 8 s, uma vez por descida
    void OnDeviceLow(WirelessDevice d)
    {
        try
        {
            if (IsDisposed) return;
            BeginInvoke(new Action(() =>
            {
                if (!_ready || _hiddenByFullscreen) return;
                if (_notice && _noticeKind is not ("osd" or "act" or "app")) return;   // não atropela água/Pomodoro
                if (!ActivityAllowed(k => k.Devices)) return;   // aviso de bateria fraca dos aparelhos desligado
                var lang = AppSettings.Current.Language;
                ShowNotice("dev-" + d.Kind, Strings.Get(lang, "devLow"), $"{d.Name} · {d.Battery}%", null, null, 8000, d.Battery / 100.0, kind: "act");
            }));
        }
        catch { }
    }

    // ---------- uso das IAs (AiUsage.cs): página na ilha + a fixada na ilha fechada ----------

    // Pode vir de outra thread (leitura dos tokens): passa para a da janela
    void OnAiChanged() { try { if (!IsDisposed && IsHandleCreated) BeginInvoke(new Action(PostAi)); } catch { } }

    void PostAi()
    {
        if (!_ready || IsDisposed) return;
        var s = AppSettings.Current;
        Post(new { type = "ai", on = s.AiEnabled, pin = s.AiPin, tokens = s.AiTokens, bubble = s.AiBubble, data = s.AiEnabled ? AiUsage.Snapshot() : null });
    }

    // ---------- sistema (SystemStats.cs): página na ilha + o fixado na ilha fechada ----------

    void PostSys()
    {
        if (!_ready || IsDisposed) return;
        var s = AppSettings.Current;
        Post(new { type = "sys", on = s.SysEnabled, pin = s.SysPin });
    }

    // Só chega enquanto alguém olha (página aberta ou número fixado): o timer do SystemStats fica parado no resto do tempo
    void OnSysData(SystemStats.Sample x)
    {
        if (!_ready || IsDisposed) return;
        Post(new { type = "sysData", cpu = x.Cpu, gpu = x.Gpu, ram = x.Ram, ramUsed = Math.Round(x.RamUsedGb, 1), ramTotal = Math.Round(x.RamTotalGb, 1),
            disk = x.Disk, diskUsed = Math.Round(x.DiskUsedGb), diskTotal = Math.Round(x.DiskTotalGb), drive = x.Drive, temp = x.Temp, down = x.Down, up = x.Up });
    }

    // ---------- alarmes (Alarms.cs): página na ilha, o próximo na ilha fechada e o aviso na hora ----------

    void OnAlarmsChanged() { try { if (!IsDisposed && IsHandleCreated) BeginInvoke(new Action(PostAlarms)); } catch { } }

    void PostAlarms()
    {
        if (!_ready || IsDisposed) return;
        var (a, at) = Alarms.NextRing();
        Post(new
        {
            type = "alarms", on = AppSettings.Current.AlarmsEnabled,
            list = Alarms.List.Select(x => new { id = x.Id, time = x.Time, name = x.Name, days = x.Days, on = x.On }).ToArray(),
            next = at == null ? 0 : new DateTimeOffset(at.Value).ToUnixTimeMilliseconds(),
            snooze = Alarms.SnoozeUntil != null,
        });
    }

    void OnAlarmRing(Alarm a)
    {
        var lang = AppSettings.Current.Language;
        string title = a.Time, text = a.Name.Length > 0 ? a.Name : Strings.Get(lang, "alarmTitle");
        Notify("alarm", title, text, Strings.Get(lang, "alarmStop"), Alarms.StopRing, 5 * 60_000, kind: "alarm", queue: true,
            action2Label: Strings.Get(lang, "alarmSnooze").Replace("{0}", AppSettings.Current.AlarmSnoozeMin.ToString()), action2: Alarms.Snooze);
    }

    // ---------- clima (Weather.cs): página na ilha ----------

    void OnWeatherChanged(WeatherNow? w) { if (!IsDisposed) BeginInvoke(new Action(PostWeather)); }

    void PostWeather()
    {
        if (!_ready) return;
        var w = Weather.Current;
        var s = AppSettings.Current;
        // unit: o JS converte (a previsão vem sempre em °C); show: o que aparece na ilha fechada
        Post(new { type = "weather", on = w != null, weather = w, unit = Weather.Unit, show = s.WeatherShow is "icon" or "off" ? s.WeatherShow : "both" });
    }

    /// <summary>Mudaram o que aparece na ilha fechada ou a unidade (aba Clima).</summary>
    public static void WeatherOptionsChanged() => s_island?.PostWeather();

    /// <summary>Salvaram outra cidade nas configurações. Devolve o nome achado ("" = apagou, null = erro).</summary>
    public static async Task<string?> WeatherCityChangedAsync(string city)
    {
        var r = await Weather.SetCityAsync(city, IsOn);
        s_island?.PostWeather();
        return r;
    }

    // ---------- agenda (Agenda.cs): página na ilha + avisos 10 min antes e na hora ----------

    void OnAgendaChanged(IReadOnlyList<CalEvent> list) { if (!IsDisposed) BeginInvoke(new Action(PostAgenda)); }

    void PostAgenda()
    {
        if (!_ready) return;
        var now = DateTime.Now;
        var items = Agenda.Upcoming
            .Where(e => e.End > now && e.Start.Date <= now.Date.AddDays(1))
            .Take(4)
            .Select(e => new { title = e.Title, start = new DateTimeOffset(e.Start).ToUnixTimeMilliseconds(), end = new DateTimeOffset(e.End).ToUnixTimeMilliseconds(), allDay = e.AllDay })
            .ToArray();
        // Mês da página (0.13): todos os compromissos do mês passado até daqui a 3 meses, em ms (o JS monta a grade)
        var month = Agenda.Month.Select(e => new { t = e.Title, s = new DateTimeOffset(e.Start).ToUnixTimeMilliseconds(), e = new DateTimeOffset(e.End).ToUnixTimeMilliseconds(), a = e.AllDay }).ToArray();
        Post(new { type = "agenda", on = AppSettings.Current.AgendaEnabled, linked = !string.IsNullOrWhiteSpace(AppSettings.Current.CalendarUrl), events = items, month,
            fdow = (int)System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.FirstDayOfWeek });
    }

    void OnAgendaAlert(CalEvent e, bool started)
    {
        if (IsDisposed) return;
        BeginInvoke(new Action(() =>
        {
            PostAgenda();
            if (_hiddenByFullscreen) return;
            if (_notice && _noticeKind is not ("osd" or "act" or "app")) return;   // não atropela água/Pomodoro
            var lang = AppSettings.Current.Language;
            string title = started ? Strings.Get(lang, "calNow") : Strings.Get(lang, "calSoon").Replace("{0}", Agenda.SoonMin.ToString());
            ShowNotice("calendar", title, e.Title, null, null, started ? 10_000 : 8000, kind: "act");
            ChimeSound.Play();
        }));
    }

    /// <summary>Ligou/desligou a página Agenda (o mês aparece mesmo sem endereço iCal).</summary>
    public static void ApplyAgenda()
    {
        Agenda.Apply(IsOn);
        if (IsOn) s_island!.PostAgenda();
    }

    /// <summary>Salvaram outro endereço da agenda nas configurações: baixa de novo. Devolve quantos compromissos achou (-1 = erro).</summary>
    public static async Task<int> CalendarChangedAsync()
    {
        Agenda.Apply(IsOn);
        if (!IsOn || string.IsNullOrWhiteSpace(AppSettings.Current.CalendarUrl)) { s_island?.PostAgenda(); return 0; }
        return await Agenda.FetchAsync();
    }

    // ---------- notificações dos outros apps (AppNotes.cs, só na versão da Store) ----------

    AppNotifications? _appNotes;

    async Task StartAppNotesAsync()
    {
        if (_appNotes != null || !AppNotifications.Supported || !AppSettings.Current.IslandAppNotes) return;
        if (!await AppNotifications.RequestAsync()) return;
        _appNotes = new AppNotifications();
        _appNotes.Arrived += n => { try { BeginInvoke(new Action(() => OnAppNote(n))); } catch { } };
        await _appNotes.StartAsync();
    }

    void StopAppNotes()
    {
        _appNotes?.Dispose();
        _appNotes = null;
    }

    void OnAppNote(AppNote n)
    {
        if (IsDisposed || _hiddenByFullscreen) return;
        if (_notice && _noticeKind is not ("osd" or "act" or "app")) return;   // aviso do Volum na tela: não atropela
        ShowNotice("app", n.App, n.Body.Length > 0 ? (n.Title.Length > 0 ? n.Title + ": " + n.Body : n.Body) : n.Title, null, null, 6000, kind: "app", img: n.Icon);
    }

    /// <summary>Ligou/desligou as notificações dos apps nas configurações. Devolve se o Windows deu a permissão.</summary>
    public static async Task<bool> SetAppNotesAsync(bool on)
    {
        if (!on) { s_island?.StopAppNotes(); return false; }
        if (!AppNotifications.Supported) return false;
        bool ok = await AppNotifications.RequestAsync();
        if (ok && IsOn) await s_island!.StartAppNotesAsync();
        return ok;
    }

    void StopActivities()
    {
        try { if (_outputWatch != null) _devEnum?.UnregisterEndpointNotificationCallback(_outputWatch); } catch { }
        _devEnum?.Dispose();
        _devEnum = null;
        _privacy?.Dispose();
        _privacy = null;
    }

    void OnOutputChanged(string id)
    {
        if (IsDisposed || id == _lastOutput) return;
        _lastOutput = id;
        _out?.Dispose(); _out = null;   // a onda passa a ouvir a saída nova
        if (_osdOn) HookAudio();        // e os indicadores de volume também
        try
        {
            using var dev = _devEnum!.GetDevice(id);
            uint form = 0;
            try { form = Convert.ToUInt32(dev.Properties[NAudio.CoreAudioApi.PropertyKeys.PKEY_AudioEndpoint_FormFactor].Value); } catch { }
            bool phones = form is 3 /* fone */ or 5 /* headset */;
            // Fone Bluetooth: o aviso dos aparelhos (com a bateria) já saiu ou vai sair; não repete
            if (phones && AppSettings.Current.DevicesEnabled && (DateTime.Now - Devices.LastConnectAt).TotalSeconds < 6) return;
            var lang = AppSettings.Current.Language;
            bool outOn = ActivityAllowed(k => k.AudioOut);
            MarkOsdEvent("audioOut", outOn);
            if (outOn) ShowActivity(phones ? "headphones" : "speaker", Strings.Get(lang, phones ? "actHeadphones" : "actOutput"), dev.FriendlyName);
        }
        catch { }
    }

    PrivacyWatch? _privacy;
    string[] _micApps = Array.Empty<string>(), _camApps = Array.Empty<string>();

    // Microfone/câmera: pontinho na ilha enquanto algum app usa; quando um app começa a usar, avisa quem é
    void OnPrivacy(string[] mic, string[] cam)
    {
        if (IsDisposed) return;
        var lang = AppSettings.Current.Language;
        var newCam = cam.Except(_camApps).FirstOrDefault();
        var newMic = mic.Except(_micApps).FirstOrDefault();
        _micApps = mic; _camApps = cam;
        Post(new { type = "privacy", mic, cam });
        if (!ActivityAllowed(k => k.Privacy)) { }   // só os pontinhos (aviso de câmera/microfone desligado)
        else if (newCam != null) ShowActivity("camera", Strings.Get(lang, "actCamInUse"), newCam);
        else if (newMic != null) ShowActivity("mic", Strings.Get(lang, "actMicInUse"), newMic);
    }

    void PostBattery()
    {
        var p = SystemInformation.PowerStatus;
        bool present = p.BatteryChargeStatus is not (BatteryChargeStatus.NoSystemBattery or BatteryChargeStatus.Unknown)
                       && p.BatteryLifePercent <= 1;
        Post(new
        {
            type = "battery",
            present,
            percent = (int)Math.Round(p.BatteryLifePercent * 100),
            charging = p.PowerLineStatus == PowerLineStatus.Online
        });
    }

    // ---------- avisos ----------

    void ShowNotice(string icon, string title, string text, string? actionLabel, Action? action, int ms, double level = -1, string? kind = null, string? img = null,
        string? action2Label = null, Action? action2 = null)
    {
        if (_hiddenByUser)   // escondida pelo botão –: indicadores somem; avisos de verdade (agenda, Pomodoro, água) esperam
        {
            if ((kind ?? icon) is "osd" || ((kind ?? icon) is "act" && icon != "calendar")) return;
            _pending = () => ShowNotice(icon, title, text, actionLabel, action, ms, level, kind, img, action2Label, action2);
            return;
        }
        _notice = true;
        kind ??= icon;
        bool resize = _mode == Mode.Notice && _noticeKind != kind;   // trocou de um aviso para outro de outro tamanho
        _noticeKind = kind;
        if (resize) MoveTo(Mode.Notice);
        _noticeAction = action;
        _noticeAction2 = action2;
        Post(new { type = "notice", icon, kind, title, text, action = actionLabel, action2 = action2Label, level, img });
        SetMode(Mode.Notice);   // faixa fina, sem abrir a ilha inteira
        _noticeEnd.Stop();
        _noticeEnd.Interval = ms;
        _noticeEnd.Start();
    }

    void EndNotice()
    {
        _noticeEnd.Stop();
        if (!_notice) return;
        _notice = false;
        _noticeKind = "";
        _noticeAction = _noticeAction2 = null;
        Post(new { type = "notice", icon = (string?)null });
        // aberta pelo atalho e os 6 s ainda correndo: volta para a ilha aberta (o timer do atalho é que fecha)
        bool byHotkey = _hotkeyClose != null && _hotkeyClose.Enabled;
        SetMode(_hover || byHotkey || _touring ? Mode.Open : Resting);   // no meio do tour: volta para ele
    }

    // ---------- WebView2 ----------

    async Task InitAsync()
    {
        try
        {
            var env = await MixerForm.WebViewEnvAsync();
            await _web.EnsureCoreWebView2Async(env);
            var core = _web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = Program.DevMode;
            core.Settings.AreDevToolsEnabled = Program.DevMode;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.NavigationStarting += (_, e) =>
            {
                if (!e.Uri.StartsWith("https://volum.localhost/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
            };
            core.WebMessageReceived += OnWebMessage;
            var sourceRoot = Program.DevMode ? MixerForm.FindSourceWwwroot() : null;
            core.SetVirtualHostNameToFolderMapping("volum.localhost",
                sourceRoot ?? Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate("https://volum.localhost/island.html");

            _media = await MediaService.CreateAsync();
            _media.Changed += (info) => { if (!IsDisposed) BeginInvoke(new Action(() =>
            {
                bool newTrack = info != null && (info.Title != _lastMedia?.Title || info.Artist != _lastMedia?.Artist);
                _lastMedia = info;
                if (newTrack) OnEventShow();   // modo "só com avisos": música nova mostra a ilha por um tempo
                MediaKeys.PassMedia = info == null;   // sem nada tocando, as teclas de mídia seguem para o Windows (abrir o último player)
                // A capa (texto base64 de 30–200 KB) só vai quando muda: a posição da música chega a toda hora
                bool sameCover = info?.Cover != null && info.Cover == _postedCover;
                _postedCover = info?.Cover;
                Post(new { type = "media", media = sameCover ? info! with { Cover = null } : info, keepCover = sameCover });
            })); };
        }
        catch (Exception ex) { Debug.WriteLine(ex); Close(); }
    }

    void Post(object message)
    {
        if (!_ready) return;
        try { _web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message, Json)); }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

    // ---------- indicadores: Caps Lock, Num Lock, volume e microfone (como no iPhone) ----------
    // Teclado: "raw input" do Windows (a ilha recebe as teclas de qualquer app sem gancho no teclado),
    // só para ver Caps Lock e Num Lock. Volume e microfone: o Windows avisa quando mudam (sem ficar checando).
    // Liga/desliga em Configurações → Ilha (AppSettings.IslandOsd). Com o mixer aberto, não mostra (ele já mostra).

    const int OsdMs = 1600;
    NAudio.CoreAudioApi.MMDeviceEnumerator? _osdEnum;
    NAudio.CoreAudioApi.MMDevice? _osdOut, _osdMic;
    bool _osdOn, _capsDown, _numDown, _capsOn, _numOn, _lastMute, _lastMicMute;
    float _lastVol = -1;

    /// <summary>Ligou/desligou os indicadores nas configurações.</summary>
    // ---------- esconder quando não estiver em uso (opção) ----------

    // Monitor escolhido nas configurações, se não for o principal (e ainda estiver conectado)
    // Desconectado = null (a ilha vai para o principal), mas a escolha fica guardada: quando ele voltar, a ilha volta.
    static Screen? ChosenScreen()
    {
        var st = AppSettings.Current;
        var m = st.IslandMonitor;
        if (m == "other") return Screen.AllScreens.FirstOrDefault(s => !s.Primary);
        if (string.IsNullOrEmpty(m) || m == "primary") return null;
        if (m.StartsWith(@"\\.\", StringComparison.Ordinal))
        {
            // Versão antiga: guardava o nome \\.\DISPLAYn, que o Windows troca depois do sono ou ao ligar o PC.
            // Troca uma vez pela identificação do monitor de verdade (enquanto o nome ainda é o dele).
            var old = Screen.AllScreens.FirstOrDefault(s => s.DeviceName == m);
            if (old == null) return null;
            var id = MonitorId(old);
            if (id != old.DeviceName) { st.IslandMonitor = id; st.Save(); DevLog.Write($"ilha: monitor {m} guardado como {id}"); }
            return old.Primary ? null : old;
        }
        return Screen.AllScreens.FirstOrDefault(s => !s.Primary && MonitorId(s) == m);
    }

    // ---------- identificação estável do monitor ----------
    // O nome \\.\DISPLAYn é da saída da placa de vídeo e pode mudar de monitor depois do sono ou do boot. O caminho do
    // monitor (EnumDisplayDevices com EDD_GET_DEVICE_INTERFACE_NAME: "\\?\DISPLAY#DEL40F2#5&...&UID4353#{...}") traz o
    // modelo e a porta e não muda. Guardado em memória e relido quando os monitores mudam (aviso do Windows) ou quando a
    // lista de telas fica diferente.
    static string s_monSig = "";
    static Dictionary<string, string> s_monIds = new();

    /// <summary>Identificação do monitor para guardar nas configurações (ou o nome \\.\DISPLAYn, se o Windows não der).</summary>
    public static string MonitorId(Screen s)
    {
        RefreshMonitorIds();
        return s_monIds.TryGetValue(s.DeviceName, out var id) ? id : s.DeviceName;
    }

    static void RefreshMonitorIds(bool force = false)
    {
        var screens = Screen.AllScreens;
        var sig = string.Join("|", screens.Select(s => s.DeviceName + s.Bounds));
        if (!force && sig == s_monSig) return;
        var map = new Dictionary<string, string>();
        foreach (var s in screens)
            try { if (MonitorPath(s.DeviceName) is { } p) map[s.DeviceName] = p; } catch { }
        s_monIds = map;
        s_monSig = sig;
    }

    static string? MonitorPath(string adapter)
    {
        var dd = new DISPLAY_DEVICE { cb = Marshal.SizeOf<DISPLAY_DEVICE>() };
        for (uint i = 0; i < 8 && EnumDisplayDevices(adapter, i, ref dd, 1 /* EDD_GET_DEVICE_INTERFACE_NAME */); i++)
        {
            if ((dd.StateFlags & 1 /* DISPLAY_DEVICE_ACTIVE */) != 0 && dd.DeviceID.StartsWith(@"\\?\", StringComparison.Ordinal)) return dd.DeviceID;
            dd = new DISPLAY_DEVICE { cb = Marshal.SizeOf<DISPLAY_DEVICE>() };
        }
        return null;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct DISPLAY_DEVICE
    {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string device, uint index, ref DISPLAY_DEVICE dd, uint flags);

    // "Quando mostrar a ilha" (0.11.0): "idle" esconde depois de um tempo parada; "events" fica escondida e só aparece com
    // aviso, música nova ou tecla de mídia, e some de novo o mesmo tempo depois (mesmo timer do esconder; nada novo rodando)
    static bool EventsOnly => AppSettings.Current.ShowMode == "events";
    bool _pointerOver;   // modo clique: mouse em cima da ilha fechada (sem abrir)
    bool CanAutoHide => AppSettings.Current.ShowMode is "idle" or "events" && _mode is Mode.Closed or Mode.Idle && !_hover && !_pointerOver && !_notice && !_hiddenByAuto && !_peeking;

    // Algo aconteceu (música nova): no modo "só com avisos" a ilha aparece fechada e conta o tempo para sumir de novo
    void OnEventShow()
    {
        if (!EventsOnly || !_hiddenByAuto || _hiddenByFullscreen) return;
        _hiddenByAuto = false;
        UpdateShown();
        ArmAutoHide();
    }

    // Começa (ou recomeça) a contar o tempo parada; qualquer outra coisa cancela
    void ArmAutoHide()
    {
        _autoHide.Stop();
        if (!CanAutoHide) return;
        _autoHide.Interval = Math.Clamp(AppSettings.Current.IslandAutoHideSec, 1, 300) * 1000;
        _autoHide.Start();
    }

    /// <summary>Mudaram a opção de esconder ou o monitor da ilha (Configurações → Ilha).</summary>
    public static void ApplyHideAndScreen()
    {
        if (!IsOn) return;
        var isl = s_island!;
        var mode = AppSettings.Current.ShowMode;
        if (mode == "always" && isl._hiddenByAuto) { isl._hiddenByAuto = false; isl.UpdateShown(); }
        // "só com avisos": já começa escondida (sem aviso ou mouse em cima)
        else if (mode == "events" && !isl._hiddenByAuto && !isl._notice && !isl._hover && !isl._pointerOver && isl._mode != Mode.Open) { isl._hiddenByAuto = true; isl.UpdateShown(); }
        isl.ArmAutoHide();
        if (ChosenScreen() == null && isl._otherScreen != null && isl._fullWnd == IntPtr.Zero) isl._otherScreen = null;   // voltou para o principal
        isl.PostSettings();      // formato (embaixo é sempre flutuante) e a posição
        isl.Place(isl._mode);
        isl.CheckScreen();
    }

    public static void ApplyOsd()
    {
        if (!IsOn) return;
        if (AppSettings.Current.IslandOsd) { s_island!.StartOsd(); s_island.ApplyKeyHook(); } else s_island!.StopOsd();
    }

    void StartOsd()
    {
        if (_osdOn || !IsHandleCreated) return;
        _osdOn = true;
        _capsOn = Control.IsKeyLocked(Keys.CapsLock);
        _numOn = Control.IsKeyLocked(Keys.NumLock);
        RegisterKeyboard(true);
        HookAudio();
        // Teclas de volume e de mídia: só pela ilha (o aviso do Windows não aparece)
        MediaKeys.PassMedia = _lastMedia == null;
        ApplyKeyHook();
        _ = System.Threading.Tasks.Task.Run(StartBrightness);   // conectar no WMI leva um instante: fora da thread da janela
        HookFlyout();   // aviso de brilho do Windows (precisa estar na thread da janela, que recebe os avisos)
    }

    // Gancho das teclas de volume/mídia (0.11.0): só existe se pelo menos um dos dois avisos estiver ligado; com um deles
    // desligado, as teclas dele seguem para o Windows (que mostra o aviso dele), sem o Volum engolir.
    void ApplyKeyHook()
    {
        var k = AppSettings.Current.OsdKinds;
        MediaKeys.PassVolume = !k.Volume;
        MediaKeys.PassMediaAlways = !k.Media;
        bool want = _osdOn && (k.Volume || k.Media);
        if (want && !MediaKeys.Running) MediaKeys.Start(vk => { try { BeginInvoke(new Action(() => OnMediaKey(vk))); } catch { } });
        else if (!want && MediaKeys.Running) MediaKeys.Stop();
    }

    void StopOsd()
    {
        if (!_osdOn) return;
        _osdOn = false;
        RegisterKeyboard(false);
        UnhookAudio();
        MediaKeys.Stop();
        StopBrightness();
    }

    // ---------- teclas de volume e de mídia (MediaKeys.cs) ----------

    MediaInfo? _lastMedia;

    void OnMediaKey(int vk)
    {
        if (IsDisposed) return;
        // Tecla simulada por outro programa (teclado gamer, macro): o Windows já fez a ação; a ilha só mostra o indicador
        bool injected = (vk & MediaKeys.Injected) != 0;
        vk &= ~MediaKeys.Injected;
        var lang = AppSettings.Current.Language;
        if (vk is >= MediaKeys.Next and <= MediaKeys.PlayPause) MarkOsdEvent("media", OsdAllowed(k => k.Media));   // esconde o aviso do Windows
        switch (vk)
        {
            case MediaKeys.VolUp or MediaKeys.VolDown or MediaKeys.VolMute:
                if (!injected) KeyVolume(vk);   // simulada: o aviso de volume do Windows (OnVolumeNotification) já mostra
                break;
            case MediaKeys.PlayPause:
                if (!injected) _media?.PlayPause();
                bool willPlay = !(_lastMedia?.Playing ?? false);
                ShowMediaOsd(willPlay ? "play" : "pause", Strings.Get(lang, willPlay ? "osdPlay" : "osdPause"));
                break;
            case MediaKeys.Next: if (!injected) _media?.Next(); ShowMediaOsd("next", Strings.Get(lang, "osdNext")); break;
            case MediaKeys.Prev: if (!injected) _media?.Previous(); ShowMediaOsd("prev", Strings.Get(lang, "osdPrev")); break;
            case MediaKeys.StopKey: if (!injected) _media?.Stop(); ShowMediaOsd("pause", Strings.Get(lang, "osdPause")); break;
        }
    }

    // Como o Windows: 2% por toque, mudo liga/desliga, mexer no volume tira do mudo. Mostra sempre (mesmo já no 100%).
    void KeyVolume(int vk)
    {
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            var ep = dev.AudioEndpointVolume;
            if (vk == MediaKeys.VolMute) ep.Mute = !ep.Mute;
            else
            {
                ep.MasterVolumeLevelScalar = Math.Clamp(ep.MasterVolumeLevelScalar + (vk == MediaKeys.VolUp ? 0.02f : -0.02f), 0f, 1f);
                if (ep.Mute) ep.Mute = false;
            }
            _lastVol = -1;   // força mostrar (o aviso do Windows sobre a mudança chega depois e é ignorado)
            ShowVolume(ep.MasterVolumeLevelScalar, ep.Mute);
        }
        catch { }
    }

    void ShowMediaOsd(string icon, string title) { if (OsdAllowed(k => k.Media)) ShowOsd(icon, title, _lastMedia?.Title ?? "", -1); }

    // ---------- brilho da tela (notebooks): o Windows avisa pelo WMI quando muda ----------
    // A tecla de brilho não passa pelo teclado (o notebook trata direto; conferido no PC do Esdras), então não dá
    // para segurar a tecla como o volume. O aviso do Windows é uma janela do Explorer (XamlExplorerHostIslandWindow,
    // pequena, no meio, embaixo): quando ela aparece junto com uma mudança de brilho (até 1,5 s de diferença),
    // o Volum a esconde e mostra o brilho na ilha. Outros avisos do Windows nessa janela não são mexidos.
    // Em monitor de mesa o evento de brilho não existe (nada acontece).

    System.Management.ManagementEventWatcher? _bright;
    IntPtr _flyoutHook, _flyout;
    WinEventProc? _flyoutProc;   // guardado: o Windows chama este delegate enquanto o gancho existir
    IntPtr _devShowHook;          // --dev: janelas de outros processos perto de um evento
    WinEventProc? _devShowProc;
    uint _explorerPid;
    DateTime _flyoutAt = DateTime.MinValue;

    // ---------- aviso do Windows só na ilha (0.11.0) ----------
    // Cada coisa que a ilha mostra (carregador, Caps/Num Lock, volume, mudo do microfone, brilho, saída de áudio) anota a
    // hora e se o tipo está ligado. Quando o Explorer mostra a janelinha de aviso dele até 1,5 s antes ou depois de um evento
    // de tipo LIGADO, ela é escondida (sai só o da ilha). Tipo desligado: o aviso do Windows fica.
    const int OsdWindowMs = 1500;
    string _osdKind = "";             // último evento
    DateTime _osdAt = DateTime.MinValue;
    bool _osdAllowed;

    bool _flyoutLow;   // o aviso visto estava embaixo da tela (lugar do de volume/brilho)

    /// <summary>O próprio Volum mudou o volume (slider do mixer, da ilha, rodinha): não conta como evento de aviso.</summary>
    public static DateTime SelfVolumeUntil;

    // Só o aviso do carregador pode estar fora do pé da tela (build 26300); o resto tem de estar embaixo, como sempre
    static bool LooseKind(string kind) => kind == "charger";

    void MarkOsdEvent(string kind, bool allowed)
    {
        if (kind == "volume" && DateTime.UtcNow < SelfVolumeUntil) return;   // mexida do próprio Volum: não arma nada
        // Só esconde o aviso do Windows se a ilha for mesmo mostrar o dela agora (mesmas guardas do ShowOsd/ShowActivity);
        // senão (tela cheia, botão –, aviso de verdade na tela, mixer aberto) a pessoa ficaria sem retorno nenhum
        allowed = allowed && (kind is "charger" or "audioOut" ? CanShowActivityNow : CanShowOsdNow);
        _osdKind = kind; _osdAt = DateTime.UtcNow; _osdAllowed = allowed;
        if (!allowed) return;
        if ((DateTime.UtcNow - _flyoutAt).TotalMilliseconds < OsdWindowMs && (_flyoutLow || LooseKind(kind))) HideFlyout();   // o do Windows saiu antes do nosso evento
        else if (s_win10 && kind is "brightness" or "volume") FindWin10Flyout();
    }

    bool RecentOsdEvent => (DateTime.UtcNow - _osdAt).TotalMilliseconds < OsdWindowMs;

    void OnBrightness(int b)
    {
        bool on = OsdAllowed(k => k.Brightness);
        MarkOsdEvent("brightness", on);
        if (!on) return;   // aviso de brilho desligado: o do Windows aparece normal (não esconde)
        ShowOsd("bright", Strings.Get(AppSettings.Current.Language, "osdBright"), $"{b}%", b / 100.0);
    }

    // Ouve só as janelas que o Explorer mostra (o Windows avisa; nada fica checando)
    void HookFlyout()
    {
        UnhookFlyout();
        var tray = FindWindow("Shell_TrayWnd", null);
        if (tray == IntPtr.Zero) return;
        GetWindowThreadProcessId(tray, out _explorerPid);
        _flyoutProc = OnShellShow;
        _flyoutHook = SetWinEventHook(0x8002 /* EVENT_OBJECT_SHOW */, 0x8002, IntPtr.Zero, _flyoutProc, _explorerPid, 0, 0);
        // Só no --dev: também janelas de OUTROS processos perto de um evento (o aviso pode não ser do Explorer em algum build)
        if (Program.DevMode && _devShowHook == IntPtr.Zero)
        {
            _devShowProc = (_, _, h, o, _, _, _) =>
            {
                if (o != 0 || h == IntPtr.Zero || !RecentOsdEvent || (GetWindowLong(h, -16 /* GWL_STYLE */) & 0x40000000 /* WS_CHILD */) != 0) return;
                GetWindowThreadProcessId(h, out uint p);
                if (p == _explorerPid || p == Environment.ProcessId) return;
                string exe = "?";
                try { exe = System.Diagnostics.Process.GetProcessById((int)p).ProcessName; } catch { }
                var c = new System.Text.StringBuilder(64); GetClassName(h, c, c.Capacity);
                GetWindowRect(h, out var rr);
                DevLog.Write($"aviso do Windows? evento {_osdKind}: {exe} mostrou {c} em {rr.Left},{rr.Top} {rr.Right - rr.Left}×{rr.Bottom - rr.Top} (não é do Explorer: não mexe)");
            };
            _devShowHook = SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, _devShowProc, 0, 0, 0);
        }
    }

    void UnhookFlyout()
    {
        if (_flyoutHook != IntPtr.Zero) UnhookWinEvent(_flyoutHook);
        if (_devShowHook != IntPtr.Zero) UnhookWinEvent(_devShowHook);
        _devShowHook = IntPtr.Zero;
        _flyoutHook = IntPtr.Zero;
    }

    // O Explorer reiniciou? (a cada 30 s, junto com a conferência do áudio)
    void RefreshFlyoutHook()
    {
        var tray = FindWindow("Shell_TrayWnd", null);
        if (tray == IntPtr.Zero) return;
        GetWindowThreadProcessId(tray, out uint pid);
        if (pid != _explorerPid || _flyoutHook == IntPtr.Zero) HookFlyout();
    }

    void OnShellShow(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time)
    {
        if (obj != 0 || hwnd == IntPtr.Zero) return;
        bool recent = RecentOsdEvent;
        bool osd = IsOsdFlyout(hwnd, loose: true);
        bool low = osd && IsOsdFlyout(hwnd, loose: false);
        if (recent) LogShellWindow(hwnd, osd, _osdKind, _osdAllowed);   // --dev: toda janela do Explorer perto de um evento
        if (!osd) return;
        _flyout = hwnd;
        _flyoutAt = DateTime.UtcNow;
        _flyoutLow = low;
        if (recent && _osdAllowed && (low || LooseKind(_osdKind))) HideFlyout();
    }

    // O aviso do Windows 11 é uma janela "XamlExplorerHostIslandWindow" do Explorer, pequena e centralizada na horizontal.
    // Volume/brilho saem embaixo; o do carregador (build 26300) sai mais para o meio da tela, então a altura não conta mais.
    // Iniciar, busca, central de notificações, Alt+Tab e a bandeja são bem maiores (ou não ficam no centro), e de qualquer
    // forma só se esconde algo até 1,5 s depois de um evento que a ilha mostrou.
    // Windows 10: o aviso de volume/brilho é outra janela do Explorer, "NativeHWNDHost" com uma filha "DirectUIHWND",
    // estreita e alta (~65×140, mais larga com os controles de música), no canto de cima à esquerda (relato de 20/11, build 19045).
    static readonly bool s_win10 = Environment.OSVersion.Version.Build < 22000;

    // loose: aceita o aviso fora do pé da tela (só vale para o carregador); sem loose, exige o lugar do volume/brilho
    static bool IsOsdFlyout(IntPtr hwnd, bool loose = false)
    {
        var cls = new System.Text.StringBuilder(64);
        if (GetClassName(hwnd, cls, cls.Capacity) == 0) return false;
        if (!GetWindowRect(hwnd, out var r)) return false;
        float k = Math.Max(1, GetDpiForWindow(hwnd)) / 96f;
        var scr = Screen.FromHandle(hwnd).Bounds;
        int w = r.Right - r.Left, h = r.Bottom - r.Top;
        if (w <= 0 || h <= 0) return false;
        if (s_win10 && cls.ToString() == "NativeHWNDHost")
            return FindWindowEx(hwnd, IntPtr.Zero, "DirectUIHWND", null) != IntPtr.Zero
                && w > 20 * k && w < 420 * k && h > 60 * k && h < 260 * k
                && r.Left < scr.Left + 200 * k && r.Top < scr.Top + 200 * k;
        if (cls.ToString() != "XamlExplorerHostIslandWindow") return false;
        bool centered = Math.Abs((r.Left + r.Right) / 2 - (scr.Left + scr.Right) / 2) < 80 * k;
        if (!loose) return centered && w < 420 * k && h < 140 * k && r.Bottom > scr.Bottom - 220 * k;   // regra de sempre
        return centered && w < 480 * k && h < 200 * k;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string? title);

    // Windows 10: o aviso continua na tela entre duas mudanças seguidas de brilho (não "aparece" de novo, então não
    // chega aviso de janela mostrada). Procura a janela do Explorer já visível e esconde.
    void FindWin10Flyout()
    {
        IntPtr w = IntPtr.Zero;
        for (int i = 0; i < 10 && (w = FindWindowEx(IntPtr.Zero, w, "NativeHWNDHost", null)) != IntPtr.Zero; i++)
        {
            GetWindowThreadProcessId(w, out uint pid);
            if (pid != _explorerPid || !IsWindowVisible(w)) continue;
            bool osd = IsOsdFlyout(w);
            LogShellWindow(w, osd, _osdKind, _osdAllowed);
            if (!osd) continue;
            _flyout = w;
            _flyoutAt = DateTime.UtcNow;
            HideFlyout();
            return;
        }
    }

    // Só no --dev: toda janela que o Explorer mostrou até 1,5 s de um evento da ilha (para calibrar o aviso em outras versões)
    static void LogShellWindow(IntPtr hwnd, bool matched, string kind, bool allowed)
    {
        if (!Program.DevMode) return;
        var cls = new System.Text.StringBuilder(64);
        GetClassName(hwnd, cls, cls.Capacity);
        var title = new System.Text.StringBuilder(64);
        GetWindowText(hwnd, title, title.Capacity);
        GetWindowRect(hwnd, out var r);
        var scr = Screen.FromHandle(hwnd).Bounds;
        DevLog.Write($"aviso do Windows? evento {kind} ({(allowed ? "ligado" : "desligado")}): Explorer mostrou {cls} \"{title}\" em {r.Left},{r.Top} " +
                     $"{r.Right - r.Left}×{r.Bottom - r.Top} (tela {scr.Width}×{scr.Height}, dpi {GetDpiForWindow(hwnd)}, build {Environment.OSVersion.Version.Build}) → " +
                     (matched ? (allowed ? "é o aviso: escondido" : "é o aviso: fica (tipo desligado)") : "não é"));
    }
    void HideFlyout()
    {
        if (_flyout != IntPtr.Zero && IsWindowVisible(_flyout) && IsOsdFlyout(_flyout, LooseKind(_osdKind))) ShowWindow(_flyout, 0 /* SW_HIDE */);
    }

    void StartBrightness()
    {
        try
        {
            var w = new System.Management.ManagementEventWatcher(new System.Management.ManagementScope(@"root\WMI"),
                new System.Management.EventQuery("SELECT * FROM WmiMonitorBrightnessEvent"));
            w.EventArrived += (_, e) =>
            {
                int b;
                try { b = Convert.ToInt32(e.NewEvent["Brightness"]); } catch { return; }
                try { BeginInvoke(new Action(() => OnBrightness(b))); } catch { }
            };
            w.Start();
            if (_osdOn) _bright = w; else w.Dispose();   // desligaram enquanto conectava
        }
        catch { }
    }

    void StopBrightness()
    {
        UnhookFlyout();
        var w = _bright;
        _bright = null;
        if (w == null) return;
        try { w.Stop(); } catch { }
        w.Dispose();
    }

    void RegisterKeyboard(bool on)
    {
        try
        {
            var dev = new RAWINPUTDEVICE { usUsagePage = 1, usUsage = 6, dwFlags = on ? 0x100u /* INPUTSINK */ : 0x1u /* REMOVE */, hwndTarget = on ? Handle : IntPtr.Zero };
            RegisterRawInputDevices(new[] { dev }, 1, (uint)Marshal.SizeOf<RAWINPUTDEVICE>());
        }
        catch { }
    }

    // Uma tecla foi apertada em qualquer app: só interessam Caps Lock (0x14) e Num Lock (0x90)
    void OnRawKey(IntPtr hRaw)
    {
        if (!_osdOn) return;
        try
        {
            uint size = 0, header = (uint)Marshal.SizeOf<RAWINPUTHEADER>();
            GetRawInputData(hRaw, 0x10000003 /* RID_INPUT */, IntPtr.Zero, ref size, header);
            if (size == 0 || size > 256) return;
            IntPtr buf = Marshal.AllocHGlobal((int)size);
            try
            {
                if (GetRawInputData(hRaw, 0x10000003, buf, ref size, header) != size) return;
                if (Marshal.ReadInt32(buf) != 1 /* RIM_TYPEKEYBOARD */) return;
                int off = (int)header;
                ushort flags = (ushort)Marshal.ReadInt16(buf, off + 2);
                ushort vkey = (ushort)Marshal.ReadInt16(buf, off + 6);
                bool up = (flags & 1) != 0;   // RI_KEY_BREAK
                if (vkey == 0x14) OnLockKey(ref _capsDown, up, caps: true);
                else if (vkey == 0x90) OnLockKey(ref _numDown, up, caps: false);
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        catch { }
    }

    void OnLockKey(ref bool down, bool up, bool caps)
    {
        if (up) { down = false; return; }
        if (down) return;   // tecla segurada (repetição): ignora
        MarkOsdEvent(caps ? "caps" : "num", OsdAllowed(k => caps ? k.Caps : k.Num));
        down = true;
        // Espera o Windows trocar o estado e lê; se ainda não trocou, conta como trocado (apertou, trocou)
        var t = new Timer { Interval = 80 };
        t.Tick += (_, _) =>
        {
            t.Dispose();
            if (IsDisposed) return;
            bool now = Control.IsKeyLocked(caps ? Keys.CapsLock : Keys.NumLock);
            ref bool state = ref (caps ? ref _capsOn : ref _numOn);
            state = now != state ? now : !state;
            var lang = AppSettings.Current.Language;
            string key = caps ? (state ? "osdCapsOn" : "osdCapsOff") : (state ? "osdNumOn" : "osdNumOff");
            if (OsdAllowed(k => caps ? k.Caps : k.Num)) ShowOsd(caps ? "caps" : "num", Strings.Get(lang, key), "", -1);
        };
        t.Start();
    }

    void HookAudio()
    {
        UnhookAudio();
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            _osdOut = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            _lastVol = _osdOut.AudioEndpointVolume.MasterVolumeLevelScalar;
            _lastMute = _osdOut.AudioEndpointVolume.Mute;
            _osdOut.AudioEndpointVolume.OnVolumeNotification += OnOutVolume;
        }
        catch { _osdOut = null; }
        try
        {
            _osdMic = _osdEnum!.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Capture, NAudio.CoreAudioApi.Role.Console);
            _lastMicMute = _osdMic.AudioEndpointVolume.Mute;
            _osdMic.AudioEndpointVolume.OnVolumeNotification += OnMicVolume;
        }
        catch { _osdMic = null; }
    }

    void UnhookAudio()
    {
        if (_osdOut != null) { try { _osdOut.AudioEndpointVolume.OnVolumeNotification -= OnOutVolume; } catch { } _osdOut.Dispose(); _osdOut = null; }
        if (_osdMic != null) { try { _osdMic.AudioEndpointVolume.OnVolumeNotification -= OnMicVolume; } catch { } _osdMic.Dispose(); _osdMic = null; }
    }

    // A cada 30 s: se a saída ou o microfone padrão mudou, passa a ouvir o novo
    void RefreshAudioHook()
    {
        try
        {
            using var o = _osdEnum?.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            string? micId = null;
            try { using var mi = _osdEnum?.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Capture, NAudio.CoreAudioApi.Role.Console); micId = mi?.ID; } catch { }
            if (o?.ID != _osdOut?.ID || micId != _osdMic?.ID) HookAudio();
        }
        catch { }
    }

    // Avisos do Windows chegam em outra thread: passa para a da janela
    void OnOutVolume(NAudio.CoreAudioApi.AudioVolumeNotificationData d)
    {
        float v = d.MasterVolume; bool muted = d.Muted;
        try { BeginInvoke(new Action(() => ShowVolume(v, muted))); } catch { }
    }

    void OnMicVolume(NAudio.CoreAudioApi.AudioVolumeNotificationData d)
    {
        bool muted = d.Muted;
        try { BeginInvoke(new Action(() => ShowMic(muted))); } catch { }
    }

    void ShowVolume(float v, bool muted)
    {
        if (Math.Abs(v - _lastVol) < 0.004f && muted == _lastMute) return;   // nada mudou de verdade
        _lastVol = v; _lastMute = muted;
        bool volOn = OsdAllowed(k => k.Volume);
        MarkOsdEvent("volume", volOn);   // volume mudado por outro app ou teclado que não passa pelo gancho
        Post(new { type = "mute", muted });
        if ((_hover || (_hotkeyClose?.Enabled ?? false)) && _mode == Mode.Open) { Post(new { type = "volume", v, muted }); return; }   // ilha aberta: mostra dentro dela
        if (!volOn) return;   // aviso de volume desligado (0.11.0)
        var lang = AppSettings.Current.Language;
        bool silent = muted || v < 0.005f;
        ShowOsd(silent ? "volmute" : "vol", Strings.Get(lang, muted ? "osdMuted" : "osdVolume"),
            muted ? "" : $"{Math.Round(v * 100)}%", muted ? 0 : v);
    }

    // Botão de alto-falante do player: liga/desliga o mudo do som geral (saída padrão do Windows)
    void ToggleMute()
    {
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            var ep = dev.AudioEndpointVolume;
            ep.Mute = !ep.Mute;
            _lastVol = ep.MasterVolumeLevelScalar; _lastMute = ep.Mute;
            Post(new { type = "mute", muted = ep.Mute });
        }
        catch { }
    }

    // Estado do mudo para o botão do player (ao abrir a interface)
    void PostMute()
    {
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            Post(new { type = "mute", muted = dev.AudioEndpointVolume.Mute });
        }
        catch { }
    }

    // Seletor de volume da ilha: nível atual e volume escolhido (sobe tirando do mudo; tique a cada 5%, como no mixer)
    void PostVolumeLevel()
    {
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            var ep = dev.AudioEndpointVolume;
            Post(new { type = "volLevel", v = ep.MasterVolumeLevelScalar, muted = ep.Mute });
        }
        catch { }
    }

    float _tickVol = -1;
    void SetVolume(float v)
    {
        try
        {
            v = Math.Clamp(v, 0f, 1f);
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            var ep = dev.AudioEndpointVolume;
            SelfVolumeUntil = DateTime.UtcNow.AddMilliseconds(600);   // mexida do próprio Volum: não arma o esconder do aviso do Windows
            ep.MasterVolumeLevelScalar = v;
            if (ep.Mute && v > 0.005f) ep.Mute = false;
            _lastVol = v; _lastMute = ep.Mute;   // o aviso do Windows sobre essa mudança não vira indicador de novo
            if (_tickVol < 0 || Math.Abs(v - _tickVol) >= 0.05f) { _tickVol = v; if (AppSettings.Current.IslandScrollSound) TickSound.Play(); }
        }
        catch { }
    }

    // Rodinha do mouse na ilha. Mostra o nível dentro da ilha aberta (mesmo com os indicadores desligados).
    void StepVolume(int d)
    {
        try
        {
            _osdEnum ??= new NAudio.CoreAudioApi.MMDeviceEnumerator();
            using var dev = _osdEnum.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia);
            var ep = dev.AudioEndpointVolume;
            float v = Math.Clamp(ep.MasterVolumeLevelScalar + Math.Sign(d) * 0.02f, 0f, 1f);
            SelfVolumeUntil = DateTime.UtcNow.AddMilliseconds(600);   // mexida do próprio Volum: não arma o esconder do aviso do Windows
            ep.MasterVolumeLevelScalar = v;
            if (ep.Mute && d > 0) ep.Mute = false;   // subir o volume tira do mudo
            _lastVol = v; _lastMute = ep.Mute;
            Post(new { type = "volume", v, muted = ep.Mute });
            if (AppSettings.Current.IslandScrollSound) TickSound.Play();   // som da rodinha (opção, 0.11.0)
        }
        catch { }
    }

    void ShowMic(bool muted)
    {
        if (muted == _lastMicMute) return;   // só interessa quando muta ou desmuta
        _lastMicMute = muted;
        bool micOn = OsdAllowed(k => k.Volume);   // mudo do microfone segue o tipo "volume"
        MarkOsdEvent("mic", micOn);
        if (!micOn) return;
        var lang = AppSettings.Current.Language;
        ShowOsd(muted ? "micoff" : "mic", Strings.Get(lang, muted ? "osdMicOff" : "osdMicOn"), "", -1);
    }

    bool CanShowActivityNow => _ready && !_hiddenByFullscreen && !_hiddenByUser && !(_notice && _noticeKind is not ("osd" or "act"));
    bool CanShowOsdNow => _osdOn && CanShowActivityNow && !Application.OpenForms.OfType<MixerForm>().Any(mf => mf.IsOpen);

    void ShowOsd(string icon, string title, string text, double level)
    {
        if (!_osdOn || !_ready || _hiddenByFullscreen || _hiddenByUser) return;
        if (_notice && _noticeKind is not ("osd" or "act")) return;   // não atropela um aviso de verdade (água, Pomodoro...)
        foreach (Form f in Application.OpenForms)
            if (f is MixerForm mf && mf.IsOpen) return;   // com o mixer aberto, ele mesmo já mostra
        ShowNotice(icon, title, text, null, null, OsdMs, level, kind: "osd");
    }

    [StructLayout(LayoutKind.Sequential)]
    struct RAWINPUTDEVICE { public ushort usUsagePage, usUsage; public uint dwFlags; public IntPtr hwndTarget; }

    [StructLayout(LayoutKind.Sequential)]
    struct RAWINPUTHEADER { public uint dwType, dwSize; public IntPtr hDevice, wParam; }

    [DllImport("user32.dll")] static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] devices, uint count, uint size);
    [DllImport("user32.dll")] static extern uint GetRawInputData(IntPtr hRawInput, uint command, IntPtr data, ref uint size, uint headerSize);

    // ---------- mascote: aparece com o PC parado e numa passadinha a cada 30 min ----------

    const int PetIdleMin = 10, PetEveryMin = 30, PetPeekMs = 15_000;
    bool _petIdle;
    DateTime _lastPeek = DateTime.UtcNow;

    void CheckPet()
    {
        if (_osdOn) { RefreshAudioHook(); RefreshFlyoutHook(); }   // trocou a saída/microfone padrão ou o Explorer reiniciou? (mesmo relógio de 30 s)
        if (!_ready || _hiddenByFullscreen) return;
        bool idle = IdleMs() >= PetIdleMin * 60_000L;
        if (idle != _petIdle)
        {
            _petIdle = idle;
            Post(new { type = "pet", on = idle });          // parado: fica até alguém mexer
            if (!idle) _lastPeek = DateTime.UtcNow;          // voltou agora: a próxima passadinha conta daqui
            return;
        }
        if (!idle && (DateTime.UtcNow - _lastPeek).TotalMinutes >= PetEveryMin)
        {
            _lastPeek = DateTime.UtcNow;
            Post(new { type = "pet", on = true, ms = PetPeekMs });   // passadinha rápida
        }
    }

    // Há quanto tempo ninguém mexe no mouse nem no teclado
    static long IdleMs()
    {
        var info = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() };
        if (!GetLastInputInfo(ref info)) return 0;
        return (uint)Environment.TickCount - info.dwTime;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }

    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);

    // ---------- mascote: oi quando o PC liga ----------

    static bool s_greeted;   // uma vez por vez que o Volum abre

    // Abriu junto com o Windows (o PC ligou há pouco): o mascote dá bom dia / boa tarde / boa noite.
    // Abrir o Volum à mão, ou ele reiniciar para atualizar, não conta.
    void Greet()
    {
        bool justBooted = Environment.TickCount64 < 10 * 60_000;   // PC ligado há menos de 10 min
        if (s_greeted || !(justBooted || Program.TestGreeting)) return;
        s_greeted = true;
        int h = DateTime.Now.Hour;
        string key = h is >= 5 and < 12 ? "hiMorning" : h is >= 12 and < 18 ? "hiAfternoon" : "hiEvening";
        var lang = AppSettings.Current.Language;
        // Espera a ilha aparecer e o Windows assentar (no início, tudo está abrindo ao mesmo tempo)
        var t = new Timer { Interval = Program.TestGreeting ? 800 : 2500 };
        t.Tick += (_, _) =>
        {
            t.Dispose();
            if (IsDisposed || _hiddenByFullscreen) return;
            ShowNotice("greet", Strings.Get(lang, key), "", null, null, 4000);   // só a frase; depois a ilha vira o mascote
        };
        t.Start();
    }

    // Taxa de atualização do monitor onde a ilha está (60, 144, 165...): manda para a ilha quando muda de monitor.
    // As animações da ilha seguem o monitor sozinhas (requestAnimationFrame + física em passos fixos); isto é para medir.
    string _hzScreen = "";
    void PostHz()
    {
        if (!_ready) return;
        var scr = Screen.FromHandle(Handle);
        if (scr.DeviceName == _hzScreen) return;
        _hzScreen = scr.DeviceName;
        Post(new { type = "hz", hz = MonitorHz(scr) });
        PostMonitors();
    }

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential, CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    struct DEVMODE
    {
        [System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
        public int dmFields, dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
        public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
        [System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
        public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
    }
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

    static int MonitorHz(Screen s)
    {
        var dm = new DEVMODE { dmSize = (short)System.Runtime.InteropServices.Marshal.SizeOf<DEVMODE>() };
        return EnumDisplaySettings(s.DeviceName, -1 /* ENUM_CURRENT_SETTINGS */, ref dm) && dm.dmDisplayFrequency > 1 ? dm.dmDisplayFrequency : 60;
    }

    // Botão de monitor da ilha aberta: passa a ilha para o próximo monitor (da esquerda para a direita) e salva a escolha
    // (a mesma de Configurações → Ilha → Monitor)
    static List<Screen> ScreensLeftToRight() => Screen.AllScreens.OrderBy(s => s.Bounds.X).ThenBy(s => s.Bounds.Y).ToList();
    void NextMonitor()
    {
        var list = ScreensLeftToRight();
        if (list.Count < 2) return;
        int i = list.FindIndex(s => s.DeviceName == Screen.FromHandle(Handle).DeviceName);
        var next = list[(i + 1) % list.Count];
        var st = AppSettings.Current;
        st.IslandMonitor = next.Primary ? "primary" : MonitorId(next);
        st.Save();
        _hover = false;          // o mouse ficou no outro monitor: a ilha fecha lá
        _collapse.Stop();
        SetMode(Resting);
        ApplyHideAndScreen();
        BeginInvoke(PostMonitors);
    }

    void PostMonitors()
    {
        if (IsDisposed || !_ready) return;
        var list = ScreensLeftToRight();
        Post(new { type = "monitors", count = list.Count, index = list.FindIndex(s => s.DeviceName == Screen.FromHandle(Handle).DeviceName) + 1 });
    }

    bool _typing;   // digitando uma tarefa: a ilha não fecha sozinha

    // ---------- Tour das novidades (0.13.0) ----------
    // Depois de atualizar, a ilha abre sozinha uma vez e passa pelas páginas novas (o JS decide se há tour para esta
    // versão, pelo V.TOUR do shared.js, e monta a barrinha). Ela fica aberta até a pessoa terminar ou pular.
    // Espera um momento calmo: sem aviso na tela, sem tela cheia, sem estar escondida ou recolhida em cima de um app.
    bool _touring;
    Timer? _tourWait;
    static bool s_tourDone;   // já rodou (ou foi pulado) nesta execução

    void PostTour()
    {
        if (s_tourDone) return;
        Post(new { type = "tour", version = Updater.Version, seen = AppSettings.Current.TourIslandSeen });
    }

    void WantTour()
    {
        if (s_tourDone || _touring || _tourWait != null) return;
        _tourWait = new Timer { Interval = Program.TestTour ? 2500 : 6000 };   // deixa o Windows assentar e o aviso "Volum atualizado" sair
        _tourWait.Tick += (_, _) =>
        {
            _tourWait!.Interval = 3000;
            if (IsDisposed || !_ready) return;
            // Recolhida em cima de um app (navegador maximizado) abre mesmo assim, como o atalho da ilha: senão quem vive
            // com janela maximizada nunca veria o tour. Aberta (mouse em cima) espera ela fechar.
            if (_notice || _hiddenByFullscreen || _hiddenByUser || _mode == Mode.Open || _typing) return;
            if (Fullscreen.ForegroundIsFullscreen()) return;
            _tourWait.Dispose(); _tourWait = null;
            _touring = true;
            DevLog.Write("tour da ilha");
            Post(new { type = "tourStart" });
            _hiddenByAuto = false;
            _hiddenByTuck = false;
            EndPeek(rehide: false);
            UpdateShown();
            _collapse.Stop();
            SetMode(Mode.Open);
        };
        _tourWait.Start();
    }

    void EndTour()
    {
        _touring = false;
        s_tourDone = true;
        AppSettings.Current.TourIslandSeen = Updater.Version;
        AppSettings.Current.Save();
        if (_mode == Mode.Open && !_hover) { _collapse.Stop(); _collapse.Start(); }
    }

    // Teclado na página Tarefas. A ilha é WS_EX_NOACTIVATE (nunca pega o foco) e o Windows recusa o SetForegroundWindow
    // pedido depois do clique (quem recebe o clique é o processo do WebView2, não o Volum). Então, enquanto a ilha está
    // aberta na página Tarefas (o JS manda "todoArm"), ela vira uma janela que aceita foco ao ser clicada; ao sair da
    // página ou fechar, volta a não roubar o foco e devolve o foco ao app que estava na frente.
    bool _kbArmed;
    IntPtr _prevFg;
    const int GWL_EXSTYLE = -20, WS_EX_NOACTIVATE = 0x08000000;

    void SetKeyboardArmed(bool on)
    {
        if (on == _kbArmed || IsDisposed) return;
        _kbArmed = on;
        int ex = GetWindowLong(Handle, GWL_EXSTYLE);
        SetWindowLong(Handle, GWL_EXSTYLE, on ? ex & ~WS_EX_NOACTIVATE : ex | WS_EX_NOACTIVATE);
        if (!on)
        {
            _typing = false;
            if (GetForegroundWindow() == Handle && _prevFg != IntPtr.Zero && IsWindow(_prevFg)) SetForegroundWindow(_prevFg);
            _prevFg = IntPtr.Zero;
        }
    }

    void PostTodo()
    {
        if (!_ready || IsDisposed) return;
        Post(new
        {
            type = "todo",
            on = AppSettings.Current.TodoEnabled,
            items = Todo.Items.Select(i => new { id = i.Id, text = i.Text, done = i.Done, created = i.Created }).ToArray()
        });
    }

    /// <summary>Ligou/desligou a lista de tarefas nas configurações.</summary>
    public static void ApplyTodo() { if (IsOn) s_island!.PostTodo(); }

    void PostSettings()
    {
        var s = AppSettings.Current;
        Post(new
        {
            type = "settings", language = Strings.Resolve(s.Language), lite = s.LightMode, pomodoro = s.PomodoroEnabled, style = Floating ? "float" : "notch", bottom = AtBottom, skin = s.Skin, tuckLine = s.IslandTuckLine,
            // 0.11.0 (sugestões dos usuários)
            showMode = s.ShowMode, openMode = s.IslandOpenMode == "click" ? "click" : "hover", hoverMs = Math.Clamp(s.IslandHoverMs, 0, 1500),
            look = new { hideWave = s.IslandHideWave, hideBattery = s.IslandHideBattery, hideClockPlaying = s.IslandHideClockPlaying, navIcons = s.IslandNavIcons, coverBurn = s.IslandCoverBurn, coverArt = s.IslandCoverArt },
        });
    }

    // Estado do Pomodoro: a ilha conta o tempo sozinha a partir de "leftMs" (nada vem do C# a cada segundo)
    void PostPomodoro()
    {
        if (IsDisposed) return;
        var s = AppSettings.Current;
        Post(new
        {
            type = "pomodoro",
            phase = Pomodoro.Current.ToString().ToLowerInvariant(),
            paused = Pomodoro.Paused,
            leftMs = (long)Pomodoro.Left.TotalMilliseconds,
            totalMs = Pomodoro.TotalSec * 1000L,
            done = Pomodoro.Done,
            every = s.LongBreakEvery,
            focusMin = s.FocusMin
        });
    }

    void OnWaterChanged()
    {
        var w = Water.Data;
        Post(new { type = "water", water = new { enabled = w.Enabled, goalMl = w.GoalMl, cupMl = w.CupMl, todayMl = w.TodayMl, day = w.Day, goalDoneToday = Water.GoalDoneToday } });
    }

    void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            switch (root.GetProperty("type").GetString())
            {
                case "dpr":   // escala real do WebView (monitor × tamanho do texto do Windows): a janela acompanha
                {
                    double dpr = root.GetProperty("v").GetDouble();
                    float extra = (float)Math.Clamp(dpr / (DeviceDpi / 96.0), 0.5, 4.0);
                    if (Math.Abs(extra - _webScale) > 0.01f) { _webScale = extra; Place(_mode); }
                    break;
                }

                case "tourWant":   // o JS tem tour para esta versão e ainda não foi visto
                    WantTour();
                    break;
                case "tourDone":   // terminou ou pulou o tour da ilha
                    DevLog.Write("tour da ilha: fim " + (root.TryGetProperty("at", out var tia) ? tia.ToString() : ""));
                    EndTour();
                    break;
                case "tourEnable":   // botão "Ligar" do tour: liga a página nova (Sistema, Uso das IAs, Alarmes)
                    switch (root.TryGetProperty("f", out var tef) ? tef.GetString() : null)
                    {
                        case "sys": AppSettings.Current.SysEnabled = true; AppSettings.Current.Save(); ApplySys(); break;
                        case "ai": AppSettings.Current.AiEnabled = true; AppSettings.Current.Save(); ApplyAi(); break;
                        case "alarm": AppSettings.Current.AlarmsEnabled = true; AppSettings.Current.Save(); ApplyAlarms(); break;
                        case "agenda": AppSettings.Current.AgendaEnabled = true; AppSettings.Current.Save(); ApplyAgenda(); break;
                    }
                    SettingsForm.RefreshIfOpen();
                    break;

                case "aiBubbleSet":   // página IA: botão da bolha (mesma opção das configurações)
                {
                    AppSettings.Current.AiBubble = root.TryGetProperty("on", out var abo) && abo.GetBoolean();
                    AppSettings.Current.Save();
                    PostAi();
                    SettingsForm.RefreshIfOpen();
                    break;
                }

                case "aiBubble":   // a bolha da IA apareceu/sumiu/mudou de largura ao lado da ilha fechada
                {
                    int bw = Math.Clamp((int)Math.Ceiling(root.GetProperty("w").GetDouble()), 0, AiBubbleMaxW);
                    if (bw != _aiBubbleW) { _aiBubbleW = bw; Refit(_moving); }
                    break;
                }

                case "bubble":   // a bolha do Pomodoro apareceu/sumiu ao lado da ilha fechada
                {
                    bool on = root.GetProperty("on").GetBoolean();
                    if (on != _bubble) { _bubble = on; Refit(_moving); }
                    break;
                }

                case "ready":
                    _ready = true;
                    _postedCover = null;   // página (re)carregada: a próxima música manda a capa
                    if (EventsOnly && !_notice && !_hiddenByAuto) { _hiddenByAuto = true; UpdateShown(); }   // "só com avisos": começa escondida
                    PostMute();
                    PostSettings();
                    PostPomodoro();
                    PostMode();
                    PostBattery();
                    OnWaterChanged();
                    _ = _media?.RefreshAsync();
                    CheckScreen();
                    ShowPending();
                    _hzScreen = "";
                    PostHz();
                    PostAgenda();
                    PostWeather();
                    PostTodo();
                    PostDevices();
                    PostAi();
                    PostSys();
                    PostAlarms();
                    _touring = false;   // página recarregada no meio do tour: o JS pede de novo
                    PostTour();
                    _ = StartAppNotesAsync();
                    Greet();
                    break;

                case "closedW":   // largura da ilha fechada (cresce com o que estiver fixado)
                {
                    int cw = Math.Clamp((int)Math.Ceiling(root.GetProperty("w").GetDouble()), ClosedW, ClosedMaxW);
                    if (cw == _closedW) break;
                    _closedW = cw;
                    if (_mode == Mode.Closed)
                    {
                        // Chega no meio da animação de fechar: a janela continua cobrindo de onde a forma veio (a aberta),
                        // senão ela era cortada e encolhia de uma vez (Esdras, 10/12)
                        bool was = _moving;
                        _shown = SizeOf(Mode.Closed);
                        _moving = true;   // o JS anima a forma até a largura nova e manda animDone
                        Refit(was);
                    }
                    break;
                }

                case "height":   // altura da ilha aberta (muda com a página e com a água)
                    _openH = Math.Clamp((int)Math.Ceiling(root.GetProperty("h").GetDouble()), 80, 400);
                    if (_mode == Mode.Open) MoveTo(Mode.Open);
                    break;

                case "pointer":  // modo clique: mouse parado em cima da ilha fechada (não abre, mas não deixa esconder)
                    _pointerOver = root.GetProperty("on").GetBoolean();
                    _autoHide.Stop();
                    break;

                case "hover":    // mouse entrou/saiu da ilha
                    _hover = root.GetProperty("on").GetBoolean();
                    if (!_hover) _pointerOver = false;
                    // Recolhida (em cima das abas) nunca abre só por passar o mouse: enquanto ela ainda encolhia, a janela continuava
                    // grande e o mouse voltando para as abas caía em cima dela e reabria na hora (Esdras, 18/11). Abre pelo tracinho
                    // (mouse parado 3 s, "tuckClick") ou, escondida de vez, pelo mouse parado no topo (CheckDwell).
                    if (_hover && _mode == Mode.Tucked) { _collapse.Stop(); break; }
                    if (_hover && !_notice) { _collapse.Stop(); SetMode(Mode.Open); }   // com aviso na tela, fica a faixa (os botões não saem do lugar)
                    else if (!_notice) { _collapse.Stop(); _collapse.Start(); }
                    ArmAutoHide();
                    break;

                case "aiPin":   // página IA: clicou numa IA para fixar (ou soltar) na ilha fechada
                {
                    var pin = root.TryGetProperty("pin", out var ap) ? ap.GetString() ?? "none" : "none";
                    AppSettings.Current.AiPin = pin is "none" or "top" or "all" || Array.IndexOf(AiUsage.Ids, pin) >= 0 ? pin : "none";
                    AppSettings.Current.Save();
                    PostAi();
                    SettingsForm.RefreshIfOpen();
                    break;
                }

                case "hideFor":   // botão – da ilha aberta (0.11.0): some por alguns segundos e volta sozinha
                    HideFor(root.TryGetProperty("sec", out var hfs) && hfs.TryGetInt32(out var hfv) ? hfv : 10);
                    break;

                case "clickOpen":   // modo "abrir com clique" (0.11.0): o JS não manda "hover" ao passar; clicou = abre como o hover
                    if (_mode == Mode.Tucked) break;
                    _hover = true;
                    if (!_notice) { _collapse.Stop(); SetMode(Mode.Open); }
                    ArmAutoHide();
                    break;

                case "tuckClick":   // clicou no tracinho: abre (fecha de novo quando o mouse sair)
                    if (_mode == Mode.Tucked) { _hover = true; _collapse.Stop(); SetMode(Mode.Open); }
                    break;

                case "idle":     // a ilha ficou um tempo sem uso: cresce um pouco para baixo e o mascote aparece maior
                    _idle = root.GetProperty("on").GetBoolean();
                    if (_mode is Mode.Closed or Mode.Idle) SetMode(Resting);
                    break;

                case "playPause": _media?.PlayPause(); break;
                case "next": _media?.Next(); break;
                case "seek": _media?.Seek(root.GetProperty("s").GetDouble()); break;   // arrastou a barra do tempo
                case "showSource": _media?.ShowSource(); break;   // clicou na capa: traz para a frente o app que está tocando
                case "prev": _media?.Previous(); break;
                case "openMixer": OpenMixer?.Invoke(); break;
                case "openSettings":   // engrenagem da ilha aberta (ou o "+" dos alarmes, que abre direto na seção)
                    SettingsForm.ShowWindow(root.TryGetProperty("page", out var osp) && osp.GetString() is "wellbeing:alarm" ? "wellbeing:alarm" : "island");
                    break;
                case "sysWatch":   // página Sistema à vista (ilha aberta nela): mede 1×/s; saiu dela: para
                    SystemStats.SetPageVisible(root.TryGetProperty("on", out var swo) && swo.GetBoolean() && AppSettings.Current.SysEnabled);
                    break;
                case "sysPin":   // clicou num número da página Sistema: fixa (ou solta) na ilha fechada
                {
                    var sp = root.TryGetProperty("pin", out var spv) ? spv.GetString() ?? "none" : "none";
                    AppSettings.Current.SysPin = sp is "cpu" or "gpu" or "ram" or "net" ? sp : "none";
                    AppSettings.Current.Save();
                    ApplySysPin();
                    PostSys();
                    SettingsForm.RefreshIfOpen();
                    break;
                }
                case "alarmToggle":   // chave de um alarme na página Alarmes
                    if (root.TryGetProperty("id", out var ati) && ati.GetString() is { } atid && root.TryGetProperty("on", out var aton))
                    { Alarms.SetOn(atid, aton.GetBoolean()); SettingsForm.RefreshIfOpen(); }
                    break;
                case "nextMonitor": NextMonitor(); break;                       // botão de monitor da ilha aberta
                case "animDone":   // a forma parou: janela no tamanho exato (sem a folga), se não mudou de estado nesse meio-tempo
                    if (root.TryGetProperty("seq", out var sq) && sq.GetInt32() == _modeSeq) { _moving = false; Place(_mode); }
                    break;
                case "toggleMute":   // alto-falante do player: silencia / devolve o som
                    ToggleMute();
                    break;

                case "getVolume":   // abriu o seletor de volume: manda o nível atual
                    PostVolumeLevel();
                    break;

                case "setVolume":   // arrastou a barra do seletor de volume
                    SetVolume((float)root.GetProperty("v").GetDouble());
                    break;

                case "volStep":   // rodinha do mouse em cima da ilha: volume geral de 2 em 2%
                    StepVolume(root.GetProperty("d").GetInt32());
                    break;

                // Tarefas (página da ilha)
                case "todoAdd": Todo.Add(root.GetProperty("text").GetString()); break;
                case "todoToggle": Todo.Toggle(root.GetProperty("id").GetString()); break;
                case "todoRemove": Todo.Remove(root.GetProperty("id").GetString()); break;
                case "todoClear": Todo.ClearDone(); break;
                case "todoArm":     // ilha aberta na página Tarefas (ou saiu dela): aceita foco ao ser clicada
                    SetKeyboardArmed(root.GetProperty("on").GetBoolean());
                    break;
                case "todoFocus":   // campo de tarefa focado: a ilha não fecha enquanto a pessoa digita
                    _typing = root.GetProperty("on").GetBoolean();
                    // Só pede o teclado se a ilha ainda não estiver na frente (o clique já ativa a ilha na página Tarefas).
                    // Mexer no foco de novo fazia o campo perder o foco por um instante.
                    if (_typing && GetForegroundWindow() != Handle)
                    {
                        var fg = GetForegroundWindow();
                        if (fg != IntPtr.Zero) _prevFg = fg;
                        SetForegroundWindow(Handle);
                        _web.Focus();
                    }
                    else if (!_hover) { _collapse.Stop(); _collapse.Start(); }
                    break;

                case "waterAdd":
                    Water.Add(root.GetProperty("ml").GetInt32());
                    break;

                case "noticeAction":   // botão principal do aviso (ex.: "Bebi um copo")
                    var act = _noticeAction;
                    EndNotice();
                    act?.Invoke();
                    break;

                case "noticeAction2":   // segundo botão do aviso (ex.: "Soneca" do alarme)
                    var act2 = _noticeAction2;
                    EndNotice();
                    act2?.Invoke();
                    break;

                case "noticeClose":
                    EndNotice();
                    break;

                case "fps":   // quadros que a animação da ilha consegue (só para o log do --dev)
                    DevLog.Write($"ilha: animação a {root.GetProperty("fps").GetInt32()} fps num monitor de {root.GetProperty("hz").GetInt32()} Hz");
                    break;

                // Pomodoro (página Foco da ilha)
                case "pomoStart": Pomodoro.Start(); break;
                case "pomoPause": Pomodoro.Pause(); break;
                case "pomoResume": Pomodoro.Resume(); break;
                case "pomoSkip": Pomodoro.Skip(); break;
                case "pomoStop": Pomodoro.Stop(); break;
            }
        }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            foreach (var h in new[] { _winEventHook, _moveHook, _minHook }) if (h != IntPtr.Zero) UnhookWinEvent(h);
            Microsoft.Win32.SystemEvents.DisplaySettingsChanged -= OnDisplayChanged;
            Microsoft.Win32.SystemEvents.SessionSwitch -= OnSessionSwitch;
            _displayRecheck.Dispose();
            Water.Changed -= OnWaterChanged;
            Todo.Changed -= PostTodo;
            Pomodoro.Changed -= PostPomodoro;
            Microsoft.Win32.SystemEvents.PowerModeChanged -= OnPowerChanged;
            _media?.Dispose();
            _collapse.Dispose();
            _noticeEnd.Dispose();
            _watch.Dispose();
            _soundTimer.Dispose();
            _petTimer.Dispose();
            _dwell.Dispose();
            _autoHide.Dispose();
            _hotkeyClose?.Dispose();
            _userHide?.Dispose();
            StopOsd();
            StopActivities();
            StopAppNotes();
            Agenda.Changed -= OnAgendaChanged;
            Agenda.Alert -= OnAgendaAlert;
            Weather.Changed -= OnWeatherChanged;
            Devices.Changed -= OnDevicesChanged;
            AiUsage.Changed -= OnAiChanged;
            SystemStats.Updated -= OnSysData;
            SystemStats.SetPageVisible(false);
            Alarms.Changed -= OnAlarmsChanged;
            Alarms.Ring -= OnAlarmRing;
            Devices.Connected -= OnDeviceConnected;
            Devices.Low -= OnDeviceLow;
            _osdEnum?.Dispose();
            _out?.Dispose();
            _enum?.Dispose();
        }
        base.Dispose(disposing);
    }

    // ---------- Windows ----------

    delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    struct MARGINS { public int Left, Right, Top, Bottom; }

    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string? title);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd, int index, int value);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, System.Text.StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, System.Text.StringBuilder text, int max);
    [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref MARGINS margins);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
}
