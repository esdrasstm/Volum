using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Volum;

static class AutoStart
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string AppName = "Volum";
    const string OldAppName = "LeveMixer";   // nome antigo do app

    // Na versão da Microsoft Store (pacote MSIX) a chave Run não vale: o pacote declara uma "tarefa de
    // inicialização" (StartupTask, Store\AppxManifest.xml) que o Windows liga e desliga.
    const string StoreTaskId = "VolumStartup";

    static Windows.ApplicationModel.StartupTask? StoreTask()
    {
        try { return System.Threading.Tasks.Task.Run(async () => await Windows.ApplicationModel.StartupTask.GetAsync(StoreTaskId)).Result; }
        catch { return null; }
    }

    public static bool IsEnabled
    {
        get
        {
            if (Updater.IsStore)
            {
                var s = StoreTask()?.State;
                return s is Windows.ApplicationModel.StartupTaskState.Enabled or Windows.ApplicationModel.StartupTaskState.EnabledByPolicy;
            }
            using var k = Registry.CurrentUser.OpenSubKey(RunKey);
            return k?.GetValue(AppName) != null;
        }
    }

    // Rodando via "dotnet run" o ProcessPath é o dotnet.exe: não faz sentido registrar isso.
    public static bool CanRegister =>
        !string.Equals(System.IO.Path.GetFileNameWithoutExtension(Environment.ProcessPath),
                       "dotnet", StringComparison.OrdinalIgnoreCase);

    public static void Set(bool on)
    {
        if (Updater.IsStore)
        {
            var task = StoreTask();
            if (task == null) return;
            // Se a pessoa desligou no Gerenciador de Tarefas, o Windows não deixa o app religar sozinho
            if (on) { try { System.Threading.Tasks.Task.Run(async () => await task.RequestEnableAsync()).Wait(); } catch { } }
            else task.Disable();
            return;
        }
        using var k = Registry.CurrentUser.OpenSubKey(RunKey, true);
        if (k == null) return;
        if (on)
        {
            if (CanRegister) k.SetValue(AppName, $"\"{Environment.ProcessPath}\"");
        }
        else k.DeleteValue(AppName, false);
    }

    // Se o usuário moveu o .exe de pasta, atualiza o caminho registrado (só se estiver ativado).
    public static void RefreshPath()
    {
        if (Updater.IsStore) return;   // no pacote o Windows sabe onde está o .exe
        using var k = Registry.CurrentUser.OpenSubKey(RunKey, true);
        if (k == null || !CanRegister) return;

        // Estava registrado com o nome antigo (LeveMixer): troca pelo novo
        if (k.GetValue(OldAppName) != null)
        {
            k.DeleteValue(OldAppName, false);
            k.SetValue(AppName, $"\"{Environment.ProcessPath}\"");
            return;
        }

        var current = k.GetValue(AppName) as string;
        if (current == null) return;
        var wanted = $"\"{Environment.ProcessPath}\"";
        if (!string.Equals(current, wanted, StringComparison.OrdinalIgnoreCase))
            k.SetValue(AppName, wanted);
    }
}

/// <summary>Força o .NET a devolver memória ao Windows (mantém o app leve na bandeja).</summary>
static class MemoryTrim
{
    [DllImport("kernel32.dll")]
    static extern bool SetProcessWorkingSetSize(IntPtr process, IntPtr min, IntPtr max);

    public static void Run()
    {
        GC.Collect();
        GC.WaitForPendingFinalizers();
        GC.Collect();
        using var p = Process.GetCurrentProcess();
        SetProcessWorkingSetSize(p.Handle, (IntPtr)(-1), (IntPtr)(-1));
    }
}

/// <summary>
/// Textos do lado C# (menu da bandeja e avisos) nos 3 idiomas.
/// Os textos da interface ficam no app.js (I18N). Português é sempre o padrão.
/// </summary>
static class Strings
{
    /// <summary>Os idiomas com textos aqui (pt, en, es); os outros 13 ficam no StringsMore (Strings.More.cs).
    /// "auto" (padrão de quem instala) = o idioma do Windows.</summary>
    public static readonly string[] Languages = { "pt", "en", "es" };
    public static readonly string[] All = { "pt", "en", "es", "de", "fr", "it", "tr", "pl", "id", "vi", "ru", "ar", "ja", "ko", "zh-CN", "zh-TW" };

    static readonly System.Collections.Generic.Dictionary<string, string[]> Texts = new()
    {
        //                 pt                          en                           es
        ["autostart"] = new[] { "Iniciar com o Windows", "Start with Windows", "Iniciar con Windows" },
        ["exit"]      = new[] { "Sair", "Exit", "Salir" },
        ["trayOutput"]   = new[] { "Saída de áudio", "Audio output", "Salida de audio" },
        ["trayNoOutput"] = new[] { "Nenhuma saída de áudio", "No audio output", "Ninguna salida de audio" },
        ["xinputPad"]    = new[] { "Controle", "Controller", "Mando" },
        ["settings"]  = new[] { "Configurações", "Settings", "Configuración" },
        // Travar o teclado para limpar (menu da bandeja e aviso na tela)
        ["kbLock"]    = new[] { "Travar teclado para limpar", "Lock keyboard to clean", "Bloquear teclado para limpiar" },
        ["kbLocked"]  = new[] { "Teclado travado", "Keyboard locked", "Teclado bloqueado" },
        ["kbLeft"]    = new[] { "Destrava sozinho em {0}", "Unlocks by itself in {0}", "Se desbloquea solo en {0}" },
        ["kbUnlock"]  = new[] { "Destravar", "Unlock", "Desbloquear" },
        // Aviso de que o Volum foi atualizado (perto da bandeja, uma vez por versão)
        ["updTitle"]  = new[] { "Volum atualizado", "Volum updated", "Volum actualizado" },
        ["updText"]   = new[] { "Versão {0}: veja o que tem de novo", "Version {0}: see what's new", "Versión {0}: mira las novedades" },
        ["updOpen"]   = new[] { "Ver novidades", "See what's new", "Ver novedades" },
        ["storeUpdTitle"]  = new[] { "Versão nova do Volum", "New Volum version", "Nueva versión de Volum" },
        ["storeUpdText"]   = new[] { "Já está na Microsoft Store", "Available on the Microsoft Store", "Ya está en la Microsoft Store" },
        ["storeUpdAction"] = new[] { "Atualizar", "Update", "Actualizar" },
        // Pomodoro e aviso de levantar (pela ilha)
        ["pomoBreak"]     = new[] { "Hora da pausa", "Break time", "Hora del descanso" },
        ["pomoBreakText"] = new[] { "{0} min para descansar", "{0} min to rest", "{0} min para descansar" },
        ["pomoLong"]      = new[] { "Pausa longa", "Long break", "Descanso largo" },
        ["pomoLongText"]  = new[] { "{0} min: levante e beba água", "{0} min: stand up and drink water", "{0} min: levántate y toma agua" },
        ["pomoDone"]      = new[] { "Pausa acabou", "Break's over", "Terminó el descanso" },
        ["pomoDoneText"]  = new[] { "Bora para mais um foco?", "Ready for another focus?", "¿Otro rato de enfoque?" },
        ["pomoGo"]        = new[] { "Focar", "Focus", "Enfocar" },
        ["pomoOk"]        = new[] { "Beleza!", "Got it!", "¡Vale!" },
        ["standTitle"]    = new[] { "Hora de levantar", "Time to stand up", "Hora de levantarse" },
        ["supTitle"]      = new[] { "Feito por uma pessoa só", "Made by just one person", "Hecho por una sola persona" },
        ["supText"]       = new[] { "Seu apoio mantém o Volum sempre atualizado", "Your support keeps Volum always up to date", "Tu apoyo mantiene Volum siempre actualizado" },
        ["supAction"]     = new[] { "Apoiar", "Support", "Apoyar" },
        ["standText"]     = new[] { "Sentado há {0}: dê uma volta", "Sitting for {0}: take a walk", "Sentado hace {0}: da una vuelta" },
        ["standOk"]       = new[] { "Levantei", "I'm up", "Ya me levanté" },
        // Indicadores na ilha (Caps Lock, Num Lock, volume e microfone)
        ["osdCapsOn"]  = new[] { "Caps Lock ativado", "Caps Lock on", "Bloq Mayús activado" },
        ["osdCapsOff"] = new[] { "Caps Lock desativado", "Caps Lock off", "Bloq Mayús desactivado" },
        ["osdNumOn"]   = new[] { "Num Lock ativado", "Num Lock on", "Bloq Num activado" },
        ["osdNumOff"]  = new[] { "Num Lock desativado", "Num Lock off", "Bloq Num desactivado" },
        ["osdVolume"]  = new[] { "Volume", "Volume", "Volumen" },
        ["osdMuted"]   = new[] { "Som mudo", "Sound muted", "Sonido silenciado" },
        ["osdMicOff"]  = new[] { "Microfone mudo", "Microphone muted", "Micrófono silenciado" },
        ["osdMicOn"]   = new[] { "Microfone ligado", "Microphone on", "Micrófono activado" },
        ["osdPlay"]    = new[] { "Tocando", "Playing", "Reproduciendo" },
        ["osdPause"]   = new[] { "Pausado", "Paused", "En pausa" },
        ["osdNext"]    = new[] { "Próxima", "Next", "Siguiente" },
        ["osdPrev"]    = new[] { "Anterior", "Previous", "Anterior" },
        ["osdBright"]  = new[] { "Brilho", "Brightness", "Brillo" },
        ["actCharging"]   = new[] { "Carregando", "Charging", "Cargando" },
        ["actOnBattery"]  = new[] { "Na bateria", "On battery", "Con batería" },
        ["actHeadphones"] = new[] { "Fone conectado", "Headphones connected", "Auriculares conectados" },
        ["actOutput"]     = new[] { "Saída de áudio", "Audio output", "Salida de audio" },
        ["devConnected"]  = new[] { "Conectado · {0}%", "Connected · {0}%", "Conectado · {0}%" },
        ["devLow"]        = new[] { "Bateria fraca", "Low battery", "Batería baja" },
        ["actMicInUse"]   = new[] { "Microfone em uso", "Microphone in use", "Micrófono en uso" },
        ["actCamInUse"]   = new[] { "Câmera em uso", "Camera in use", "Cámara en uso" },
        ["calSoon"]       = new[] { "Em {0} min", "In {0} min", "En {0} min" },
        ["calNow"]        = new[] { "Começando agora", "Starting now", "Empieza ahora" },
        ["alarmTitle"] = new[] { "Alarme", "Alarm", "Alarma" },
        ["alarmStop"] = new[] { "Parar", "Stop", "Detener" },
        ["alarmSnooze"] = new[] { "Soneca {0} min", "Snooze {0} min", "Posponer {0} min" },
        // Mascote dando oi quando o PC liga (pela ilha), conforme a hora do dia
        ["hiMorning"]     = new[] { "Bom dia!", "Good morning!", "¡Buenos días!" },
        ["hiAfternoon"]     = new[] { "Boa tarde!", "Good afternoon!", "¡Buenas tardes!" },
        ["hiEvening"]     = new[] { "Boa noite!", "Good evening!", "¡Buenas noches!" },
        // Lembrete de água (aviso na tela). {0} = quanto falta, {1} = meta do dia
        ["waterTitle"] = new[] { "Hora de beber água", "Time to drink water", "Hora de tomar agua" },
        ["waterGoalTitle"] = new[] { "Meta de água batida!", "Water goal reached!", "¡Meta de agua cumplida!" },
        ["waterGoalText"]  = new[] { "{0} hoje", "{0} today", "{0} hoy" },
        ["waterLeft"]  = new[] { "Faltam {0} para a meta de hoje ({1})", "{0} left to today's goal ({1})", "Faltan {0} para la meta de hoy ({1})" },
        ["waterDrank"] = new[] { "Bebi um copo", "I drank a glass", "Tomé un vaso" },
        ["waterLeftShort"] = new[] { "Faltam {0}", "{0} to go", "Faltan {0}" },   // aviso curto, na ilha
        ["waterLater"] = new[] { "Agora não", "Not now", "Ahora no" },
        ["waterJustDrank"] = new[] { "Acabei de beber", "I just drank", "Acabo de beber" },
        ["waterNotYet"]    = new[] { "Não bebi :(", "Not yet :(", "Aún no :(" },
        ["webviewError"] = new[]
        {
            "Não foi possível iniciar a interface (WebView2).\n\nVerifique se o \"WebView2 Runtime\" está instalado (vem no Windows 11).",
            "Could not start the interface (WebView2).\n\nCheck that the \"WebView2 Runtime\" is installed (it comes with Windows 11).",
            "No se pudo iniciar la interfaz (WebView2).\n\nVerifica que el \"WebView2 Runtime\" esté instalado (viene con Windows 11)."
        },
    };

    /// <summary>Preferência válida para guardar: "auto" ou um dos 16.</summary>
    public static string Normalize(string? lang) =>
        lang == "auto" || Array.IndexOf(All, lang) >= 0 ? lang! : "auto";

    /// <summary>O idioma de verdade (o "auto" vira o idioma do Windows).</summary>
    public static string Resolve(string? lang) =>
        lang != "auto" && Array.IndexOf(All, lang) >= 0 ? lang! : WindowsLanguage();

    /// <summary>Idioma do Windows entre os do Volum; qualquer outro vira inglês. Chinês: Taiwan, Hong Kong e Macau = tradicional.</summary>
    public static string WindowsLanguage()
    {
        var c = System.Globalization.CultureInfo.CurrentUICulture;
        if (c.TwoLetterISOLanguageName == "zh")
            return c.Name.Contains("Hant") || c.Name.EndsWith("TW") || c.Name.EndsWith("HK") || c.Name.EndsWith("MO") ? "zh-TW" : "zh-CN";
        var two = c.TwoLetterISOLanguageName;
        return Array.IndexOf(All, two) >= 0 ? two : "en";
    }

    /// <summary>Cultura do .NET para datas e números no idioma.</summary>
    public static System.Globalization.CultureInfo Culture(string? lang)
    {
        var l = Resolve(lang);
        try { return System.Globalization.CultureInfo.GetCultureInfo(l switch { "pt" => "pt-BR", "en" => "en-US", "es" => "es-ES", _ => l }); }
        catch { return System.Globalization.CultureInfo.InvariantCulture; }
    }

    public static string Get(string? lang, string key)
    {
        var l = Resolve(lang);
        int i = Array.IndexOf(Languages, l);
        if (i >= 0) return Texts[key][i];
        return StringsMore.Get(l, key) ?? Texts[key][1];   // falta a tradução: inglês
    }
}

/// <summary>
/// O app da frente está em tela cheia (jogo, vídeo, apresentação)? Usado para a ilha sumir e o lembrete de
/// água esperar. O Volum mesmo confere o tamanho da janela da frente: a resposta "ocupado" do Windows
/// (SHQueryUserNotificationState) também aparece com apps que cobrem a tela com uma janela invisível
/// (ex.: apps de ilha como o Nusa), e aí o lembrete nunca chegava.
/// </summary>
static class Fullscreen
{
    /// <param name="primaryOnly">Só conta se for na tela principal (onde fica a ilha).</param>
    public static bool ForegroundIsFullscreen(bool primaryOnly = false) => ForegroundFullscreenWindow(primaryOnly) != System.IntPtr.Zero;

    /// <summary>A janela da frente, se estiver em tela cheia (senão, zero).</summary>
    public static System.IntPtr ForegroundFullscreenWindow(bool primaryOnly = false)
    {
        var fg = GetForegroundWindow();
        return IsFullscreenWindow(fg, primaryOnly) ? fg : System.IntPtr.Zero;
    }

    /// <summary>Esta janela continua aberta, visível e cobrindo a tela (mesmo sem estar na frente)?</summary>
    public static bool StillFullscreen(System.IntPtr hwnd, bool primaryOnly = false) =>
        hwnd != System.IntPtr.Zero && IsWindow(hwnd) && IsWindowVisible(hwnd) && !IsIconic(hwnd) && IsFullscreenWindow(hwnd, primaryOnly);

    static bool IsFullscreenWindow(System.IntPtr fg, bool primaryOnly)
    {
        if (fg == System.IntPtr.Zero || fg == GetShellWindow() || fg == GetDesktopWindow()) return false;
        var cls = new System.Text.StringBuilder(64);
        GetClassName(fg, cls, cls.Capacity);
        if (cls.ToString() is "Progman" or "WorkerW" or "Shell_TrayWnd") return false;   // área de trabalho, barra de tarefas
        GetWindowThreadProcessId(fg, out uint pid);
        if (pid == System.Environment.ProcessId) return false;                          // janela do próprio Volum
        if (!GetWindowRect(fg, out var r)) return false;
        var screen = System.Windows.Forms.Screen.FromHandle(fg);
        var b = screen.Bounds;
        bool covers = r.Left <= b.Left && r.Top <= b.Top && r.Right >= b.Right && r.Bottom >= b.Bottom;
        return covers && (!primaryOnly || screen.Primary);
    }

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr GetForegroundWindow();
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr GetShellWindow();
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindow(System.IntPtr hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindowVisible(System.IntPtr hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsIconic(System.IntPtr hwnd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern System.IntPtr GetDesktopWindow();
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetWindowRect(System.IntPtr hwnd, out RECT rect);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(System.IntPtr hwnd, out uint pid);
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern int GetClassName(System.IntPtr hwnd, System.Text.StringBuilder name, int max);
}

/// <summary>Só no modo --dev: anota tempos em %TEMP%\Volum-dev.log (para medir a abertura do mixer).</summary>
static class DevLog
{
    static readonly Stopwatch Clock = Stopwatch.StartNew();
    static readonly string FilePath = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "Volum-dev.log");

    public static void Write(string message)
    {
        if (!Program.DevMode && !Program.PerfMode) return;
        try { System.IO.File.AppendAllText(FilePath, $"{DateTime.Now:HH:mm:ss.fff} +{Clock.ElapsedMilliseconds,6} ms  {message}\r\n"); }
        catch { }
    }
}

/// <summary>
/// "Tick" bem baixinho ao mexer no volume. O som é gerado por código (sem arquivo .wav)
/// e só é criado no primeiro uso. Para mudar: Volume (0 a 1), FreqHz e DecayMs.
/// </summary>
static class TickSound
{
    const double Volume = 0.06;    // bem sutil (1.0 = volume máximo do arquivo)
    const double FreqHz = 1500;
    const double DecayMs = 7;      // quanto tempo o "tic" demora para sumir

    static System.Media.SoundPlayer? _player;

    public static void Play()
    {
        try
        {
            _player ??= Create();
            _player.Play();        // assíncrono; um tick novo interrompe o anterior
        }
        catch { /* sem dispositivo de áudio: fica em silêncio */ }
    }

    static System.Media.SoundPlayer Create()
    {
        const int rate = 44100;
        int samples = rate * 45 / 1000;                 // 45 ms
        var ms = new System.IO.MemoryStream();
        var w = new System.IO.BinaryWriter(ms);

        // Cabeçalho WAV (PCM 16 bits, mono)
        w.Write("RIFF"u8); w.Write(36 + samples * 2); w.Write("WAVE"u8);
        w.Write("fmt "u8); w.Write(16); w.Write((short)1); w.Write((short)1);
        w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
        w.Write("data"u8); w.Write(samples * 2);

        for (int i = 0; i < samples; i++)
        {
            double t = i / (double)rate;
            double attack = Math.Min(1, t / 0.001);     // 1 ms de subida (evita estalo)
            double env = attack * Math.Exp(-t * 1000 / DecayMs);
            double s = Math.Sin(2 * Math.PI * FreqHz * t) + 0.3 * Math.Sin(2 * Math.PI * FreqHz * 2 * t);
            w.Write((short)(s / 1.3 * env * Volume * short.MaxValue));
        }

        w.Flush();
        ms.Position = 0;
        var player = new System.Media.SoundPlayer(ms);
        player.Load();
        return player;
    }
}

/// <summary>
/// Som do lembrete de água: duas gotinhas ("plic-ploc"), gerado por código como o TickSound.
/// Cada gota é um tom curto que sobe rápido de altura e some logo, como uma gota caindo na água.
/// </summary>
static class DropSound
{
    const double Volume = 0.16;    // sutil, mas dá para ouvir com música tocando

    static System.Media.SoundPlayer? _player, _one;

    public static void Play()
    {
        try
        {
            _player ??= Create(single: false);
            _player.Play();
        }
        catch { /* sem dispositivo de áudio: fica em silêncio */ }
    }

    /// <summary>Uma gotinha só, mais baixinha: confirma o clique em "+ água" (mixer, ilha e aviso).</summary>
    public static void PlayOne()
    {
        try
        {
            _one ??= Create(single: true);
            _one.Play();
        }
        catch { }
    }

    static System.Media.SoundPlayer Create(bool single)
    {
        const int rate = 44100;
        int samples = rate * (single ? 200 : 360) / 1000;
        var data = new double[samples];
        AddDrop(data, rate, start: 0.000, baseHz: 520, topHz: 1500, gain: single ? 0.75 : 1.0);
        if (!single) AddDrop(data, rate, start: 0.120, baseHz: 640, topHz: 1850, gain: 0.55);

        var ms = new System.IO.MemoryStream();
        var w = new System.IO.BinaryWriter(ms);
        w.Write("RIFF"u8); w.Write(36 + samples * 2); w.Write("WAVE"u8);
        w.Write("fmt "u8); w.Write(16); w.Write((short)1); w.Write((short)1);
        w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
        w.Write("data"u8); w.Write(samples * 2);
        foreach (var s in data) w.Write((short)(Math.Clamp(s, -1, 1) * Volume * short.MaxValue));

        w.Flush();
        ms.Position = 0;
        var player = new System.Media.SoundPlayer(ms);
        player.Load();
        return player;
    }

    // Uma gota: a altura sobe de baseHz até topHz em poucos ms e o volume cai em ~40 ms
    static void AddDrop(double[] data, int rate, double start, double baseHz, double topHz, double gain)
    {
        double phase = 0;
        for (int i = (int)(start * rate); i < data.Length; i++)
        {
            double t = i / (double)rate - start;
            double freq = baseHz + (topHz - baseHz) * (1 - Math.Exp(-t / 0.012));
            phase += 2 * Math.PI * freq / rate;
            double env = Math.Min(1, t / 0.002) * Math.Exp(-t / 0.04);   // 2 ms de subida (sem estalo)
            if (env < 0.0005 && t > 0.05) break;
            data[i] += gain * env * Math.Sin(phase);
        }
    }
}

/// <summary>
/// Sons de confirmação dos cliques (água e tarefas) com pouca espera: saída WASAPI do Windows (NAudio) em vez do
/// SoundPlayer (que demora ~100 ms ou mais para começar). A saída abre quando a ilha ou o mixer abrem (Warm) e fecha
/// sozinha 15 s depois do último som, para não ficar com o áudio aberto à toa. Sons gerados por código, mais cheios
/// e mais altos que o tique do slider (que continua no TickSound). Vários sons podem tocar juntos (mixer de amostras).
/// </summary>
static class UiSound
{
    public enum Kind { WaterAdd, WaterRemove, TaskDone, TaskUndo }

    static readonly object s_lock = new();
    static NAudio.Wave.WasapiOut? s_out;
    static NAudio.Wave.SampleProviders.MixingSampleProvider? s_mix;
    static System.Threading.Timer? s_idle;
    static int s_rate, s_channels;
    static readonly Dictionary<Kind, float[]> s_mono = new();   // som pronto (mono) na taxa da saída atual

    /// <summary>Abre a saída de áudio antes do clique (a ilha ou o mixer abriram): o primeiro som já sai na hora.</summary>
    public static void Warm() => System.Threading.ThreadPool.QueueUserWorkItem(_ => { lock (s_lock) { try { Ensure(); } catch { Close(); } } });

    public static void Play(Kind kind)
    {
        System.Threading.ThreadPool.QueueUserWorkItem(_ =>
        {
            lock (s_lock)
            {
                try
                {
                    Ensure();
                    if (!s_mono.TryGetValue(kind, out var mono)) s_mono[kind] = mono = Make(kind, s_rate);
                    s_mix!.AddMixerInput(new Clip(mono, s_channels, s_mix.WaveFormat));
                }
                catch { Close(); }   // sem dispositivo de áudio (ou trocou): fica em silêncio e tenta de novo no próximo
            }
        });
    }

    static void Ensure()
    {
        s_idle ??= new System.Threading.Timer(_ => { lock (s_lock) Close(); });
        s_idle.Change(15000, System.Threading.Timeout.Infinite);
        if (s_out != null && s_out.PlaybackState == NAudio.Wave.PlaybackState.Playing) return;
        Close();
        using (var en = new NAudio.CoreAudioApi.MMDeviceEnumerator())
        using (var dev = en.GetDefaultAudioEndpoint(NAudio.CoreAudioApi.DataFlow.Render, NAudio.CoreAudioApi.Role.Multimedia))
        {
            var mf = dev.AudioClient.MixFormat;   // formato do próprio Windows: sem conversão no meio
            if (mf.SampleRate != s_rate) s_mono.Clear();
            s_rate = mf.SampleRate; s_channels = Math.Clamp(mf.Channels, 1, 8);
        }
        s_mix = new NAudio.Wave.SampleProviders.MixingSampleProvider(NAudio.Wave.WaveFormat.CreateIeeeFloatWaveFormat(s_rate, s_channels)) { ReadFully = true };
        s_out = new NAudio.Wave.WasapiOut(NAudio.CoreAudioApi.AudioClientShareMode.Shared, true, 20);   // 20 ms de buffer
        s_out.Init(new NAudio.Wave.SampleProviders.SampleToWaveProvider(s_mix));
        s_out.Play();
    }

    static void Close()
    {
        try { s_out?.Stop(); } catch { }
        try { s_out?.Dispose(); } catch { }
        s_out = null; s_mix = null;
    }

    // Toca um som mono em todos os canais da saída
    sealed class Clip : NAudio.Wave.ISampleProvider
    {
        readonly float[] _mono; readonly int _ch; int _pos;
        public Clip(float[] mono, int channels, NAudio.Wave.WaveFormat fmt) { _mono = mono; _ch = channels; WaveFormat = fmt; }
        public NAudio.Wave.WaveFormat WaveFormat { get; }
        public int Read(float[] buffer, int offset, int count)
        {
            int frames = Math.Min(count / _ch, _mono.Length - _pos);
            for (int f = 0; f < frames; f++)
            {
                float v = _mono[_pos++];
                for (int c = 0; c < _ch; c++) buffer[offset + f * _ch + c] = v;
            }
            return frames * _ch;
        }
    }

    // ---- os sons (picos de ~0,3–0,4: bem mais presentes que o tique do slider, sem assustar) ----
    static float[] Make(Kind kind, int rate)
    {
        var d = new double[(int)(rate * (kind == Kind.TaskDone ? 0.42 : 0.22))];
        switch (kind)
        {
            case Kind.WaterAdd:      // "blup": gota encorpada, sobe de altura rápido, com um corpo grave por baixo
                Tone(d, rate, 0, 330, 1050, 0.010, 0.070, 0.42);
                Tone(d, rate, 0, 165, 330, 0.010, 0.050, 0.18);
                break;
            case Kind.WaterRemove:   // "tuc" descendo, curtinho
                Tone(d, rate, 0, 900, 520, 0.012, 0.030, 0.30);
                break;
            case Kind.TaskDone:      // "di-ding": duas notas subindo (Mi e Lá agudos), com brilho
                Tone(d, rate, 0.000, 1318.5, 1318.5, 1, 0.090, 0.30, harmonic: 0.25);
                Tone(d, rate, 0.070, 1760.0, 1760.0, 1, 0.160, 0.32, harmonic: 0.25);
                break;
            case Kind.TaskUndo:      // uma nota mais grave, curta
                Tone(d, rate, 0, 740, 700, 0.02, 0.050, 0.26);
                break;
        }
        var f = new float[d.Length];
        for (int i = 0; i < d.Length; i++) f[i] = (float)Math.Clamp(d[i], -0.95, 0.95);
        return f;
    }

    // Tom com a altura indo de fromHz a toHz (em "glide" s) e volume caindo em "decay" s; 1,5 ms de subida (sem estalo)
    static void Tone(double[] d, int rate, double start, double fromHz, double toHz, double glide, double decay, double gain, double harmonic = 0)
    {
        double phase = 0;
        for (int i = (int)(start * rate); i < d.Length; i++)
        {
            double t = i / (double)rate - start;
            double freq = toHz + (fromHz - toHz) * Math.Exp(-t / glide);
            phase += 2 * Math.PI * freq / rate;
            double env = Math.Min(1, t / 0.0015) * Math.Exp(-t / decay);
            if (env < 0.0003 && t > 0.02) break;
            d[i] += gain * env * (Math.Sin(phase) + harmonic * Math.Sin(2 * phase));
        }
    }
}

/// <summary>Gera o ícone da bandeja por código (sem precisar de arquivo .ico).</summary>
static class IconFactory
{
    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr handle);

    /// <summary>Ícone da bandeja escolhido em Configurações (TrayIcon): "default" (o logo), "mascot" (o mascote em
    /// pixel, mesmo desenho do MASCOT_PX do shared.js) ou "speaker" (alto-falante de traço). Desenhado no tamanho
    /// que o Windows usa na bandeja (16/20/24/32 px conforme a escala), para o pixel art não borrar.</summary>
    public static System.Drawing.Icon Create(string style)
    {
        int size = Math.Clamp(System.Windows.Forms.SystemInformation.SmallIconSize.Width, 16, 64);
        return style switch
        {
            "mascot" => ToIcon(Mascot(size)),
            "speaker" => ToIcon(Speaker(size)),
            _ => Create(),
        };
    }

    // Mascote: as mesmas linhas do M_FACE + olhos "open" do shared.js (16×10 quadradinhos)
    static readonly string[] Face =
    {
        "..WWWWWWWWWWWW..", ".WWWWWWWWWWWWWW.", "WWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWW",
        "WWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWW", "SWWWWWWWWWWWWWWS", ".SSSSSSSSSSSSSS.",
    };
    static readonly string[] Eyes = { "...aa......aa...", "...bb......bb...", "...cc......cc...", "...dd......dd..." };   // linhas 2 a 5

    static System.Drawing.Color Pal(char c) => c switch
    {
        'W' => System.Drawing.Color.FromArgb(0xf9, 0xf9, 0xf9), 'S' => System.Drawing.Color.FromArgb(0xc9, 0xce, 0xd6),
        'a' => System.Drawing.Color.FromArgb(0x00, 0x2e, 0x5f), 'b' => System.Drawing.Color.FromArgb(0x0d, 0x40, 0x77),
        'c' => System.Drawing.Color.FromArgb(0x3d, 0x6a, 0x99), _ => System.Drawing.Color.FromArgb(0xa9, 0xc0, 0xd9),
    };

    static System.Drawing.Bitmap Mascot(int size)
    {
        var bmp = new System.Drawing.Bitmap(size, size);
        int cell = Math.Max(1, size / 16);                       // quadradinho inteiro: o pixel art fica nítido
        int ox = (size - 16 * cell) / 2, oy = (size - 10 * cell) / 2;
        using var g = System.Drawing.Graphics.FromImage(bmp);
        g.Clear(System.Drawing.Color.Transparent);
        // contorno escuro em volta (o mascote é branco: não some na barra de tarefas clara)
        using (var edge = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(200, 9, 9, 9)))
            for (int y = 0; y < 10; y++)
                for (int x = 0; x < 16; x++)
                    if (Face[y][x] != '.') g.FillRectangle(edge, ox + x * cell - 1, oy + y * cell - 1, cell + 2, cell + 2);
        for (int y = 0; y < 10; y++)
            for (int x = 0; x < 16; x++)
            {
                char ch = y is >= 2 and <= 5 && Eyes[y - 2][x] != '.' ? Eyes[y - 2][x] : Face[y][x];
                if (ch == '.') continue;
                using var b = new System.Drawing.SolidBrush(Pal(ch));
                g.FillRectangle(b, ox + x * cell, oy + y * cell, cell, cell);
            }
        return bmp;
    }

    // Alto-falante de traço (como os ícones da interface: traço 1,6 numa caixa de 24), branco no círculo preto do logo
    static System.Drawing.Bitmap Speaker(int size)
    {
        var bmp = new System.Drawing.Bitmap(size, size);
        float k = size / 24f;
        using var g = System.Drawing.Graphics.FromImage(bmp);
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.Clear(System.Drawing.Color.Transparent);
        using (var bg = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(255, 9, 9, 9))) g.FillEllipse(bg, 0, 0, size - 1, size - 1);
        using (var ring = new System.Drawing.Pen(System.Drawing.Color.FromArgb(70, 255, 255, 255), 1f)) g.DrawEllipse(ring, 0.5f, 0.5f, size - 2, size - 2);
        using var pen = new System.Drawing.Pen(System.Drawing.Color.White, Math.Max(1.2f, 1.8f * k))
        {
            StartCap = System.Drawing.Drawing2D.LineCap.Round, EndCap = System.Drawing.Drawing2D.LineCap.Round,
            LineJoin = System.Drawing.Drawing2D.LineJoin.Round,
        };
        // corpo: retângulo + cone
        var body = new[] { new System.Drawing.PointF(5.5f * k, 9.5f * k), new(8.5f * k, 9.5f * k), new(12.5f * k, 6f * k),
                           new(12.5f * k, 18f * k), new(8.5f * k, 14.5f * k), new(5.5f * k, 14.5f * k) };
        g.DrawPolygon(pen, body);
        // ondas
        g.DrawArc(pen, 11.5f * k, 9f * k, 4.5f * k, 6f * k, -55, 110);
        g.DrawArc(pen, 11.5f * k, 6.5f * k, 8f * k, 11f * k, -55, 110);
        return bmp;
    }

    static System.Drawing.Icon ToIcon(System.Drawing.Bitmap bmp)
    {
        using (bmp)
        {
            IntPtr h = bmp.GetHicon();
            try
            {
                using var tmp = System.Drawing.Icon.FromHandle(h);
                return (System.Drawing.Icon)tmp.Clone();
            }
            finally { DestroyIcon(h); }
        }
    }

    public static System.Drawing.Icon Create()
    {
        using var bmp = new System.Drawing.Bitmap(32, 32);
        using (var g = System.Drawing.Graphics.FromImage(bmp))
        {
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            g.Clear(System.Drawing.Color.Transparent);

            // Círculo preto com uma borda clarinha (não some na barra de tarefas escura) e o logo branco.
            // Mesmo desenho do Volum.ico, dos ícones da Store e do site (Store\make-assets.ps1).
            using var bg = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(255, 9, 9, 9));
            g.FillEllipse(bg, 0, 0, 31, 31);
            using var ring = new System.Drawing.Pen(System.Drawing.Color.FromArgb(70, 255, 255, 255), 1f);
            g.DrawEllipse(ring, 0.5f, 0.5f, 30, 30);
            using var line = new System.Drawing.Pen(System.Drawing.Color.White, 2.5f)
            {
                StartCap = System.Drawing.Drawing2D.LineCap.Round,
                EndCap = System.Drawing.Drawing2D.LineCap.Round
            };
            using var knob = new System.Drawing.SolidBrush(System.Drawing.Color.White);

            int[] xs = { 9, 16, 23 };
            int[] ys = { 20, 11, 17 };
            for (int i = 0; i < 3; i++)
            {
                g.DrawLine(line, xs[i], 7, xs[i], 25);
                g.FillEllipse(knob, xs[i] - 3.5f, ys[i] - 3.5f, 7, 7);
            }
        }

        IntPtr h = bmp.GetHicon();
        try
        {
            using var tmp = System.Drawing.Icon.FromHandle(h);
            return (System.Drawing.Icon)tmp.Clone();
        }
        finally
        {
            DestroyIcon(h);
        }
    }
}
