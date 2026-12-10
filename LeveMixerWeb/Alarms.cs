using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>Um alarme: hora "HH:mm", nome (opcional), dias da semana (bit 0 = domingo ... bit 6 = sábado; 0 = uma vez só).</summary>
sealed class Alarm
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Time { get; set; } = "07:00";
    public string Name { get; set; } = "";
    public int Days { get; set; }
    public bool On { get; set; } = true;

    public bool TryTime(out int h, out int m)
    {
        h = m = 0;
        var p = Time.Split(':');
        return p.Length == 2 && int.TryParse(p[0], out h) && int.TryParse(p[1], out m) && h is >= 0 and < 24 && m is >= 0 and < 60;
    }

    /// <summary>Próxima vez que toca, a partir de "after" (null = desligado ou hora inválida).</summary>
    public DateTime? Next(DateTime after)
    {
        if (!On || !TryTime(out int h, out int m)) return null;
        for (int i = 0; i < 8; i++)
        {
            var d = after.Date.AddDays(i).AddHours(h).AddMinutes(m);
            if (d <= after) continue;
            if (Days == 0 || (Days & (1 << (int)d.DayOfWeek)) != 0) return d;
        }
        return null;
    }
}

/// <summary>
/// Alarmes na ilha (Bem-estar → Alarmes; página "Alarmes" na ilha). Ficam em alarms.json (arquivo próprio, como as tarefas).
/// Um timer só, marcado para o próximo alarme (no máximo 1 min de cada vez, para acertar se o relógio do Windows mudar).
/// Na hora: aviso alto na ilha ("Parar" / "Soneca") e o som repete a cada 4 s por até 5 min. PC desligado ou dormindo
/// não toca (se acordar até 2 min depois, ainda toca). Só com a ilha ligada.
/// </summary>
static class Alarms
{
    public static readonly string[] Sounds = { "bell", "chime", "drops" };
    const int RingMaxMin = 5;

    /// <summary>A lista ou o próximo mudou (ilha e configurações atualizam).</summary>
    public static event Action? Changed;
    /// <summary>Hora de tocar: (alarme, é soneca?).</summary>
    public static event Action<Alarm>? Ring;

    static List<Alarm> s_list = new();
    static bool s_loaded, s_on;
    static readonly Timer s_timer = new();
    static readonly Timer s_repeat = new() { Interval = 4000 };
    static DateTime? s_snoozeAt;
    static Alarm? s_snoozed, s_ringing;
    static DateTime s_ringSince, s_lastFire;

    static Alarms()
    {
        s_timer.Tick += (_, _) => { s_timer.Stop(); Check(); };
        s_repeat.Tick += (_, _) => RepeatSound();
        Microsoft.Win32.SystemEvents.TimeChanged += (_, _) => { if (s_on) Schedule(); };
        Microsoft.Win32.SystemEvents.PowerModeChanged += (_, e) => { if (s_on && e.Mode == Microsoft.Win32.PowerModes.Resume) Check(); };
    }

    public static IReadOnlyList<Alarm> List { get { Load(); return s_list; } }
    public static DateTime? SnoozeUntil => s_snoozeAt;
    public static bool IsRinging => s_ringing != null;

    /// <summary>Liga/desliga conforme a ilha e a opção.</summary>
    public static void Apply(bool on)
    {
        Load();
        s_on = on;
        if (!on) { s_timer.Stop(); StopRing(); s_snoozeAt = null; s_snoozed = null; }
        else Schedule();
        Changed?.Invoke();
    }

    /// <summary>Próximo toque (alarme ligado ou soneca).</summary>
    public static (Alarm? Alarm, DateTime? At) NextRing()
    {
        Load();
        var now = DateTime.Now;
        Alarm? best = null; DateTime? at = null;
        foreach (var a in s_list)
            if (a.Next(now) is DateTime d && (at == null || d < at)) { at = d; best = a; }
        if (s_snoozeAt is DateTime sz && s_snoozed != null && (at == null || sz < at)) { at = sz; best = s_snoozed; }
        return (best, at);
    }

    // ---------- editar (configurações e ilha) ----------

    public static void Save(Alarm a)
    {
        Load();
        if (!a.TryTime(out _, out _)) return;
        a.Name = (a.Name ?? "").Trim();
        if (a.Name.Length > 40) a.Name = a.Name[..40];
        a.Days &= 0x7F;
        int i = s_list.FindIndex(x => x.Id == a.Id);
        if (i >= 0) s_list[i] = a;
        else if (s_list.Count < 20) s_list.Add(a);
        s_list = s_list.OrderBy(x => x.Time, StringComparer.Ordinal).ToList();
        Persist();
    }

    public static void SetOn(string id, bool on)
    {
        Load();
        var a = s_list.Find(x => x.Id == id);
        if (a == null) return;
        a.On = on;
        if (!on && s_snoozed?.Id == id) { s_snoozeAt = null; s_snoozed = null; }
        Persist();
    }

    public static void Delete(string id)
    {
        Load();
        s_list.RemoveAll(x => x.Id == id);
        if (s_snoozed?.Id == id) { s_snoozeAt = null; s_snoozed = null; }
        Persist();
    }

    static void Persist()
    {
        try { Directory.CreateDirectory(AppSettings.DataFolder); File.WriteAllText(FilePath, JsonSerializer.Serialize(s_list)); } catch { }
        if (s_on) Schedule();
        Changed?.Invoke();
    }

    // ---------- tocar ----------

    static void Schedule()
    {
        s_timer.Stop();
        if (!s_on) return;
        var (_, at) = NextRing();
        if (at == null) return;
        var ms = (at.Value - DateTime.Now).TotalMilliseconds + 200;
        s_timer.Interval = (int)Math.Clamp(ms, 500, 60_000);   // no máximo 1 min: confere de novo (relógio mudou, PC dormiu)
        s_timer.Start();
    }

    static void Check()
    {
        if (!s_on) return;
        var now = DateTime.Now;
        // O que devia ter tocado entre o último toque e agora (até 2 min de atraso: PC acordando)
        var from = now.AddMinutes(-2);
        if (s_lastFire > from) from = s_lastFire;
        Alarm? due = null;
        if (s_snoozeAt is DateTime sz && sz <= now && sz > from) { due = s_snoozed; s_snoozeAt = null; s_snoozed = null; }
        if (due == null)
            foreach (var a in s_list)
                if (a.Next(from) is DateTime d && d <= now) { due = a; break; }
        if (due != null)
        {
            s_lastFire = now;
            if (due.Days == 0 && due.On) { due.On = false; Persist(); SettingsForm.RefreshIfOpen(); }   // uma vez só: desliga depois de tocar
            StartRing(due);
        }
        Schedule();
        Changed?.Invoke();
    }

    static void StartRing(Alarm a)
    {
        s_ringing = a;
        s_ringSince = DateTime.Now;
        PlaySound();
        s_repeat.Stop(); s_repeat.Start();
        Ring?.Invoke(a);
    }

    static void RepeatSound()
    {
        if (s_ringing == null) { s_repeat.Stop(); return; }
        // Fechou o aviso (X) ou passou o tempo: para de tocar
        if (!IslandForm.Showing("alarm") || (DateTime.Now - s_ringSince).TotalMinutes >= RingMaxMin) { StopRing(); return; }
        PlaySound();
    }

    static void PlaySound()
    {
        switch (AppSettings.Current.AlarmSound)
        {
            case "chime": ChimeSound.Play(); break;
            case "drops": DropSound.Play(); break;
            default: BellSound.Play(); break;
        }
    }

    /// <summary>"Parar" (ou fechou o aviso).</summary>
    public static void StopRing()
    {
        s_repeat.Stop();
        if (s_ringing == null) return;
        s_ringing = null;
        IslandForm.Dismiss("alarm");
        Changed?.Invoke();
    }

    /// <summary>"Soneca": para agora e toca de novo daqui a N minutos.</summary>
    public static void Snooze()
    {
        var a = s_ringing;
        StopRing();
        if (a == null) return;
        s_snoozed = a;
        s_snoozeAt = DateTime.Now.AddMinutes(Math.Clamp(AppSettings.Current.AlarmSnoozeMin, 1, 30));
        Schedule();
        Changed?.Invoke();
    }

    /// <summary>Botão "Testar" das configurações: toca agora com um alarme de mentira.</summary>
    public static void Test()
    {
        var now = DateTime.Now;
        StartRing(new Alarm { Id = "test", Time = now.ToString("HH:mm"), Name = "", Days = 0 });
    }

    // ---------- arquivo ----------

    static string FilePath => Path.Combine(AppSettings.DataFolder, "alarms.json");

    static void Load()
    {
        if (s_loaded) return;
        s_loaded = true;
        try { if (File.Exists(FilePath)) s_list = JsonSerializer.Deserialize<List<Alarm>>(File.ReadAllText(FilePath)) ?? new(); } catch { }
        s_list.RemoveAll(a => !a.TryTime(out _, out _));
    }
}
