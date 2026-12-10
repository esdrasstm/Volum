using System;
using System.Linq;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Volum;

/// <summary>
/// Janela de configurações (engrenagem do mixer ou menu da bandeja): tema, idioma, iniciar com o Windows,
/// modo leve, atalho, lembrete de água e "Sobre". A interface é o settings.html da wwwroot.
/// Uma janela normal do Windows (com barra de título); só existe enquanto está aberta: ao fechar,
/// o WebView2 dela é descartado e a memória volta.
/// </summary>
sealed class SettingsForm : Form
{
    static SettingsForm? s_open;

    static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    readonly WebView2 _web = new();
    readonly AppSettings _settings = AppSettings.Current;   // a mesma do mixer

    /// <summary>Abre a janela (ou traz para a frente, se já estiver aberta).</summary>
    /// <param name="page">Seção para abrir direto (ex.: "support", pelo coração do mixer); nada = a última/Geral.</param>
    public static void ShowWindow(string? page = null)
    {
        if (s_open != null && !s_open.IsDisposed)
        {
            if (s_open.WindowState == FormWindowState.Minimized) s_open.WindowState = FormWindowState.Normal;
            if (page != null) s_open.Post(new { type = "page", page });
            s_open.Activate();
            return;
        }
        DevLog.Write("settings: abrir");
        s_pendingPage = page;
        s_open = new SettingsForm();
        s_open.Show();
        s_open.Activate();
    }

    /// <summary>O mixer mudou a ordem/ocultas: a janela de configurações aberta recebe o settings de novo
    /// (senão a lista "ocultas" dela fica velha).</summary>
    public static void RefreshIfOpen()
    {
        var f = s_open;
        if (f == null || f.IsDisposed || !f.IsHandleCreated) return;
        try { f.BeginInvoke(new Action(() => { if (!f.IsDisposed) f.PostSettings(); })); } catch { }
    }

    static string? s_pendingPage;   // seção pedida antes de a página carregar

    SettingsForm()
    {
        float k = DeviceDpi / 96f;
        Text = $"Volum — {Strings.Get(_settings.Language, "settings")}";
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size((int)(820 * k), (int)(640 * k));
        MinimumSize = new Size((int)(600 * k), (int)(520 * k));   // abaixo de ~700 px o menu vira só ícones (CSS)
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

        // Fundo da cor da página, para não piscar branco enquanto o WebView2 carrega
        var bg = IsDark() ? Color.FromArgb(0x1A, 0x1A, 0x1D) : Color.FromArgb(0xF4, 0xF3, 0xF0);   // conteúdo: Charcoal Ink / Alabaster
        BackColor = bg;
        _web.DefaultBackgroundColor = bg;
        _web.Dock = DockStyle.Fill;
        Controls.Add(_web);

        Water.Changed += OnWaterChanged;
        Pomodoro.Changed += OnPomodoroChanged;
        Devices.Changed += OnDevicesChanged;
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
        _ = InitAsync();
    }

    bool IsDark() => _settings.Theme == ThemeMode.System ? MixerForm.WindowsIsDark() : _settings.Theme == ThemeMode.Dark;

    // Barra de título clara ou escura, acompanhando o tema
    void ApplyTitleBar()
    {
        if (!IsHandleCreated) return;
        try
        {
            int dark = IsDark() ? 1 : 0;
            DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));   // DWMWA_USE_IMMERSIVE_DARK_MODE
            // Barra de título e borda na cor do menu lateral (Charcoal Ink #141416 / Alabaster #FAFAF8; Windows 11, no 10 é
            // ignorado). COLORREF = 0x00BBGGRR
            int caption = dark == 1 ? 0x00161414 : 0x00F8FAFA, border = dark == 1 ? 0x00282626 : 0x00E2E7E9;
            DwmSetWindowAttribute(Handle, 35, ref caption, sizeof(int));   // DWMWA_CAPTION_COLOR
            DwmSetWindowAttribute(Handle, 34, ref border, sizeof(int));    // DWMWA_BORDER_COLOR
        }
        catch { }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyTitleBar();
    }

    async Task InitAsync()
    {
        try
        {
            DevLog.Write("settings: janela criada");
            var env = await MixerForm.WebViewEnvAsync();
            DevLog.Write("settings: ambiente");
            await _web.EnsureCoreWebView2Async(env);
            DevLog.Write("settings: webview pronto");
            var core = _web.CoreWebView2;
            core.NavigationCompleted += (_, _) => DevLog.Write("settings: página carregada");
            core.Settings.AreDefaultContextMenusEnabled = Program.DevMode;
            core.Settings.AreDevToolsEnabled = Program.DevMode;
            core.Settings.AreBrowserAcceleratorKeysEnabled = Program.DevMode;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.NavigationStarting += (_, e) =>
            {
                if (!e.Uri.StartsWith("https://volum-config.localhost/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
            };
            core.WebMessageReceived += OnWebMessage;

            var sourceRoot = Program.DevMode ? MixerForm.FindSourceWwwroot() : null;
            // Endereço próprio, num processo separado do mixer (que fica suspenso); ".localhost": ver MixerForm.WebViewEnvAsync
            core.SetVirtualHostNameToFolderMapping("volum-config.localhost",
                sourceRoot ?? Path.Combine(AppContext.BaseDirectory, "wwwroot"), CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate("https://volum-config.localhost/settings.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(Strings.Get(_settings.Language, "webviewError") + "\n\n" + ex.Message,
                "Volum", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
        }
    }

    async Task CheckUpdateAsync()
    {
        string state;
        string? version = null;
        if (Updater.IsStore) state = await StoreUpdate.CheckNowAsync();
        else (state, version) = await Updater.CheckNowAsync();
        if (!IsDisposed) Post(new { type = "update", state, version, store = Updater.IsStore });
    }

    void Post(object message)
    {
        try { _web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message, Json)); }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

    async Task SetAppNotesAsync(bool want)
    {
        bool ok = await IslandForm.SetAppNotesAsync(want);
        _settings.IslandAppNotes = want && ok;
        _settings.Save();
        if (!IsDisposed) Post(new { type = "appNotes", on = _settings.IslandAppNotes, denied = want && !ok });
    }

    async Task SetWeatherAsync(string city)
    {
        string? place = await IslandForm.WeatherCityChangedAsync(city);
        if (!IsDisposed) Post(new { type = "weatherCity", place, empty = city.Length == 0, error = place == null ? Weather.LastError : "" });
    }

    async Task SetCalendarAsync(string url)
    {
        _settings.CalendarUrl = url;
        _settings.Save();
        int n = await IslandForm.CalendarChangedAsync();
        if (!IsDisposed) Post(new { type = "calendar", count = n, empty = url.Length == 0, error = n < 0 ? Agenda.LastError : "" });
    }

    void PostSettings()
    {
        var w = Water.Data;
        Post(new
        {
            type = "settings",
            theme = _settings.Theme.ToString().ToLowerInvariant(),
            language = Strings.Resolve(_settings.Language),
            languagePref = Strings.Normalize(_settings.Language),
            autostart = AutoStart.IsEnabled,
            lite = _settings.LightMode,
            ratePrompt = RatePrompt.ShouldShow,   // 0.12.0: "Curtindo o Volum?"
            skin = _settings.Skin,
            systemDark = MixerForm.WindowsIsDark(),
            hotkey = new { mods = _settings.HotkeyMods, key = _settings.HotkeyKey },
            // 0.11.0 (sugestões dos usuários)
            islandShow = _settings.ShowMode,
            autoHideSec = _settings.IslandAutoHideSec,
            openMode = _settings.IslandOpenMode == "click" ? "click" : "hover",
            hoverMs = _settings.IslandHoverMs,
            islandHotkey = new { mods = _settings.IslandHotkeyMods, key = _settings.IslandHotkeyKey },
            osdKinds = _settings.OsdKinds.ToJs(),
            scrollSound = _settings.IslandScrollSound,
            look = new { hideWave = _settings.IslandHideWave, hideBattery = _settings.IslandHideBattery, hideClockPlaying = _settings.IslandHideClockPlaying, navIcons = _settings.IslandNavIcons, coverBurn = _settings.IslandCoverBurn, coverArt = _settings.IslandCoverArt },
            trayIcon = _settings.TrayIcon,
            mixerHidden = _settings.MixerHidden.Select(h => new { id = h.Id, name = h.Name }).ToArray(),
            mixerOrder = _settings.MixerOrder.ToArray(),   // ordem salva (a página Mixer ordena por ela e junta os ids de apps fechados ao salvar)
            water = new { enabled = w.Enabled, goalMl = w.GoalMl, intervalMin = w.IntervalMin, cupMl = w.CupMl, todayMl = w.TodayMl, sound = w.Sound, nextAt = Water.NextInMin, day = w.Day, goalDoneToday = Water.GoalDoneToday },
            version = Updater.Version,
            store = Updater.IsStore,
            brazil = Support.InBrazil,
            island = _settings.IslandEnabled,
            islandStyle = _settings.IslandStyle == "float" ? "float" : "notch",
            appNotes = _settings.IslandAppNotes && AppNotifications.Supported,
            appNotesSupported = AppNotifications.Supported,
            calendarUrl = _settings.CalendarUrl ?? "",
            agendaOn = _settings.AgendaEnabled,
            weatherCity = _settings.WeatherCity ?? "",
            weatherShow = _settings.WeatherShow,
            weatherUnit = _settings.WeatherUnit,
            ai = new { on = _settings.AiEnabled, pin = _settings.AiPin, tokens = _settings.AiTokens, bubble = _settings.AiBubble, apps = AiUsage.AppList() },
            sys = new { on = _settings.SysEnabled, pin = _settings.SysPin },
            tourSeen = _settings.TourSettingsSeen,   // tour das novidades (0.13.0): o JS decide pelo V.TOUR
            alarms = new { on = _settings.AlarmsEnabled, sound = _settings.AlarmSound, snooze = _settings.AlarmSnoozeMin,
                list = Alarms.List.Select(x => new { id = x.Id, time = x.Time, name = x.Name, days = x.Days, on = x.On }).ToArray() },
            focus = new
            {
                pomodoro = _settings.PomodoroEnabled,
                focusMin = _settings.FocusMin,
                shortMin = _settings.ShortBreakMin,
                longMin = _settings.LongBreakMin,
                every = _settings.LongBreakEvery,
                pomoSound = _settings.PomodoroSound,
                osd = _settings.IslandOsd,
                otherScreen = _settings.IslandOtherScreen,
                tuck = _settings.IslandTuck,
                todo = _settings.TodoEnabled,
                devices = _settings.DevicesEnabled,
                tuckLine = _settings.IslandTuckLine,
                autoHide = _settings.IslandAutoHide,
                autoHideSec = _settings.IslandAutoHideSec,
                monitor = _settings.IslandMonitor is { } im && im.StartsWith(@"\\.\") && Screen.AllScreens.FirstOrDefault(s => s.DeviceName == im) is { } os
                    ? (os.Primary ? "primary" : IslandForm.MonitorId(os)) : _settings.IslandMonitor ?? "primary",   // nome antigo \\.\DISPLAYn: mostra pelo novo
                // Monitores da esquerda para a direita (o principal vira "primary"), para os botões da página Ilha
                monitors = Screen.AllScreens.OrderBy(s => s.Bounds.X).ThenBy(s => s.Bounds.Y)
                    .Select(s => new { id = s.Primary ? "primary" : IslandForm.MonitorId(s), primary = s.Primary, w = s.Bounds.Width, h = s.Bounds.Height }).ToArray(),
                screens = Screen.AllScreens.Length,
                posH = _settings.IslandPosH,
                posV = _settings.IslandPosV,
                standUp = _settings.StandUpEnabled,
                standMin = _settings.StandUpMin
            }
        });
    }

    // ---------- página Mixer das configurações: áudio só enquanto ela pede ----------
    // O AudioService (objetos COM do áudio) é criado no primeiro pedido e solto 5 s depois do último
    // (ou ao fechar a janela): com a página fechada, nada fica aberto.
    AudioService? _audio;
    System.Windows.Forms.Timer? _audioIdle;
    readonly System.Collections.Generic.HashSet<string> _iconsSent = new();   // ícones dos apps: não precisa mandar

    AudioService? MixerAudio()
    {
        try { _audio ??= new AudioService(_iconsSent, listenMic: false); }
        catch (Exception ex) { Debug.WriteLine(ex); return null; }
        if (_audioIdle == null)
        {
            _audioIdle = new System.Windows.Forms.Timer { Interval = 5000 };
            _audioIdle.Tick += (_, _) => DropAudio();
        }
        _audioIdle.Stop();
        _audioIdle.Start();
        return _audio;
    }

    void DropAudio()
    {
        _audioIdle?.Stop();
        try { _audio?.Dispose(); } catch { }
        _audio = null;
    }

    void PostMixerState()
    {
        var a = MixerAudio();
        if (a == null) return;
        try
        {
            var s = a.Snapshot();
            var rows = new System.Collections.Generic.List<object> { new { id = "__master", name = "", v = s.Master.Volume, muted = s.Master.Muted } };
            rows.AddRange(s.Apps.Select(x => (object)new { id = x.Id, name = x.Name, v = x.Volume, muted = x.Muted }));
            if (s.Mic != null) rows.Add(new { id = "__mic", name = "", v = s.Mic.Volume, muted = s.Mic.Muted });
            Post(new { type = "mixerState", master = s.Master.Volume, muted = s.Master.Muted, rows });
        }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

    // Pomodoro de hoje (página Bem-estar): ao abrir e a cada troca de fase
    void PostFocusToday()
    {
        string phase = Pomodoro.Current switch { Pomodoro.Phase.Focus => "focus", Pomodoro.Phase.Short => "short", Pomodoro.Phase.Long => "long", _ => "idle" };
        Post(new { type = "focusToday", cycles = Pomodoro.CyclesToday, phase, leftMin = (int)Math.Ceiling(Pomodoro.Left.TotalMinutes) });
    }

    void OnPomodoroChanged() { if (!IsDisposed && IsHandleCreated) try { BeginInvoke(new Action(PostFocusToday)); } catch { } }

    // Aparelhos sem fio (página Conexões): quantos aparecem e quantos com bateria
    void PostDevicesSummary()
    {
        int with = Devices.List.Count;
        Post(new { type = "devicesSummary", count = with + UsbBattery.Unsupported.Count, withBattery = with });
    }

    void OnDevicesChanged() { if (!IsDisposed && IsHandleCreated) try { BeginInvoke(new Action(PostDevicesSummary)); } catch { } }

    void OnWaterChanged()
    {
        var w = Water.Data;
        if (!IsDisposed) Post(new { type = "water", water = new { enabled = w.Enabled, goalMl = w.GoalMl, intervalMin = w.IntervalMin, cupMl = w.CupMl, todayMl = w.TodayMl, sound = w.Sound, nextAt = Water.NextInMin, day = w.Day, goalDoneToday = Water.GoalDoneToday } });
    }

    // Trocou o tema do Windows com a janela aberta
    void OnUserPreferenceChanged(object? sender, Microsoft.Win32.UserPreferenceChangedEventArgs e)
    {
        if (e.Category != Microsoft.Win32.UserPreferenceCategory.General || IsDisposed) return;
        BeginInvoke(new Action(() =>
        {
            ApplyTitleBar();
            Post(new { type = "systemTheme", dark = MixerForm.WindowsIsDark() });
        }));
    }

    void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            switch (root.GetProperty("type").GetString())
            {
                case "painted":
                    DevLog.Write("settings: desenhada " + root.ToString());
                    break;

                case "ready":
                    DevLog.Write("settings: ready (JS)");
                    PostSettings();
                    if (s_pendingPage != null) { Post(new { type = "page", page = s_pendingPage }); s_pendingPage = null; }
                    PostFocusToday();
                    PostDevicesSummary();
                    break;

                // ---------- janela nova (variante C, contrato-config-c.md) ----------
                case "getMixerState":   // página Mixer na tela (o JS pede ao abrir e a cada 2 s)
                    PostMixerState();
                    break;

                case "setAppVolume":    // mesmo efeito do slider do mixer
                {
                    string id = root.GetProperty("id").GetString() ?? "";
                    if (id == "__master") IslandForm.SelfVolumeUntil = DateTime.UtcNow.AddMilliseconds(600);   // não é aviso
                    MixerAudio()?.SetVolume(id, Math.Clamp((float)root.GetProperty("v").GetDouble(), 0f, 1f));
                    break;
                }

                case "setAppMute":
                    MixerAudio()?.SetMute(root.GetProperty("id").GetString() ?? "", root.GetProperty("muted").GetBoolean());
                    break;

                case "setMixerLayout":  // arrastou/ocultou linhas pela página Mixer (o mixer aberto se atualiza)
                    if (root.TryGetProperty("order", out var lord) && lord.ValueKind == JsonValueKind.Array)
                        _settings.MixerOrder = lord.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length is > 0 and <= 200).Distinct().Take(200).ToList();
                    if (root.TryGetProperty("hidden", out _)) _settings.MixerHidden = MixerForm.ReadHidden(root);
                    _settings.Save();
                    MixerForm.LayoutChanged();
                    break;

                case "waterAdd":        // + / − copo pela página Bem-estar
                    if (root.TryGetProperty("ml", out var wml) && wml.TryGetInt32(out var ml)) Water.Add(Math.Clamp(ml, -1000, 1000));
                    break;

                case "openMixer":       // menu "Volum ⌄" do cabeçalho
                    TrayController.OpenMixer();
                    break;

                case "openIsland":      // abre a ilha aberta, como o atalho da ilha
                    IslandForm.OpenFromSettings();
                    break;

                case "getDevicesSummary":
                    PostDevicesSummary();
                    break;

                case "setTheme":   // vale para o mixer na próxima vez que ele abrir
                    if (Enum.TryParse<ThemeMode>(root.GetProperty("mode").GetString(), true, out var mode))
                    {
                        _settings.Theme = mode;
                        _settings.Save();
                        ApplyTitleBar();
                    }
                    break;

                case "setLanguage":   // a ilha muda na hora; o menu da bandeja e o mixer leem na próxima vez que abrirem
                    _settings.Language = Strings.Normalize(root.GetProperty("lang").GetString());
                    _settings.Save();
                    Text = $"Volum — {Strings.Get(_settings.Language, "settings")}";
                    Post(new { type = "language", language = Strings.Resolve(_settings.Language), languagePref = _settings.Language });
                    IslandForm.ApplyStyle();
                    break;

                case "setSkin":   // Temas: a ilha muda na hora; o mixer na próxima vez que abrir
                    if (root.TryGetProperty("skin", out var sk) && sk.GetString() is "default" or "christmas" or "snowy" or "candy" or "sleigh" or "glass" or "miami" or "sunset")
                    {
                        _settings.Skin = sk.GetString()!;
                        _settings.Save();
                        IslandForm.ApplyStyle();
                    }
                    break;

                case "setLightMode":
                    _settings.LightMode = root.GetProperty("enabled").GetBoolean();
                    _settings.Save();
                    break;

                case "setAutostart":
                    AutoStart.Set(root.GetProperty("enabled").GetBoolean());
                    break;

                case "hotkeyRecord":   // começou/cancelou a gravação de um atalho novo
                    // pausa os DOIS atalhos (mixer e ilha): senão apertar o outro faz a ação dele e o gravador nem vê as teclas
                    if (root.GetProperty("on").GetBoolean()) { GlobalHotkey.Pause(); GlobalHotkey.Island.Pause(); }
                    else { GlobalHotkey.Resume(); GlobalHotkey.Island.Resume(); }
                    break;

                case "setHotkey":      // gravou um atalho novo (key 0 = desligar)
                {
                    uint mods = root.GetProperty("mods").GetUInt32(), key = root.GetProperty("key").GetUInt32();
                    bool ok = !(key != 0 && mods == _settings.IslandHotkeyMods && key == _settings.IslandHotkeyKey)   // não pode ser igual ao da ilha
                              && GlobalHotkey.Set(mods, key);
                    if (ok)
                    {
                        _settings.HotkeyMods = mods;
                        _settings.HotkeyKey = key;
                        _settings.Save();
                    }
                    else GlobalHotkey.Set(_settings.HotkeyMods, _settings.HotkeyKey);   // em uso por outro app: volta o antigo
                    GlobalHotkey.Island.Resume();   // a gravação pausou os dois: volta o da ilha também
                    Post(new { type = "hotkey", ok, mods = _settings.HotkeyMods, key = _settings.HotkeyKey });
                    break;
                }

                case "setWater":   // lembrete de água
                    Water.Configure(
                        root.GetProperty("enabled").GetBoolean(),
                        root.GetProperty("goalMl").GetInt32(),
                        root.GetProperty("intervalMin").GetInt32(),
                        root.GetProperty("cupMl").GetInt32(),
                        !root.TryGetProperty("sound", out var snd) || snd.GetBoolean());
                    break;

                case "testWater":   // "Testar aviso": mostra o lembrete de água agora (pela ilha, se ligada)
                    Water.Test();
                    break;

                case "setIsland":   // liga/desliga a ilha no topo da tela
                    _settings.IslandEnabled = root.GetProperty("enabled").GetBoolean();
                    _settings.Save();
                    IslandForm.Apply(_settings.IslandEnabled);
                    break;

                case "setAppNotes":   // notificações dos outros apps na ilha (só Store): o Windows pede a permissão
                {
                    _ = SetAppNotesAsync(root.GetProperty("on").GetBoolean());   // continua nesta thread (a da janela)
                    break;
                }

                case "setWeatherOpts":   // aba Clima: o que aparece na ilha fechada e a unidade
                    if (root.TryGetProperty("show", out var wsh) && wsh.GetString() is "both" or "icon" or "off") _settings.WeatherShow = wsh.GetString()!;
                    if (root.TryGetProperty("unit", out var wu) && wu.GetString() is "auto" or "c" or "f") _settings.WeatherUnit = wu.GetString()!;
                    _settings.Save();
                    IslandForm.WeatherOptionsChanged();
                    break;

                case "setWeather":   // cidade do clima: procura e baixa a previsão para conferir
                    _ = SetWeatherAsync((root.GetProperty("city").GetString() ?? "").Trim());
                    break;

                case "setCalendar":   // endereço iCal da agenda: salva e baixa para conferir
                {
                    _ = SetCalendarAsync((root.GetProperty("url").GetString() ?? "").Trim());
                    break;
                }

                case "setIslandStyle":   // formato da ilha: grudada no topo ou flutuante
                    _settings.IslandStyle = root.GetProperty("style").GetString() == "float" ? "float" : "notch";
                    _settings.Save();
                    IslandForm.ApplyStyle();
                    break;

                case "setFocus":   // Pomodoro e aviso de levantar (página Ilha)
                    int Get(string key, int def, int min, int max) =>
                        root.TryGetProperty(key, out var v) && v.TryGetInt32(out var n) ? Math.Clamp(n, min, max) : def;
                    _settings.PomodoroEnabled = root.GetProperty("pomodoro").GetBoolean();
                    _settings.FocusMin = Get("focusMin", 25, 5, 120);
                    _settings.ShortBreakMin = Get("shortMin", 5, 1, 30);
                    _settings.LongBreakMin = Get("longMin", 15, 5, 60);
                    _settings.LongBreakEvery = Get("every", 4, 2, 8);
                    if (root.TryGetProperty("pomoSound", out var ps) && Array.IndexOf(PomodoroSound.Names, ps.GetString()) >= 0)
                        _settings.PomodoroSound = ps.GetString()!;
                    _settings.StandUpEnabled = root.GetProperty("standUp").GetBoolean();
                    if (root.TryGetProperty("osd", out var osd)) _settings.IslandOsd = osd.GetBoolean();
                    if (root.TryGetProperty("otherScreen", out var os)) _settings.IslandOtherScreen = os.GetBoolean();
                    if (root.TryGetProperty("tuck", out var tk)) _settings.IslandTuck = tk.GetBoolean();
                    if (root.TryGetProperty("todo", out var td)) _settings.TodoEnabled = td.GetBoolean();
                    bool devBefore = _settings.DevicesEnabled;
                    if (root.TryGetProperty("devices", out var dv)) _settings.DevicesEnabled = dv.GetBoolean();
                    bool lineBefore = _settings.IslandTuckLine;
                    if (root.TryGetProperty("tuckLine", out var tl)) _settings.IslandTuckLine = tl.GetBoolean();
                    // "autoHide" antigo: agora vem pelo setIslandShow (modo always/idle/events)
                    if (root.TryGetProperty("autoHide", out var ah) && _settings.ShowMode != "events" && !root.TryGetProperty("islandShow", out _)) _settings.ShowMode = ah.GetBoolean() ? "idle" : "always";
                    _settings.IslandAutoHideSec = Get("autoHideSec", _settings.IslandAutoHideSec, 1, 300);
                    if (root.TryGetProperty("monitor", out var mo) && mo.GetString() is { Length: > 0 } mon) _settings.IslandMonitor = mon;
                    if (root.TryGetProperty("posH", out var ph) && ph.GetString() is "left" or "center" or "right") _settings.IslandPosH = ph.GetString()!;
                    if (root.TryGetProperty("posV", out var pv) && pv.GetString() is "top" or "bottom") _settings.IslandPosV = pv.GetString()!;
                    _settings.StandUpMin = Get("standMin", 60, 20, 240);
                    _settings.Save();
                    if (!_settings.PomodoroEnabled) Pomodoro.Stop();
                    Pomodoro.Configure();
                    StandUp.Apply();
                    IslandForm.ApplyOsd();
                    if (devBefore != _settings.DevicesEnabled) IslandForm.ApplyDevices();
                    if (lineBefore != _settings.IslandTuckLine) IslandForm.ApplyTuckLine();
                    IslandForm.ApplyHideAndScreen();
                    IslandForm.ApplyTodo();
                    IslandForm.SettingsChanged();
                    break;

                case "setAi":   // Ilha → Páginas → Uso das IAs
                    if (root.TryGetProperty("on", out var aon)) _settings.AiEnabled = aon.GetBoolean();
                    if (root.TryGetProperty("tokens", out var atk)) _settings.AiTokens = atk.GetBoolean();
                    if (root.TryGetProperty("bubble", out var abub)) _settings.AiBubble = abub.GetBoolean();
                    if (root.TryGetProperty("pin", out var apin) && apin.GetString() is { } pinv && (pinv is "none" or "top" or "all" || Array.IndexOf(AiUsage.Ids, pinv) >= 0)) _settings.AiPin = pinv;
                    _settings.Save();
                    IslandForm.ApplyAi();
                    break;

                case "tourDone":   // terminou ou pulou o tour das configurações: não aparece de novo nesta versão
                    DevLog.Write("tour das configurações: fim " + (root.TryGetProperty("at", out var tda) ? tda.ToString() : ""));
                    _settings.TourSettingsSeen = Updater.Version;
                    _settings.Save();
                    break;

                case "setAgenda":   // Conexões → Agenda: página Agenda na ilha (com ou sem agenda de fora)
                    _settings.AgendaEnabled = root.TryGetProperty("on", out var ago) && ago.GetBoolean();
                    _settings.Save();
                    IslandForm.ApplyAgenda();
                    break;

                case "setSys":   // Ilha → Páginas → Sistema
                    if (root.TryGetProperty("on", out var syo)) _settings.SysEnabled = syo.GetBoolean();
                    if (root.TryGetProperty("pin", out var syp) && syp.GetString() is "none" or "cpu" or "gpu" or "ram" or "net") _settings.SysPin = syp.GetString()!;
                    _settings.Save();
                    IslandForm.ApplySys();
                    break;

                case "setAlarmOpts":   // Bem-estar → Alarmes: ligar, som, soneca
                    if (root.TryGetProperty("on", out var alo)) _settings.AlarmsEnabled = alo.GetBoolean();
                    if (root.TryGetProperty("sound", out var als) && Array.IndexOf(Alarms.Sounds, als.GetString()) >= 0) _settings.AlarmSound = als.GetString()!;
                    if (root.TryGetProperty("snooze", out var alz) && alz.TryGetInt32(out var alzv) && alzv is 5 or 10 or 15) _settings.AlarmSnoozeMin = alzv;
                    _settings.Save();
                    IslandForm.ApplyAlarms();
                    break;

                case "alarmSave":   // criou ou mudou um alarme
                    if (root.TryGetProperty("alarm", out var aj))
                    {
                        var al = new Alarm
                        {
                            Id = aj.TryGetProperty("id", out var x1) && x1.GetString() is { Length: > 0 and <= 16 } idv ? idv : Guid.NewGuid().ToString("N")[..8],
                            Time = aj.TryGetProperty("time", out var x2) ? x2.GetString() ?? "" : "",
                            Name = aj.TryGetProperty("name", out var x3) ? x3.GetString() ?? "" : "",
                            Days = aj.TryGetProperty("days", out var x4) && x4.TryGetInt32(out var aldv) ? aldv : 0,
                            On = !aj.TryGetProperty("on", out var x5) || x5.GetBoolean(),
                        };
                        Alarms.Save(al);
                    }
                    break;

                case "alarmDelete":
                    if (root.TryGetProperty("id", out var adi) && adi.GetString() is { } adiv) Alarms.Delete(adiv);
                    PostSettings();
                    break;

                case "alarmTest":   // "Testar": toca agora (ilha ligada)
                    if (IslandForm.IsOn) Alarms.Test();
                    break;

                case "setAiApp":   // lista das IAs: liga/desliga uma
                    if (root.TryGetProperty("id", out var aid) && aid.GetString() is { } aidv && root.TryGetProperty("on", out var aaon))
                        AiUsage.SetApp(aidv, aaon.GetBoolean());
                    break;

                // ---------- 0.11.0 (sugestões dos usuários) ----------
                case "setIslandShow":   // quando mostrar a ilha: always / idle / events + segundos
                    _settings.ShowMode = root.TryGetProperty("mode", out var smode) ? smode.GetString() ?? "always" : "always";
                    if (root.TryGetProperty("sec", out var ssec) && ssec.TryGetInt32(out var showSec)) _settings.IslandAutoHideSec = Math.Clamp(showSec, 1, 300);
                    _settings.Save();
                    IslandForm.ApplyHideAndScreen();
                    break;

                case "setIslandOpen":   // abrir: passar o mouse ou clicar; espera antes de abrir
                    _settings.IslandOpenMode = root.TryGetProperty("mode", out var omode) && omode.GetString() == "click" ? "click" : "hover";
                    if (root.TryGetProperty("hoverMs", out var hms) && hms.TryGetInt32(out var hm)) _settings.IslandHoverMs = Math.Clamp(hm, 0, 1500);
                    _settings.Save();
                    IslandForm.SettingsChanged();
                    break;

                case "islandHotkeyRecord":   // gravando o atalho da ilha: solta o atual
                    // pausa os DOIS atalhos (mixer e ilha): senão apertar o outro faz a ação dele e o gravador nem vê as teclas
                    if (root.GetProperty("on").GetBoolean()) { GlobalHotkey.Pause(); GlobalHotkey.Island.Pause(); }
                    else { GlobalHotkey.Resume(); GlobalHotkey.Island.Resume(); }
                    break;

                case "setIslandHotkey":      // atalho da ilha (key 0 = desligar)
                {
                    uint mods = root.GetProperty("mods").GetUInt32(), key = root.GetProperty("key").GetUInt32();
                    bool ok = !(key != 0 && mods == _settings.HotkeyMods && key == _settings.HotkeyKey)   // não pode ser igual ao do mixer
                              && GlobalHotkey.Island.Set(mods, key);
                    if (ok)
                    {
                        _settings.IslandHotkeyMods = mods;
                        _settings.IslandHotkeyKey = key;
                        _settings.Save();
                    }
                    else GlobalHotkey.Island.Set(_settings.IslandHotkeyMods, _settings.IslandHotkeyKey);   // em uso: volta o antigo
                    GlobalHotkey.Resume();   // a gravação pausou os dois: volta o do mixer também
                    Post(new { type = "islandHotkey", ok, mods = _settings.IslandHotkeyMods, key = _settings.IslandHotkeyKey });
                    break;
                }

                case "setOsdKinds":   // quais avisos rápidos aparecem
                    if (root.TryGetProperty("kinds", out var kinds) && kinds.ValueKind == JsonValueKind.Object) _settings.OsdKinds.FromJs(kinds);
                    _settings.Save();
                    IslandForm.ApplyOsd();
                    break;

                case "setScrollSound":   // tique ao mexer no volume pela ilha
                    _settings.IslandScrollSound = root.GetProperty("on").GetBoolean();
                    _settings.Save();
                    break;

                case "setIslandLook":   // visual mais limpo da ilha fechada
                    bool LookB(string n, bool cur) => root.TryGetProperty(n, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : cur;
                    _settings.IslandHideWave = LookB("hideWave", _settings.IslandHideWave);
                    _settings.IslandHideBattery = LookB("hideBattery", _settings.IslandHideBattery);
                    _settings.IslandHideClockPlaying = LookB("hideClockPlaying", _settings.IslandHideClockPlaying);
                    _settings.IslandNavIcons = LookB("navIcons", _settings.IslandNavIcons);
                    _settings.IslandCoverBurn = LookB("coverBurn", _settings.IslandCoverBurn);
                    _settings.IslandCoverArt = LookB("coverArt", _settings.IslandCoverArt);
                    _settings.Save();
                    IslandForm.SettingsChanged();
                    break;

                case "setTrayIcon":   // ícone da bandeja: default / mascot / speaker (troca na hora)
                    _settings.TrayIcon = root.GetProperty("icon").GetString() is "mascot" or "speaker" ? root.GetProperty("icon").GetString()! : "default";
                    _settings.Save();
                    TrayController.ApplyIcon();
                    break;

                case "setMixerHidden":   // reexibir uma linha oculta do mixer
                    // "show": tira só essa linha da lista salva (a lista desta janela pode estar velha se o mixer ocultou
                    // outra linha enquanto ela estava aberta); "hidden" (lista inteira) fica para compatibilidade
                    if (root.TryGetProperty("show", out var showId) && showId.GetString() is string sid)
                        _settings.MixerHidden = _settings.MixerHidden.Where(r => r.Id != sid).ToList();
                    else
                        _settings.MixerHidden = MixerForm.ReadHidden(root);
                    _settings.Save();
                    MixerForm.LayoutChanged();
                    break;

                case "resetMixerLayout":   // ordem de sempre e nada oculto
                    _settings.MixerOrder = new();
                    _settings.MixerHidden = new();
                    _settings.Save();
                    MixerForm.LayoutChanged();
                    PostSettings();
                    break;

                case "testPomoSound":   // escolheu um som do Pomodoro: toca para a pessoa ouvir
                    PomodoroSound.Play(root.GetProperty("sound").GetString());
                    break;

                case "testStand":   // "Testar aviso" do levantar
                    StandUp.Test();
                    break;

                case "rate":   // pop-up "Curtindo o Volum?"
                    RatePrompt.Act(root.TryGetProperty("act", out var ract) ? ract.GetString() : null);
                    break;

                case "copyPix":   // "Apoiar o Volum": copia o Pix copia e cola para colar no app do banco
                    try { Clipboard.SetText(Support.Pix); } catch (Exception ex) { Debug.WriteLine(ex); }
                    break;

                case "devDiag":   // Ilha → "Copiar diagnóstico" dos aparelhos sem fio (lê os receptores numa thread de fundo)
                    _ = Task.Run(() =>
                    {
                        string text;
                        try { text = UsbBattery.Diagnose(); } catch (Exception ex) { text = "erro: " + ex.Message; }
                        BeginInvoke(() =>
                        {
                            bool ok = true;
                            try { Clipboard.SetText(text); } catch (Exception ex) { Debug.WriteLine(ex); ok = false; }
                            Post(new { type = "devDiag", ok });
                        });
                    });
                    break;

                case "checkUpdate":   // Sobre → "Procurar atualização"
                    _ = CheckUpdateAsync();
                    break;

                case "applyUpdate":   // achou versão nova: GitHub reinicia e atualiza; Store pede para a Store instalar
                    if (Updater.IsStore) StoreUpdate.InstallNow(); else Updater.ApplyNow();
                    break;

                case "openSite":   // "Sobre": site, sugestões e GitHub (a janela continua aberta)
                    MixerForm.OpenSite(root.TryGetProperty("section", out var sec) ? sec.GetString() : null);
                    break;
            }
        }
        catch (Exception ex) { Debug.WriteLine(ex); }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        GlobalHotkey.Resume();   // fechou no meio da gravação de um atalho novo: volta o antigo
        GlobalHotkey.Island.Resume();
        Water.Changed -= OnWaterChanged;
        Pomodoro.Changed -= OnPomodoroChanged;
        Devices.Changed -= OnDevicesChanged;
        DropAudio();
        _audioIdle?.Dispose();
        Microsoft.Win32.SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
        if (s_open == this) s_open = null;
        base.OnFormClosed(e);   // janela aberta com Show(): o WinForms descarta ela (e o WebView2) sozinho
        BeginInvokeTrim();
    }

    // Depois de fechar, devolve a memória do WebView2 da janela
    static void BeginInvokeTrim()
    {
        var t = new System.Windows.Forms.Timer { Interval = 500 };
        t.Tick += (_, _) => { t.Dispose(); MemoryTrim.Run(); };
        t.Start();
    }

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
}
