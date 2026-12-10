using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>
/// Uso das IAs (página "IA" da ilha). Duas medidas, tudo local (ai.json na pasta de dados; nada vai para a rede):
/// <list type="bullet">
/// <item><b>Tempo</b>: quanto tempo cada IA ficou na frente. App instalado = pelo nome do programa; no navegador = pelo
/// título da aba (a janela do navegador leva o título da aba). Por aviso do Windows (janela da frente mudou / título mudou),
/// sem ficar conferindo; um timer de 30 s roda só enquanto uma IA está na frente (para parar de contar com o PC parado).
/// Volum fechado ou IA minimizada = não conta (o Windows não guarda esse histórico).</item>
/// <item><b>Tokens</b>: lidos dos registros que as ferramentas de programação gravam no PC (Claude Code em
/// ~/.claude/projects, Codex em ~/.codex/sessions). Leitura só do pedaço novo de cada arquivo (posição guardada em
/// ai-scan.json), quando os arquivos mudam (FileSystemWatcher + espera de 20 s). Uso fora do Volum também conta, no dia certo.</item>
/// </list>
/// Só funciona com a ilha ligada e a opção ligada (IslandForm.Apply → AiUsage.Apply). O Volum nunca lê o conteúdo das
/// conversas: do título da aba só sai "é a IA X ou não"; dos registros, só data, número de tokens e o id da mensagem.
/// </summary>
static class AiUsage
{
    /// <summary>IAs reconhecidas, na ordem da lista das configurações (igual ao ai-brands.js, que tem nomes e ícones).</summary>
    public static readonly string[] Ids = { "claude", "chatgpt", "gemini", "copilot", "perplexity", "grok", "deepseek", "lechat", "metaai" };

    // Programa (nome do processo, minúsculo) → IA. O Claude Code roda dentro do terminal (sem janela própria): conta pelos tokens.
    static readonly Dictionary<string, string> Apps = new()
    {
        ["claude"] = "claude", ["chatgpt"] = "chatgpt", ["perplexity"] = "perplexity", ["grok"] = "grok",
        ["deepseek"] = "deepseek", ["copilot"] = "copilot", ["microsoft.copilot"] = "copilot",
        ["orca"] = "claude",   // Orca: app que conversa com o Claude (Claude Code) numa janela própria (pedido do Esdras, 10/12)
    };
    // Navegadores: só neles o título vale (um arquivo "claude.md" aberto no editor não é uso de IA)
    static readonly HashSet<string> Browsers = new()
    {
        "chrome", "msedge", "firefox", "brave", "opera", "opera_gx", "vivaldi", "arc", "zen", "floorp", "librewolf",
        "waterfox", "thorium", "yandex", "chromium", "comet", "dia",
    };
    // Título da aba → IA (palavra inteira; a ordem importa: "Le Chat" antes de qualquer "chat" genérico)
    static readonly (string Id, Regex Re)[] Titles =
    {
        ("chatgpt", new Regex(@"\bChatGPT\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("claude", new Regex(@"\bClaude\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("gemini", new Regex(@"\bGemini\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("copilot", new Regex(@"\bCopilot\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("perplexity", new Regex(@"\bPerplexity\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("grok", new Regex(@"\bGrok\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("deepseek", new Regex(@"\bDeepSeek\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("lechat", new Regex(@"\bLe Chat\b|\bMistral AI\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
        ("metaai", new Regex(@"\bMeta AI\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)),
    };

    const int IdleLimitSec = 120;   // sem mexer no PC há 2 min: para de contar (volta a contar quando mexer)

    /// <summary>Mudou algo que a ilha mostra (tempo andou, IA da frente trocou, tokens novos, virou o dia).</summary>
    public static event Action? Changed;

    static readonly object s_lock = new();
    // dia (aaaa-mm-dd) → IA → [segundos, tokens]
    static Dictionary<string, Dictionary<string, long[]>> s_days = new();
    static bool s_loaded, s_on, s_tokensOn, s_dirty;

    // ---------- ligar / desligar ----------

    /// <summary>Liga/desliga tudo (chamado na thread da interface). tokens = ler os registros das ferramentas de programação.</summary>
    public static void Apply(bool on, bool tokens)
    {
        Load();
        if (on && !s_on) { StartTime(); Detect(); }
        if (!on && s_on) StopTime();
        s_on = on;
        bool wantTokens = on && tokens;
        if (wantTokens && !s_tokensOn) StartTokens();
        if (!wantTokens && s_tokensOn) StopTokens();
        s_tokensOn = wantTokens;
        Changed?.Invoke();
    }

    /// <summary>Volum fechando: grava o tempo que estava correndo.</summary>
    public static void Shutdown()
    {
        if (s_on) { Credit(DateTime.Now); }
        Save(force: true);
    }

    // ---------- tempo (janela da frente) ----------

    static IntPtr s_fgHook, s_nameHook;
    static WinEventProc? s_proc;   // guardado: o Windows chama enquanto o gancho existir
    static Timer? s_tick;
    static string? s_cur;          // IA na frente agora (null = nenhuma)
    static DateTime s_since;       // desde quando está contando (hora local)
    static bool s_paused;          // PC parado: a IA continua na frente, mas não conta
    static readonly Dictionary<uint, string> s_procNames = new();

    static void StartTime()
    {
        s_proc = OnWinEvent;
        s_fgHook = SetWinEventHook(3 /* EVENT_SYSTEM_FOREGROUND */, 3, IntPtr.Zero, s_proc, 0, 0, 0);
        WatchTitles(GetForegroundWindow());
        s_tick = new Timer { Interval = 30_000 };
        s_tick.Tick += (_, _) => OnTick();
        Microsoft.Win32.SystemEvents.SessionSwitch += OnSessionSwitch;
        Microsoft.Win32.SystemEvents.PowerModeChanged += OnPower;
        Microsoft.Win32.SystemEvents.TimeChanged += OnTimeChanged;
        Check();
    }

    static void StopTime()
    {
        Credit(DateTime.Now);
        s_cur = null;
        if (s_fgHook != IntPtr.Zero) { UnhookWinEvent(s_fgHook); s_fgHook = IntPtr.Zero; }
        if (s_nameHook != IntPtr.Zero) { UnhookWinEvent(s_nameHook); s_nameHook = IntPtr.Zero; }
        s_namePid = 0;
        s_tick?.Stop(); s_tick?.Dispose(); s_tick = null;
        Microsoft.Win32.SystemEvents.SessionSwitch -= OnSessionSwitch;
        Microsoft.Win32.SystemEvents.PowerModeChanged -= OnPower;
        Microsoft.Win32.SystemEvents.TimeChanged -= OnTimeChanged;
        Save(force: true);
    }

    // Título mudou (trocou de aba no navegador): escuta só o programa da frente. Antes escutava o Windows inteiro, e
    // qualquer título mudando (terminal, player, abas no fundo) acordava o Volum.
    static uint s_namePid;
    static void WatchTitles(IntPtr fg)
    {
        GetWindowThreadProcessId(fg, out uint pid);
        if (pid == s_namePid && s_nameHook != IntPtr.Zero) return;
        if (s_nameHook != IntPtr.Zero) { UnhookWinEvent(s_nameHook); s_nameHook = IntPtr.Zero; }
        s_namePid = pid;
        if (pid != 0 && s_proc != null)
            s_nameHook = SetWinEventHook(0x800C /* EVENT_OBJECT_NAMECHANGE */, 0x800C, IntPtr.Zero, s_proc, pid, 0, 2 /* WINEVENT_SKIPOWNPROCESS */);
    }

    static void OnWinEvent(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time)
    {
        if (ev == 3) WatchTitles(hwnd);
        // Mudança de título de qualquer coisa do Windows chega aqui: só interessa a janela da frente (o objeto da janela, não um botão dela)
        if (ev == 0x800C && (idObject != 0 || hwnd != GetForegroundWindow())) return;
        Check();
    }

    static void OnSessionSwitch(object? s, Microsoft.Win32.SessionSwitchEventArgs e)
    {
        if (e.Reason is Microsoft.Win32.SessionSwitchReason.SessionLock or Microsoft.Win32.SessionSwitchReason.ConsoleDisconnect)
        { Credit(DateTime.Now); s_cur = null; s_tick?.Stop(); Save(force: true); Changed?.Invoke(); }
        else if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionUnlock) Check();
    }

    static void OnPower(object? s, Microsoft.Win32.PowerModeChangedEventArgs e)
    {
        if (e.Mode == Microsoft.Win32.PowerModes.Suspend) { Credit(DateTime.Now); s_cur = null; s_tick?.Stop(); Save(force: true); }
        else if (e.Mode == Microsoft.Win32.PowerModes.Resume) { Check(); Changed?.Invoke(); }
    }

    // Relógio do Windows mudou (fuso, horário de verão, acerto): recomeça a contagem daqui, sem creditar o salto
    static void OnTimeChanged(object? s, EventArgs e) { s_since = DateTime.Now; Changed?.Invoke(); }

    /// <summary>Confere qual IA está na frente agora e fecha a conta da anterior.</summary>
    static void Check()
    {
        string? id = null;
        try { id = Identify(GetForegroundWindow()); } catch { }
        if (id == s_cur && !s_paused) return;
        var now = DateTime.Now;
        Credit(now);
        s_cur = id;
        s_since = now;
        s_paused = false;
        if (id != null) { if (s_tick != null && !s_tick.Enabled) s_tick.Start(); }
        else s_tick?.Stop();
        Changed?.Invoke();
    }

    static void OnTick()
    {
        var now = DateTime.Now;
        long idle = IdleMs() / 1000;
        if (s_cur == null) { s_tick?.Stop(); return; }
        if (!s_paused && idle >= IdleLimitSec)
        {
            // parado: conta só até a última vez que mexeu
            Credit(now.AddSeconds(-idle));
            s_paused = true;
        }
        else if (s_paused && idle < 30)
        {
            s_paused = false;
            s_since = now.AddSeconds(-idle);
        }
        else if (!s_paused) { Credit(now); s_since = now; }
        Save(force: false);
        Changed?.Invoke();
    }

    /// <summary>Soma o tempo de s_since até "until" na IA da frente (dividindo na meia-noite, se passou dela).</summary>
    static void Credit(DateTime until)
    {
        if (s_cur == null || s_paused) return;
        var from = s_since;
        if (until <= from) return;
        if ((until - from).TotalHours > 12) from = until.AddHours(-12);   // proteção (PC dormiu sem avisar)
        lock (s_lock)
        {
            while (from < until)
            {
                var end = from.Date.AddDays(1);
                if (end > until) end = until;
                Add(from.Date, s_cur, (long)Math.Round((end - from).TotalSeconds), 0);
                from = end;
            }
            s_dirty = true;
        }
        s_since = until;
    }

    /// <summary>A IA desta janela (ou null). App = pelo programa; navegador = pelo título da aba.</summary>
    static string? Identify(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return null;
        GetWindowThreadProcessId(hwnd, out uint pid);
        if (pid == 0 || pid == (uint)Environment.ProcessId) return null;
        var proc = ProcName(pid);
        if (proc.Length == 0) return null;
        if (Apps.TryGetValue(proc, out var app)) return Counts(app) ? app : null;
        // Apps da Store por trás do ApplicationFrameHost: o título é o nome do app
        if (!Browsers.Contains(proc) && proc != "applicationframehost") return null;
        var title = WindowTitle(hwnd);
        if (title.Length == 0) return null;
        foreach (var (id, re) in Titles) if (re.IsMatch(title)) return Counts(id) ? id : null;
        return null;
    }

    static string ProcName(uint pid)
    {
        if (s_procNames.TryGetValue(pid, out var n)) return n;
        try { using var p = Process.GetProcessById((int)pid); n = p.ProcessName.ToLowerInvariant(); }
        catch { n = ""; }
        if (s_procNames.Count > 300) s_procNames.Clear();   // ids de processo são reaproveitados: lista curta e renovada
        s_procNames[pid] = n;
        return n;
    }

    static string WindowTitle(IntPtr hwnd)
    {
        int len = GetWindowTextLength(hwnd);
        if (len <= 0) return "";
        var sb = new StringBuilder(Math.Min(len, 512) + 1);
        GetWindowText(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    // ---------- tokens (registros das ferramentas de programação) ----------

    static FileSystemWatcher? s_claudeWatch, s_codexWatch;
    static System.Threading.Timer? s_scanLater;
    static int s_scanning;
    // arquivo → [tamanho lido, último id de mensagem] (posição para ler só o pedaço novo)
    static Dictionary<string, ScanPos> s_scan = new();
    sealed class ScanPos { public long Pos { get; set; } public string Last { get; set; } = ""; }

    static string Home => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    static string ClaudeDir => Path.Combine(Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR") is { Length: > 0 } c ? c : Path.Combine(Home, ".claude"), "projects");
    static string CodexDir => Path.Combine(Environment.GetEnvironmentVariable("CODEX_HOME") is { Length: > 0 } c ? c : Path.Combine(Home, ".codex"), "sessions");

    static void StartTokens()
    {
        s_claudeWatch = Watch(ClaudeDir);
        s_codexWatch = Watch(CodexDir);
        ScanSoon(15_000);   // primeira leitura um pouco depois de abrir (não pesa a abertura)
    }

    static void StopTokens()
    {
        s_claudeWatch?.Dispose(); s_claudeWatch = null;
        s_codexWatch?.Dispose(); s_codexWatch = null;
        s_scanLater?.Dispose(); s_scanLater = null;
    }

    static FileSystemWatcher? Watch(string dir)
    {
        try
        {
            if (!Directory.Exists(dir)) return null;
            var w = new FileSystemWatcher(dir, "*.jsonl") { IncludeSubdirectories = true, NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName };
            w.Changed += (_, _) => ScanSoon(20_000);
            w.Created += (_, _) => ScanSoon(20_000);
            w.EnableRaisingEvents = true;
            return w;
        }
        catch { return null; }
    }

    // Várias gravações seguidas (a ferramenta escreve a cada resposta) viram uma leitura só, 20 s depois da última
    static void ScanSoon(int ms)
    {
        s_scanLater ??= new System.Threading.Timer(_ => ScanNow());
        try { s_scanLater.Change(ms, System.Threading.Timeout.Infinite); } catch { }
    }

    static void ScanNow()
    {
        if (System.Threading.Interlocked.Exchange(ref s_scanning, 1) == 1) return;
        try
        {
            bool any = false;
            any |= ScanDir(ClaudeDir, ReadClaudeLine, "claude");
            any |= ScanDir(CodexDir, ReadCodexLine, "chatgpt");
            SaveScan();   // posições: só esta thread mexe nelas
            if (any) { Save(force: true); Changed?.Invoke(); }
        }
        catch { }
        finally { System.Threading.Interlocked.Exchange(ref s_scanning, 0); }
    }

    delegate (DateTime When, long Tokens, string Key)? LineReader(JsonElement root);

    static bool ScanDir(string dir, LineReader read, string ai)
    {
        if (!Directory.Exists(dir)) return false;
        bool any = false;
        IEnumerable<string> files;
        try { files = Directory.EnumerateFiles(dir, "*.jsonl", SearchOption.AllDirectories).ToList(); } catch { return false; }
        foreach (var f in files)
        {
            try
            {
                var info = new FileInfo(f);
                if (!s_scan.TryGetValue(f, out var pos)) s_scan[f] = pos = new ScanPos();
                if (info.Length < pos.Pos) pos.Pos = 0;          // arquivo refeito: lê de novo (o id evita contar a mesma resposta seguida)
                if (info.Length == pos.Pos) continue;
                using var fs = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                fs.Seek(pos.Pos, SeekOrigin.Begin);
                var buf = new byte[info.Length - pos.Pos];
                int got = 0, n;
                while (got < buf.Length && (n = fs.Read(buf, got, buf.Length - got)) > 0) got += n;
                // Só linhas completas (a ferramenta pode estar no meio de uma gravação)
                int end = Array.LastIndexOf(buf, (byte)'\n', got - 1 < 0 ? 0 : got - 1);
                if (end < 0) continue;
                int start = 0;
                for (int i = 0; i <= end; i++)
                {
                    if (buf[i] != (byte)'\n') continue;
                    var line = new ReadOnlySpan<byte>(buf, start, i - start);
                    start = i + 1;
                    if (line.Length < 20 || line.IndexOf("usage"u8) < 0 && line.IndexOf("token_count"u8) < 0) continue;   // filtro rápido antes do JSON
                    try
                    {
                        var reader = new Utf8JsonReader(line);
                        using var doc = JsonDocument.ParseValue(ref reader);
                        if (read(doc.RootElement) is not { } r || r.Tokens <= 0) continue;
                        // A mesma resposta aparece em várias linhas seguidas (uma por pedaço): conta uma vez
                        if (r.Key.Length > 0 && r.Key == pos.Last) continue;
                        pos.Last = r.Key;
                        if (!Counts(ai)) continue;   // IA desligada nas configurações: lê (anda a posição), não conta
                        lock (s_lock) { Add(r.When.Date, ai, 0, r.Tokens); s_dirty = true; }
                        any = true;
                    }
                    catch { }
                }
                pos.Pos += end + 1;
            }
            catch { }
        }
        // Arquivos que não existem mais saem da lista de posições
        foreach (var gone in s_scan.Keys.Where(k => k.StartsWith(dir, StringComparison.OrdinalIgnoreCase) && !File.Exists(k)).ToList()) s_scan.Remove(gone);
        return any;
    }

    /// <summary>Claude Code: linhas "assistant" com message.usage. Total = entrada + saída + cache (o que a ferramenta processou).</summary>
    static (DateTime, long, string)? ReadClaudeLine(JsonElement r)
    {
        if (!r.TryGetProperty("message", out var m) || m.ValueKind != JsonValueKind.Object) return null;
        if (!m.TryGetProperty("usage", out var u) || u.ValueKind != JsonValueKind.Object) return null;
        if (!r.TryGetProperty("timestamp", out var ts) || !ts.TryGetDateTime(out var when)) return null;
        long T(string k) => u.TryGetProperty(k, out var v) && v.TryGetInt64(out var x) ? x : 0;
        long total = T("input_tokens") + T("output_tokens") + T("cache_creation_input_tokens") + T("cache_read_input_tokens");
        string mid = m.TryGetProperty("id", out var id) ? id.GetString() ?? "" : "", rid = r.TryGetProperty("requestId", out var rq) ? rq.GetString() ?? "" : "";
        string key = mid.Length + rid.Length == 0 ? "" : mid + ":" + rid;
        return (when.ToLocalTime(), total, key);
    }

    /// <summary>Codex: eventos "token_count" com info.last_token_usage.total_tokens (o gasto daquela resposta).
    /// Sem teste com o Codex de verdade (não instalado no PC do desenvolvimento).</summary>
    static (DateTime, long, string)? ReadCodexLine(JsonElement r)
    {
        if (!r.TryGetProperty("payload", out var p) || p.ValueKind != JsonValueKind.Object) return null;
        if (!p.TryGetProperty("type", out var t) || t.GetString() != "token_count") return null;
        if (!p.TryGetProperty("info", out var info) || info.ValueKind != JsonValueKind.Object) return null;
        if (!info.TryGetProperty("last_token_usage", out var last) || last.ValueKind != JsonValueKind.Object) return null;
        if (!last.TryGetProperty("total_tokens", out var tt) || !tt.TryGetInt64(out var total)) return null;
        if (!r.TryGetProperty("timestamp", out var ts) || !ts.TryGetDateTime(out var when)) return null;
        // o mesmo evento repetido seguido tem o mesmo total acumulado
        string key = info.TryGetProperty("total_token_usage", out var tu) && tu.TryGetProperty("total_tokens", out var cum) ? cum.GetRawText() : "";
        return (when.ToLocalTime(), total, key);
    }

    // ---------- dados (ai.json) ----------

    static string FilePath => Path.Combine(AppSettings.DataFolder, "ai.json");
    static string ScanPath => Path.Combine(AppSettings.DataFolder, "ai-scan.json");
    static DateTime s_lastSave;

    static void Add(DateTime day, string ai, long sec, long tokens)
    {
        var k = day.ToString("yyyy-MM-dd");
        if (!s_days.TryGetValue(k, out var d)) s_days[k] = d = new();
        if (!d.TryGetValue(ai, out var v)) d[ai] = v = new long[2];
        v[0] += sec; v[1] += tokens;
    }

    static void Load()
    {
        if (s_loaded) return;
        s_loaded = true;
        System.Windows.Forms.Application.ApplicationExit += (_, _) => Shutdown();   // grava o tempo que estava correndo
        try { if (File.Exists(FilePath)) s_days = JsonSerializer.Deserialize<Dictionary<string, Dictionary<string, long[]>>>(File.ReadAllText(FilePath)) ?? new(); } catch { }
        try { if (File.Exists(ScanPath)) s_scan = JsonSerializer.Deserialize<Dictionary<string, ScanPos>>(File.ReadAllText(ScanPath)) ?? new(); } catch { }
    }

    static void Save(bool force)
    {
        if (!s_dirty) return;
        if (!force && (DateTime.UtcNow - s_lastSave).TotalSeconds < 60) return;   // no máximo 1×/min enquanto conta
        string json;
        lock (s_lock)
        {
            // guarda ~13 meses (o "ano" é o ano do calendário; o resto não aparece em lugar nenhum)
            var cut = DateTime.Today.AddDays(-400).ToString("yyyy-MM-dd");
            foreach (var old in s_days.Keys.Where(k => string.CompareOrdinal(k, cut) < 0).ToList()) s_days.Remove(old);
            json = JsonSerializer.Serialize(s_days);
            s_dirty = false;
        }
        try { Directory.CreateDirectory(AppSettings.DataFolder); File.WriteAllText(FilePath, json); s_lastSave = DateTime.UtcNow; } catch { }
    }

    static void SaveScan()
    {
        try { Directory.CreateDirectory(AppSettings.DataFolder); File.WriteAllText(ScanPath, JsonSerializer.Serialize(s_scan)); } catch { }
    }

    // ---------- quais IAs contam (lista nas configurações) ----------

    static Dictionary<string, bool> Map => AppSettings.Current.AiApps;
    static readonly HashSet<string> s_installed = new();   // achadas instaladas (Detect)

    /// <summary>A pessoa ligou/desligou esta IA nas configurações.</summary>
    public static void SetApp(string id, bool on)
    {
        if (Array.IndexOf(Ids, id) < 0) return;
        lock (Map) Map[id] = on;
        AppSettings.Current.Save();
        if (!on && s_cur == id) Check();   // estava contando: para agora
        Changed?.Invoke();
    }

    static bool IsOn(string id) { lock (Map) return Map.TryGetValue(id, out var on) && on; }

    /// <summary>Esta IA conta? Achada pela 1ª vez (usando agora) = liga sozinha. Desligada pela pessoa = não.</summary>
    static bool Counts(string id)
    {
        lock (Map)
        {
            if (Map.TryGetValue(id, out var on)) return on;
            Map[id] = true;
        }
        AutoOn();
        return true;
    }

    static void AutoOn()
    {
        try { AppSettings.Current.Save(); } catch { }
        SettingsForm.RefreshIfOpen();   // a lista das configurações abertas acende a IA achada
        Changed?.Invoke();
    }

    /// <summary>Para a lista das configurações: cada IA, se conta e se foi achada (instalada ou já usada).</summary>
    public static object AppList()
    {
        Load();
        var used = new HashSet<string>();
        lock (s_lock) foreach (var d in s_days.Values) foreach (var k in d.Keys) used.Add(k);
        lock (Map)
            return Ids.Select(id => new { id, on = Map.TryGetValue(id, out var on) && on, found = s_installed.Contains(id) || used.Contains(id) }).ToArray();
    }

    /// <summary>Procura as IAs instaladas (apps da Store, atalhos do menu Iniciar, inclusive sites instalados como app,
    /// e as ferramentas de programação). Só nomes de pastas e atalhos. As achadas sem chave ligam sozinhas.</summary>
    static void Detect()
    {
        System.Threading.ThreadPool.QueueUserWorkItem(_ =>
        {
            var found = new HashSet<string>();
            void Name(string n)
            {
                foreach (var (id, re) in Titles) if (re.IsMatch(n)) found.Add(id);
                if (Regex.IsMatch(n, @"^(Claude|AnthropicClaude)(_|$)", RegexOptions.IgnoreCase)) found.Add("claude");
                if (Regex.IsMatch(n, @"^OpenAI\.ChatGPT", RegexOptions.IgnoreCase)) found.Add("chatgpt");
                if (Regex.IsMatch(n, @"^Microsoft\.Copilot", RegexOptions.IgnoreCase)) found.Add("copilot");
                if (Regex.IsMatch(n, @"^PerplexityAI\.", RegexOptions.IgnoreCase)) found.Add("perplexity");
            }
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            try { foreach (var d in Directory.EnumerateDirectories(Path.Combine(local, "Packages"))) Name(Path.GetFileName(d)); } catch { }
            try { if (Directory.Exists(Path.Combine(local, "AnthropicClaude"))) found.Add("claude"); } catch { }
            foreach (var menu in new[] { Environment.GetFolderPath(Environment.SpecialFolder.Programs), Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms) })
                try { foreach (var f in Directory.EnumerateFiles(menu, "*.lnk", SearchOption.AllDirectories)) Name(Path.GetFileNameWithoutExtension(f)); } catch { }
            try { if (Directory.Exists(ClaudeDir)) found.Add("claude"); if (Directory.Exists(CodexDir)) found.Add("chatgpt"); } catch { }
            lock (s_lock) foreach (var d in s_days.Values) foreach (var k in d.Keys) found.Add(k);   // já usadas antes (dados de versões sem a lista)
            bool added = false;
            lock (Map)
            {
                s_installed.Clear(); s_installed.UnionWith(found);
                foreach (var id in found) if (!Map.ContainsKey(id)) { Map[id] = true; added = true; }
            }
            if (added) AutoOn(); else SettingsForm.RefreshIfOpen();
        });
    }

    // ---------- o que a ilha mostra ----------

    /// <summary>IA na frente agora (para o tempo de hoje andar na tela entre um aviso e outro).</summary>
    public static string? Current => s_paused ? null : s_cur;

    /// <summary>Totais por período (hoje, semana, mês e ano do calendário), maiores primeiro. Inclui o tempo correndo agora.</summary>
    public static object Snapshot()
    {
        var today = DateTime.Today;
        int back = ((int)today.DayOfWeek - (int)System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.FirstDayOfWeek + 7) % 7;
        var weekStart = today.AddDays(-back);
        var monthStart = new DateTime(today.Year, today.Month, 1);
        var yearStart = new DateTime(today.Year, 1, 1);
        long running = s_cur != null && !s_paused ? (long)Math.Max(0, (DateTime.Now - (s_since > today ? s_since : today)).TotalSeconds) : 0;

        object Period(DateTime from)
        {
            var sum = new Dictionary<string, long[]>();
            lock (s_lock)
            {
                foreach (var (k, d) in s_days)
                {
                    if (!DateTime.TryParse(k, out var day) || day < from || day > today) continue;
                    foreach (var (ai, v) in d)
                    {
                        if (!sum.TryGetValue(ai, out var acc)) sum[ai] = acc = new long[2];
                        acc[0] += v[0]; acc[1] += v[1];
                    }
                }
            }
            if (running > 0 && s_cur != null)
            {
                if (!sum.TryGetValue(s_cur, out var acc)) sum[s_cur] = acc = new long[2];
                acc[0] += running;
            }
            return sum.Where(x => (x.Value[0] >= 60 || x.Value[1] > 0) && IsOn(x.Key))
                .OrderByDescending(x => x.Value[0]).ThenByDescending(x => x.Value[1])
                .Select(x => new { id = x.Key, s = x.Value[0], t = x.Value[1] }).ToArray();
        }
        return new { day = Period(today), week = Period(weekStart), month = Period(monthStart), year = Period(yearStart), now = Current };
    }

    // ---------- Windows ----------

    delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int max);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);

    static long IdleMs()
    {
        var info = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() };
        if (!GetLastInputInfo(ref info)) return 0;
        return (uint)Environment.TickCount - info.dwTime;
    }
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
}
