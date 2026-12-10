using System;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Volum;

enum ThemeMode { System, Dark, Light }

/// <summary>Avisos rápidos da ilha, um por tipo (todos ligados por padrão).</summary>
sealed class OsdKindSet
{
    public bool Caps { get; set; } = true;
    public bool Num { get; set; } = true;
    public bool Volume { get; set; } = true;
    public bool Brightness { get; set; } = true;
    public bool Media { get; set; } = true;
    public bool Charger { get; set; } = true;
    public bool AudioOut { get; set; } = true;
    public bool Privacy { get; set; } = true;
    public bool Devices { get; set; } = true;

    /// <summary>Para o JS: { caps: true, ... } com os mesmos nomes usados no JS.</summary>
    public object ToJs() => new { caps = Caps, num = Num, volume = Volume, brightness = Brightness, media = Media, charger = Charger, audioOut = AudioOut, privacy = Privacy, devices = Devices };

    public void FromJs(System.Text.Json.JsonElement k)
    {
        bool B(string n, bool cur) => k.TryGetProperty(n, out var v) && v.ValueKind is System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False ? v.GetBoolean() : cur;
        Caps = B("caps", Caps); Num = B("num", Num); Volume = B("volume", Volume); Brightness = B("brightness", Brightness);
        Media = B("media", Media); Charger = B("charger", Charger); AudioOut = B("audioOut", AudioOut); Privacy = B("privacy", Privacy); Devices = B("devices", Devices);
    }
}

/// <summary>Linha oculta no mixer (o nome serve para mostrar na lista de reexibir, mesmo com o app fechado).</summary>
sealed class HiddenRow
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

/// <summary>Configurações salvas em %AppData%\Volum\settings.json</summary>
sealed class AppSettings
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public ThemeMode Theme { get; set; } = ThemeMode.System;

    // Na primeira execução o app se registra para abrir junto com o Windows
    public bool FirstRunDone { get; set; }

    // Modo leve: sem vidro (acrílico), sem animações e medidores mais lentos
    public bool LightMode { get; set; }

    // Tema visual da ilha e do mixer (Configurações → Temas): "default", "christmas" (Natal), "snowy" (Noite de neve) "candy" (Bengala) ou "sleigh" (Trenó); os de inverno são grátis. Separado do claro/escuro.
    public string Skin { get; set; } = "default";

    // Idioma da interface: "pt" (padrão), "en" ou "es"
    /// <summary>"auto" = o idioma do Windows (padrão de quem instala) ou um dos 16 (Strings.All).</summary>
    public string Language { get; set; } = "auto";
    /// <summary>Já passou pela troca de 23/11/2026 (16 idiomas): quem estava no idioma que o Volum tinha escolhido
    /// sozinho pelo Windows vira "auto"; quem escolheu outro à mão continua nele.</summary>
    public bool LanguageAutoDone { get; set; }

    // Atalho global para abrir o mixer (ex.: no meio de um jogo). Padrão: Ctrl+Alt+V.
    // Mods = soma de GlobalHotkey.Alt/Ctrl/Shift; Key = código da tecla do Windows (VK); Key 0 = desligado.
    public uint HotkeyMods { get; set; } = GlobalHotkey.Ctrl | GlobalHotkey.Alt;
    public uint HotkeyKey { get; set; } = 0x56;   // V

    // Última versão cujas novidades a pessoa já viu (popup "O que tem de novo" no mixer).
    // Vazio em quem atualizou de uma versão sem o popup: essas pessoas veem as novidades.
    public string? LastSeenVersion { get; set; }

    // Tour das novidades (0.13.0): última versão cujo tour a pessoa já viu na ilha (abre sozinha depois de atualizar)
    // e nas configurações (aparece quando ela abre a janela). Instalação nova = já visto (tudo é novo).
    public string? TourIslandSeen { get; set; }
    public string? TourSettingsSeen { get; set; }

    // Última versão em que o aviso "Volum atualizado" (perto da bandeja) já apareceu: aparece uma vez por versão
    public string? UpdateNoticeVersion { get; set; }
    // Pop-up "Curtindo o Volum?" (0.12.0, Feedback.cs): aberturas do mixer contadas, até quando foi adiado, quantas vezes
    // disseram "agora não" e se já acabou
    public int RateOpens { get; set; }
    public DateTime? RateSnoozeUntil { get; set; }
    public int RateLaterCount { get; set; }
    public bool RatePromptDone { get; set; }
    /// <summary>Dia (aaaa-mm-dd) em que saiu o pop-up de avaliação ou o aviso de apoio: os dois nunca no mesmo dia.</summary>
    public string? NagDay { get; set; }
    /// <summary>O aviso de apoio da ilha (uma vez só, 0.12.0) já saiu.</summary>
    public bool SupportNoticeDone { get; set; }

    // Ilha (estilo Dynamic Island) no topo da tela: desligada por padrão (fica visível o tempo todo e gasta memória)
    public bool IslandEnabled { get; set; }

    // A 0.3.0 liga a ilha uma única vez (atualização ou instalação nova), para o Pomodoro, o mascote e o
    // aviso de levantar já chegarem funcionando. Se a pessoa desligar depois, não liga de novo.
    public bool IslandAutoOnDone { get; set; }

    // Indicadores na ilha: Caps Lock, Num Lock, volume e microfone mudo (aparecem por ~1,5 s)
    public bool IslandOsd { get; set; } = true;

    // Com o monitor principal em tela cheia (jogo, vídeo), a ilha vai para o topo de outro monitor (se houver)
    public bool IslandOtherScreen { get; set; } = true;
    // Sair da frente dos apps: quando uma janela chega no topo (abas, menus), a ilha some. Desligado: fica sempre à vista
    public bool IslandTuck { get; set; } = true;
    /// <summary>Página "Tarefas" na ilha (lista em todo.json).</summary>
    public bool TodoEnabled { get; set; } = true;
    /// <summary>Bateria dos aparelhos sem fio (fone, mouse, teclado...) na ilha.</summary>
    public bool DevicesEnabled { get; set; } = true;
    /// <summary>Página "IA" na ilha: tempo de uso de cada IA (e tokens das ferramentas de programação). Desligada por padrão
    /// (olha qual janela está na frente; a pessoa liga se quiser).</summary>
    public bool AiEnabled { get; set; }
    /// <summary>O que fica fixado na ilha fechada: "none", "top" (a mais usada hoje), "all" (todas somadas) ou o id de uma IA.</summary>
    public string AiPin { get; set; } = "none";
    /// <summary>Ler os registros do Claude Code e do Codex neste PC para contar tokens.</summary>
    public bool AiTokens { get; set; } = true;
    public bool AiBubble { get; set; } = false;   // bolha com tempo e tokens ao lado da ilha fechada (na ilha fica só o ícone)
    /// <summary>Quais IAs contam (id → ligada). Sem a chave = ainda não achada: liga sozinha quando o Volum acha a IA
    /// instalada ou em uso (AiUsage.Found). Desligada pela pessoa = fica desligada. Mexer só pelo AiUsage (trava).</summary>
    public System.Collections.Generic.Dictionary<string, bool> AiApps { get; set; } = new();
    /// <summary>Página "Sistema" na ilha (CPU, GPU, RAM, disco, temperatura, rede). Desligada por padrão.</summary>
    public bool SysEnabled { get; set; }
    /// <summary>O que fica fixado na ilha fechada: "none", "cpu", "gpu", "ram" ou "net".</summary>
    public string SysPin { get; set; } = "none";
    /// <summary>Alarmes na ilha (a lista fica em alarms.json). Desligado por padrão.</summary>
    public bool AlarmsEnabled { get; set; }
    /// <summary>Som do alarme: "bell", "chime" ou "drops" (Alarms.Sounds).</summary>
    public string AlarmSound { get; set; } = "bell";
    /// <summary>Minutos da soneca.</summary>
    public int AlarmSnoozeMin { get; set; } = 10;
    /// <summary>Em cima das abas, deixar um tracinho no topo que abre a ilha com clique (em vez de sumir de vez).</summary>
    public bool IslandTuckLine { get; set; }

    // Esconder a ilha quando não estiver em uso (pedido para telas OLED). Desligado por padrão: o Volum é para a ilha ficar à vista.
    // Some depois de IslandAutoHideSec segundos parada e volta quando o mouse passa no lugar dela; avisos continuam aparecendo.
    public bool IslandAutoHide { get; set; }
    public int IslandAutoHideSec { get; set; } = 10;   // 1–300 s (antes 5–300)

    // ---- 0.11.0 (sugestões dos usuários) ----
    /// <summary>Quando mostrar a ilha: "always" (padrão), "idle" (esconde quando parada, o antigo IslandAutoHide) ou
    /// "events" (escondida; aparece só com avisos, música nova ou tecla de mídia e some logo depois).
    /// Nulo = ainda não migrado (vem do IslandAutoHide).</summary>
    public string? IslandShowMode { get; set; }
    /// <summary>Abrir a ilha: "hover" (passar o mouse, padrão) ou "click".</summary>
    public string IslandOpenMode { get; set; } = "hover";
    /// <summary>Tempo com o mouse parado em cima antes de abrir (0–1500 ms; quem espera é o JS).</summary>
    public int IslandHoverMs { get; set; }
    /// <summary>Atalho global para abrir/fechar a ilha (como o do mixer); Key 0 = desligado (padrão).</summary>
    public uint IslandHotkeyMods { get; set; }
    public uint IslandHotkeyKey { get; set; }
    /// <summary>Quais avisos rápidos aparecem (o IslandOsd continua sendo a chave geral).</summary>
    public OsdKindSet OsdKinds { get; set; } = new();
    /// <summary>Tique ao mexer no volume pela ilha (rodinha e seletor).</summary>
    public bool IslandScrollSound { get; set; } = true;
    /// <summary>Visual mais limpo da ilha fechada.</summary>
    public bool IslandHideWave { get; set; }
    public bool IslandHideBattery { get; set; }
    public bool IslandHideClockPlaying { get; set; }
    /// <summary>Ícones no lugar das bolinhas para trocar de página na ilha (0.11.0, ligado por padrão).</summary>
    public bool IslandNavIcons { get; set; } = true;
    /// <summary>Na troca de música, a capa nova "queima" a antiga na ilha aberta (0.12.0, ligado por padrão).</summary>
    public bool IslandCoverBurn { get; set; } = true;
    /// <summary>Na página Música da ilha aberta, a capa ocupa a ilha inteira como fundo (0.12.0, desligado por padrão).</summary>
    public bool IslandCoverArt { get; set; }
    /// <summary>Ordem das linhas do mixer (ids como no "state"); vazio = ordem de sempre.</summary>
    public System.Collections.Generic.List<string> MixerOrder { get; set; } = new();
    /// <summary>Linhas ocultas no mixer.</summary>
    public System.Collections.Generic.List<HiddenRow> MixerHidden { get; set; } = new();
    /// <summary>Ícone da bandeja: "default", "mascot" ou "speaker".</summary>
    public string TrayIcon { get; set; } = "default";

    /// <summary>O modo de mostrar a ilha, já migrado (quem tinha "esconder quando parada" ligado vira "idle").</summary>
    [JsonIgnore]
    public string ShowMode
    {
        get => IslandShowMode is "always" or "idle" or "events" ? IslandShowMode : (IslandShowMode = IslandAutoHide ? "idle" : "always");
        set { IslandShowMode = value is "idle" or "events" ? value : "always"; IslandAutoHide = IslandShowMode == "idle"; }
    }

    // Monitor da ilha: "primary" (principal, padrão) ou o nome do monitor no Windows (ex.: \\.\DISPLAY2); "other" = o primeiro que não é o principal
    public string IslandMonitor { get; set; } = "primary";

    // Posição da ilha: na horizontal "left" | "center" (padrão) | "right"; na vertical "top" (padrão) | "bottom" (acima da barra de tarefas, sempre flutuante)
    public string IslandPosH { get; set; } = "center";
    public string IslandPosV { get; set; } = "top";
    /// <summary>Formato da ilha: "notch" (grudada na borda de cima, com as orelhas) ou "float" (pílula solta, um pouco abaixo do topo).</summary>
    public string IslandStyle { get; set; } = "notch";
    /// <summary>Notificações dos outros apps na ilha (só na versão da Store; precisa da permissão do Windows).</summary>
    public bool IslandAppNotes { get; set; }
    /// <summary>Endereço iCal (.ics) da agenda (Google Agenda, Outlook). Vazio = sem agenda. É um endereço secreto:
    /// fica salvo protegido pelo Windows (CalendarUrlSafe), que só este usuário, neste PC, consegue abrir.</summary>
    [JsonIgnore]
    public string CalendarUrl { get => Secret.Unprotect(CalendarUrlSafe); set => CalendarUrlSafe = Secret.Protect(value); }
    public string CalendarUrlSafe { get; set; } = "";
    /// <summary>Página Agenda na ilha (0.13): o mês aparece mesmo sem agenda de fora; o endereço iCal só traz os compromissos dela.
    /// Desligada = sem página, sem baixar e sem avisos.</summary>
    public bool AgendaEnabled { get; set; } = true;
    /// <summary>Como era salvo antes (texto puro): lido uma vez, passa para o CalendarUrlSafe e não é mais gravado.</summary>
    [JsonPropertyName("CalendarUrl"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? CalendarUrlOld { get => null; set { if (!string.IsNullOrEmpty(value)) CalendarUrl = value; } }

    // Clima na ilha (Open-Meteo): cidade digitada pela pessoa (vazio = desligado), nome achado e coordenadas
    public string WeatherCity { get; set; } = "";
    public string WeatherPlace { get; set; } = "";
    public double WeatherLat { get; set; }
    public double WeatherLon { get; set; }
    // Na ilha fechada: "both" (ícone + temperatura, padrão), "icon" (só o ícone) ou "off"
    public string WeatherShow { get; set; } = "both";
    // Unidade: "auto" (pela região do Windows: °F nos EUA e em poucos outros países), "c" ou "f"
    public string WeatherUnit { get; set; } = "auto";

    // Pomodoro na ilha (só funciona com a ilha ligada): minutos de foco, pausa curta, pausa longa e
    // de quantos em quantos focos vem a pausa longa
    public bool PomodoroEnabled { get; set; } = true;
    public int FocusMin { get; set; } = 25;
    public int ShortBreakMin { get; set; } = 5;
    public int LongBreakMin { get; set; } = 15;
    public int LongBreakEvery { get; set; } = 4;
    // Som do fim do foco e da pausa: "chime" (sininho, padrão), "drops" (gotinhas), "bell" (campainha suave) ou "none"
    public string PomodoroSound { get; set; } = "chime";

    // Aviso para levantar e andar (pela ilha): depois de X minutos sentado
    public bool StandUpEnabled { get; set; } = true;
    public int StandUpMin { get; set; } = 60;

    static string Folder(string app) => System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), app);

    /// <summary>Pasta dos dados (configurações e água). A cópia de teste (pasta bin / --dev) usa outra,
    /// para os testes não mexerem na instalada (ex.: marcar as novidades como vistas).</summary>
    public static string DataFolder => Folder(Updater.IsRelease ? "Volum" : "VolumDev");

    static string FilePath => System.IO.Path.Combine(DataFolder, "settings.json");

    // Nome antigo do app: as configurações são trazidas na primeira vez que o Volum abre
    static string OldFilePath => System.IO.Path.Combine(Folder("LeveMixer"), "settings.json");

    /// <summary>As configurações do app, uma só para o mixer e a janela de configurações
    /// (se cada janela tivesse a sua cópia, uma apagaria o que a outra salvou).</summary>
    public static AppSettings Current => s_current ??= Load();
    static AppSettings? s_current;

    public static AppSettings Load()
    {
        try
        {
            var path = File.Exists(FilePath) ? FilePath : OldFilePath;
            if (File.Exists(path))
            {
                var s = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(path)) ?? new AppSettings();
                if (!s.LanguageAutoDone)
                {
                    s.LanguageAutoDone = true;
                    if (s.Language == OldWindowsLanguage()) s.Language = "auto";
                }
                return s;
            }
        }
        catch { }
        return new AppSettings { Language = "auto", LanguageAutoDone = true };   // primeira vez: o idioma do Windows
    }

    /// <summary>O idioma que o Volum escolhia sozinho antes dos 16 idiomas (português, espanhol ou inglês).</summary>
    static string OldWindowsLanguage() =>
        System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName switch { "pt" => "pt", "es" => "es", _ => "en" };

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath,
                JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch { }
    }
}
