using System;
using System.Windows.Forms;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>
/// Pop-up "Curtindo o Volum?" (0.12.0): pede uma avaliação na Microsoft Store e a opinião sobre a interface nova e o Volum.
/// Aparece no mixer ou nas configurações (o que abrir primeiro), a partir da 3ª abertura do mixer, nunca junto com as
/// novidades. "Avaliar" ou "Dar opinião" encerram; "Agora não" (ou ✕) adia 7 dias e, na 2ª vez, encerra. No dia em que
/// aparece, o aviso de apoio da ilha não sai (os dois nunca no mesmo dia). Nada roda em segundo plano.
/// </summary>
static class RatePrompt
{
    const int MinOpens = 3, SnoozeDays = 7, MaxLater = 2;

    public static bool ShouldShow
    {
        get
        {
            var s = AppSettings.Current;
            if (s.RatePromptDone) return false;
            if (Program.TestRatePrompt) return true;
            return s.RateOpens >= MinOpens && (s.RateSnoozeUntil == null || DateTime.Now >= s.RateSnoozeUntil);
        }
    }

    /// <summary>O mixer abriu: conta até chegar na vez do pop-up (depois disso não grava mais nada).</summary>
    public static void CountOpen()
    {
        var s = AppSettings.Current;
        if (s.RatePromptDone || s.RateOpens >= MinOpens) return;
        s.RateOpens++;
        s.Save();
    }

    /// <summary>"shown" (apareceu: só segura o aviso de apoio hoje), "store", "feedback", "later" ou "close".</summary>
    public static void Act(string? act)
    {
        var s = AppSettings.Current;
        if (act == "shown") { Nag.Mark(); return; }
        if (act == "store") { s.RatePromptDone = true; OpenReview(); }
        else if (act == "feedback") { s.RatePromptDone = true; MixerForm.OpenSite("feedback"); }
        else if (++s.RateLaterCount >= MaxLater) s.RatePromptDone = true;
        else s.RateSnoozeUntil = DateTime.Now.AddDays(SnoozeDays);
        s.Save();
        DevLog.Write("pop-up de avaliação: " + act);
    }

    // Pela Store: a janelinha de avaliação da própria Store, sem sair do Volum. Pelo GitHub (ou se falhar): abre a Store
    // direto na parte de avaliações do Volum.
    static async void OpenReview()
    {
        if (Updater.IsStore)
        {
            try
            {
                var r = await StoreUpdate.Ctx().RequestRateAndReviewAppAsync();
                if (r.Status != Windows.Services.Store.StoreRateAndReviewStatus.Error) return;
            }
            catch (Exception ex) { DevLog.Write("avaliação: " + ex.Message); }
        }
        MixerForm.OpenSite("review");
    }
}

/// <summary>Os dois pedidos (avaliação e apoio) nunca no mesmo dia: guarda o dia em que um deles apareceu.</summary>
static class Nag
{
    public static bool Today => AppSettings.Current.NagDay == DateTime.Now.ToString("yyyy-MM-dd");
    public static void Mark() { AppSettings.Current.NagDay = DateTime.Now.ToString("yyyy-MM-dd"); AppSettings.Current.Save(); }
}

/// <summary>
/// Aviso na ilha, UMA VEZ NA VIDA (0.12.0): lembra que o Volum é feito por uma pessoa e que o apoio mantém ele sempre
/// atualizado, com o botão "Apoiar" (abre Configurações → Apoiar o Volum: Pix no Brasil, Ko-fi fora).
/// Sai 10 min depois de o Volum abrir, com a ilha ligada; com jogo/vídeo em tela cheia espera a tela cheia acabar.
/// Se a ilha estiver desligada, tenta de novo na próxima vez que o Volum abrir. Testar: Volum.exe --test-support-notice
/// </summary>
static class SupportNotice
{
    const int DelayMs = 10 * 60 * 1000, ShowMs = 20_000;
    static Timer? s_timer;

    public static void Start()
    {
        if (AppSettings.Current.SupportNoticeDone && !Program.TestSupportNotice) return;
        s_timer = new Timer { Interval = Program.TestSupportNotice ? 4000 : DelayMs };
        s_timer.Tick += (_, _) =>
        {
            s_timer!.Stop();
            s_timer.Dispose();
            s_timer = null;
            Show();
        };
        s_timer.Start();
    }

    static void Show()
    {
        var s = AppSettings.Current;
        if (s.SupportNoticeDone && !Program.TestSupportNotice) return;
        if (Nag.Today && !Program.TestSupportNotice) return;   // o pop-up de avaliação já saiu hoje: fica para a próxima vez que o Volum abrir
        var lang = s.Language;
        bool shown = IslandForm.Notify("heart", Strings.Get(lang, "supTitle"), Strings.Get(lang, "supText"), Strings.Get(lang, "supAction"),
            () => SettingsForm.ShowWindow("support"), ShowMs, kind: "support", queue: true);
        // Mostrou (ou ficou na fila da tela cheia): não repete. Ilha desligada: fica para a próxima vez que o Volum abrir.
        if (shown || IslandForm.Showing("support"))
        {
            s.SupportNoticeDone = true;
            Nag.Mark();   // salva junto
            DevLog.Write("aviso de apoio na ilha");
        }
    }
}
