using System;
using System.Threading;
using System.Windows.Forms;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>Ícone da bandeja + abre/fecha o mixer.</summary>
sealed class TrayController : IDisposable
{
    readonly NotifyIcon _icon;
    MixerForm? _form;
    bool _syncingMenu;
    readonly EventWaitHandle _openSignal;
    static TrayController? s_current;

    /// <summary>Abre o mixer (menu "Volum ⌄" das configurações); se já estiver aberto, não faz nada.</summary>
    public static void OpenMixer()
    {
        var t = s_current;
        if (t == null || (t._form != null && !t._form.IsDisposed && t._form.IsOpen)) return;
        t.EnsureForm().Open(false);
    }

    /// <summary>Trocou o ícone da bandeja nas configurações (ou a escala do Windows): troca na hora.</summary>
    public static void ApplyIcon()
    {
        var t = s_current;
        if (t == null) return;
        var old = t._icon.Icon;
        t._icon.Icon = IconFactory.Create(AppSettings.Current.TrayIcon);
        old?.Dispose();
    }

    public TrayController()
    {
        var menu = new ContextMenuStrip();

        var autoStart = new ToolStripMenuItem
        {
            Checked = AutoStart.IsEnabled,
            CheckOnClick = true
        };
        autoStart.CheckedChanged += (_, _) =>
        {
            if (!_syncingMenu) AutoStart.Set(autoStart.Checked);
        };
        // Travar o teclado para limpar (o mixer tem o mesmo botão no cabeçalho)
        var kbLock = new ToolStripMenuItem();
        kbLock.Click += (_, _) =>
        {
            if (_form != null && !_form.IsDisposed && _form.IsOpen) _ = _form.CloseAnimatedAsync();
            KeyboardLock.Lock();
        };
        // Janela de configurações (a engrenagem do mixer abre a mesma)
        var settings = new ToolStripMenuItem();
        settings.Click += (_, _) => SettingsForm.ShowWindow();
        // Saída de áudio (0.11.0): a lista é lida só quando o submenu abre (nada fica rodando)
        var output = new ToolStripMenuItem();
        output.DropDownItems.Add(new ToolStripMenuItem("…") { Enabled = false });   // para a setinha aparecer
        output.DropDownOpening += (_, _) => FillOutputs(output);
        var exit = new ToolStripMenuItem();
        exit.Click += (_, _) =>
        {
            KeyboardLock.Unlock();
            _icon!.Visible = false;
            _form?.Dispose();
            Application.Exit();
        };

        // O idioma e o auto-início podem mudar nas configurações: o menu se atualiza toda vez que abre
        void SyncMenu()
        {
            var lang = AppSettings.Current.Language;
            settings.Text = Strings.Get(lang, "settings");
            autoStart.Text = Strings.Get(lang, "autostart");
            kbLock.Text = Strings.Get(lang, "kbLock");
            kbLock.Enabled = !KeyboardLock.IsLocked;
            exit.Text = Strings.Get(lang, "exit");
            output.Text = Strings.Get(lang, "trayOutput");
            _syncingMenu = true;
            autoStart.Checked = AutoStart.IsEnabled;
            _syncingMenu = false;
        }
        SyncMenu();
        menu.Opening += (_, _) => SyncMenu();

        // Versão no topo do menu (ajuda quem está testando a dizer qual versão tem)
        menu.Items.Add(new ToolStripMenuItem($"Volum {Updater.Version}") { Enabled = false });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(output);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(settings);
        menu.Items.Add(autoStart);
        menu.Items.Add(kbLock);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exit);

        _icon = new NotifyIcon
        {
            Icon = IconFactory.Create(AppSettings.Current.TrayIcon),
            Text = "Volum",
            Visible = true,
            ContextMenuStrip = menu
        };
        _icon.MouseUp += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) Toggle();
        };

        // Atalho global (padrão Ctrl+Alt+V): abre o mixer por cima de tudo, até no meio de um jogo
        var hotkey = AppSettings.Current;
        GlobalHotkey.Set(hotkey.HotkeyMods, hotkey.HotkeyKey);
        GlobalHotkey.Pressed += () => Toggle(fromHotkey: true);
        // Atalho da ilha (0.11.0, desligado por padrão): abre/fecha a ilha aberta, mesmo escondida
        GlobalHotkey.Island.Set(hotkey.IslandHotkeyMods, hotkey.IslandHotkeyKey);
        GlobalHotkey.Island.Pressed += IslandForm.ToggleFromHotkey;
        s_current = this;
        Microsoft.Win32.SystemEvents.DisplaySettingsChanged += (_, _) => { try { ApplyIcon(); } catch { } };   // escala mudou: ícone no tamanho novo (o evento chega na thread da janela)

        // Lembrete de água (só liga o timer se estiver ativado nas configurações)
        Water.Start();

        // Ilha no topo da tela, se estiver ligada nas configurações (o alto-falante dela abre/fecha o mixer)
        IslandForm.OpenMixer = () => Toggle();
        var s = AppSettings.Current;
        if (!s.IslandAutoOnDone)   // 0.3.0: a ilha vem ligada uma vez (o popup de novidades conta como desligar)
        {
            s.IslandAutoOnDone = true;
            s.IslandEnabled = true;
            s.Save();
        }
        if (s.IslandEnabled) IslandForm.Apply(true);

        // Atualizou sozinho: aviso discreto perto da bandeja (uma vez por versão) para ver as novidades
        UpdateNotice.Start(() => Toggle());
        SupportNotice.Start();   // 0.12.0: aviso de apoio na ilha, uma vez só

        // Versão da Microsoft Store: avisa quando a Store tem versão nova (com o botão Atualizar)
        StoreUpdate.Start(canInstall: () => _form == null || _form.IsDisposed || !_form.IsOpen);

        // Abriram o Volum de novo (ex.: ícone fixado no dock): a outra cópia avisa e sai.
        // Esperar o sinal não gasta nada: o Windows acorda a thread só quando ele chega.
        var ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        _openSignal = new EventWaitHandle(false, EventResetMode.AutoReset, Program.OpenSignalName);
        ThreadPool.RegisterWaitForSingleObject(_openSignal,
            (_, _) => ui.Post(_ => Toggle(fromLaunch: true), null), null, Timeout.Infinite, false);

        // Atualização automática: só reinicia para atualizar quando o mixer não está aberto
        Updater.Start(
            canRestart: () => _form == null || _form.IsDisposed || !_form.IsOpen,
            beforeRestart: () => { _icon.Visible = false; _form?.Dispose(); });

        // --dev: abre o mixer assim que o app inicia (agiliza os testes do visual)
        if (Program.DevMode)
        {
            var t = new Timer { Interval = 300 };
            t.Tick += (_, _) => { t.Dispose(); Toggle(); };
            t.Start();
        }
        else
        {
            // Pré-aquece o WebView2 alguns segundos depois de abrir (sem atrasar o início do Windows):
            // assim até o primeiro clique abre na hora. No modo leve não faz nada.
            var warm = new Timer { Interval = 4000 };
            warm.Tick += (_, _) =>
            {
                warm.Dispose();
                if (_form == null || _form.IsDisposed) EnsureForm().Prewarm();
            };
            warm.Start();
        }
    }

    MixerForm EnsureForm()
    {
        if (_form != null && !_form.IsDisposed) return _form;
        _form = new MixerForm();
        _form.Disposed += (_, _) =>
        {
            _form = null;
            MemoryTrim.Run();
        };
        return _form;
    }

    void Toggle(bool fromHotkey = false, bool fromLaunch = false)
    {
        DevLog.Write($"{(fromHotkey ? "atalho" : fromLaunch ? "aberto de novo (dock/atalho)" : "clique na bandeja")} (form={(_form == null || _form.IsDisposed ? "nenhum" : _form.IsOpen ? "aberto" : "escondido")})");
        if (_form != null && !_form.IsDisposed)
        {
            if (_form.IsOpen)
            {
                if (_form.CanCloseByClick) _ = _form.CloseAnimatedAsync();
                return;
            }

            // Clicar no ícone tira o foco do mixer (ele já começa a fechar sozinho);
            // sem esse intervalo ele fecharia e reabriria na hora.
            // Pelo dock o aviso chega mais tarde (a outra cópia leva um tempo para abrir e sair).
            if ((DateTime.UtcNow - _form.LastHiddenUtc).TotalMilliseconds < (fromLaunch ? 1500 : 300)) return;
        }
        EnsureForm().Open(fromHotkey);
    }

    // Submenu "Saída de áudio": lista as saídas ativas na hora em que abre e marca a padrão; escolher torna padrão
    // do Windows (o mesmo do seletor do mixer). Os objetos de áudio são soltos logo depois.
    static void FillOutputs(ToolStripMenuItem menu)
    {
        menu.DropDownItems.Clear();
        try
        {
            using var en = new NAudio.CoreAudioApi.MMDeviceEnumerator();
            string? current = null;
            try { using var def = en.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia); current = def.ID; } catch { }
            foreach (var d in en.EnumerateAudioEndPoints(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.DeviceState.Active))
            {
                using (d)
                {
                    string id = d.ID, name;
                    try { name = d.FriendlyName; } catch { name = id; }
                    var item = new ToolStripMenuItem(name) { Checked = id == current };
                    item.Click += (_, _) => { try { DefaultDevice.Set(id); } catch (Exception ex) { DevLog.Write("saída pela bandeja: " + ex.Message); } };
                    menu.DropDownItems.Add(item);
                }
            }
        }
        catch (Exception ex) { DevLog.Write("saída pela bandeja: " + ex.Message); }
        if (menu.DropDownItems.Count == 0)
            menu.DropDownItems.Add(new ToolStripMenuItem(Strings.Get(AppSettings.Current.Language, "trayNoOutput")) { Enabled = false });
    }

    public void Dispose()
    {
        _icon.Visible = false;
        _icon.Dispose();
        _openSignal.Dispose();
    }
}
