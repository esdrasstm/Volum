using System;
using System.Linq;
using System.Threading;
using System.Windows.Forms;
using Velopack;

namespace Volum;

static class Program
{
    /// <summary>Volum.exe --dev : habilita F12 (DevTools), abre o mixer ao iniciar e não fecha ao perder o foco.</summary>
    internal static bool DevMode { get; private set; }

    /// <summary>Volum.exe --test-update-notice : mostra o aviso "Volum atualizado" ao iniciar (para testar o visual).</summary>
    internal static bool TestUpdateNotice { get; private set; }

    /// <summary>Volum.exe --test-store-update : mostra o aviso de versão nova da Store em 3 s (o botão abre a página na Store).</summary>
    internal static bool TestStoreUpdate { get; private set; }
    internal static bool TestRatePrompt { get; private set; }      // --test-rate-prompt: pop-up de avaliação já na 1ª abertura
    internal static bool TestSupportNotice { get; private set; }   // --test-support-notice: aviso de apoio 4 s depois de abrir

    /// <summary>Volum.exe --test-greet : o mascote da ilha dá oi ao iniciar, como se o PC tivesse acabado de ligar.</summary>
    internal static bool TestGreeting { get; private set; }
    internal static bool TestTour { get; private set; }   // --test-tour: mostra o tour das novidades (ilha e configurações) de novo
    internal static bool PerfMode { get; private set; }   // --perf: grava os tempos (DevLog) sem o modo dev, e abre/fecha as configurações para medir
    internal static bool TestWaterGoal { get; private set; }   // --test-water-goal: comemoração da meta de água 5 s depois de abrir

    /// <summary>Sinal que uma segunda cópia do Volum manda para a que já está aberta: "abra o mixer".</summary>
    internal const string OpenSignalName = "Volum_OpenMixer";

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int processId);

    [STAThread]
    static void Main(string[] args)
    {
        // Velopack (instalador/atualizador): precisa ser a primeira coisa do app. Durante a
        // instalação, atualização e desinstalação ele roda o Volum rapidinho e sai daqui mesmo.
        VelopackApp.Build()
            .OnBeforeUninstallFastCallback(_ => AutoStart.Set(false))   // desinstalou: tira do "iniciar com o Windows"
            .Run();

        DevMode = args.Contains("--dev", StringComparer.OrdinalIgnoreCase);
        PerfMode = args.Contains("--perf", StringComparer.OrdinalIgnoreCase);
        TestUpdateNotice = args.Contains("--test-update-notice", StringComparer.OrdinalIgnoreCase);
        TestStoreUpdate = args.Contains("--test-store-update", StringComparer.OrdinalIgnoreCase);
        TestRatePrompt = args.Contains("--test-rate-prompt", StringComparer.OrdinalIgnoreCase);
        TestSupportNotice = args.Contains("--test-support-notice", StringComparer.OrdinalIgnoreCase);
        TestGreeting = args.Contains("--test-greet", StringComparer.OrdinalIgnoreCase);
        TestTour = args.Contains("--test-tour", StringComparer.OrdinalIgnoreCase);
        if (TestTour) { AppSettings.Current.TourIslandSeen = null; AppSettings.Current.TourSettingsSeen = null; AppSettings.Current.Save(); }
        TestWaterGoal = args.Contains("--test-water-goal", StringComparer.OrdinalIgnoreCase);

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // Uma única instância por vez. Abrir o Volum de novo (ícone fixado num dock, atalho da área de
        // trabalho, menu Iniciar) avisa o que já está rodando, que abre ou fecha o mixer.
        using var mutex = new Mutex(true, "Volum_SingleInstance", out bool created);
        if (!created)
        {
            AllowSetForegroundWindow(-1);   // quem foi clicado pode passar a vez: o mixer vem para a frente
            try
            {
                using var signal = EventWaitHandle.OpenExisting(OpenSignalName);
                signal.Set();
            }
            catch { /* versão antiga aberta, sem o sinal: não faz nada, como antes */ }
            return;
        }

        // Só a versão instalada mexe sozinha no "iniciar com o Windows": a cópia de desenvolvimento
        // (pasta bin) não pode trocar o caminho para ela mesma.
        if (Updater.IsRelease)
        {
            // Primeira execução: já deixa para abrir com o Windows (dá para desligar nas configurações)
            var settings = AppSettings.Current;
            if (!settings.FirstRunDone)
            {
                AutoStart.Set(true);
                settings.FirstRunDone = true;
                settings.LastSeenVersion = Updater.Version;   // instalou agora: tudo é novo, sem popup de novidades
                settings.TourIslandSeen = settings.TourSettingsSeen = Updater.Version;   // nem tour das novidades
                settings.Save();
            }
            AutoStart.RefreshPath();
        }

        using var tray = new TrayController();
        if (PerfMode)   // --perf: abre e fecha as configurações 3 vezes, para medir (tempos no %TEMP%\Volum-dev.log)
        {
            int step = 0;
            var perf = new System.Windows.Forms.Timer { Interval = 4000 };
            perf.Tick += (_, _) =>
            {
                step++;
                if (step % 2 == 1) SettingsForm.ShowWindow();
                else foreach (Form f in Application.OpenForms.Cast<Form>().ToArray()) if (f is SettingsForm) f.Close();
                if (step >= 6) perf.Dispose();
            };
            perf.Start();
        }
        MemoryTrim.Run();
        Application.Run();
    }
}
