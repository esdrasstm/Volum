using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using Timer = System.Windows.Forms.Timer;

namespace Volum;

/// <summary>
/// Página "Sistema" da ilha: CPU, GPU, RAM, disco do Windows, temperatura e rede.
/// Só mede quando alguém está olhando: a página aberta na ilha (1×/s) ou um número fixado na ilha fechada (1× a cada 2 s).
/// Fora disso o timer fica parado (nada roda em segundo plano).
/// <list type="bullet">
/// <item>CPU, GPU, temperatura e rede: contadores de desempenho do Windows (PDH, nomes em inglês, que valem em qualquer idioma).
/// CPU = "% Processor Utility" (o mesmo número do Gerenciador de Tarefas). GPU = o motor mais ocupado da placa
/// (soma dos programas por motor, como o Gerenciador de Tarefas). Temperatura = zona térmica do ACPI; em muitos PCs não
/// existe ou não muda: aí não aparece.</item>
/// <item>RAM: GlobalMemoryStatusEx. Disco: espaço usado do disco do Windows (a cada 30 s, quase não muda).</item>
/// </list>
/// </summary>
static class SystemStats
{
    public sealed record Sample(int Cpu, int Gpu, int Ram, double RamUsedGb, double RamTotalGb, int Disk, double DiskUsedGb, double DiskTotalGb,
        string Drive, int Temp, long Down, long Up);

    /// <summary>Medida nova (na thread da interface).</summary>
    public static event Action<Sample>? Updated;

    static Timer? s_timer;
    static bool s_page;
    static string s_pin = "none";
    // Uma consulta por grupo: só lê o que está à vista. A da GPU tem uma entrada por programa e motor (centenas) e a da
    // temperatura vem do WMI: as duas só com a página aberta (ou a GPU fixada). Com só a RAM fixada, nada de PDH.
    static IntPtr s_qCpu, s_qNet, s_qGpu, s_qTemp, s_cpu, s_gpu, s_temp, s_down, s_up;
    static bool s_pdhTried;
    static DateTime s_diskAt;
    static (int pct, double used, double total, string drive) s_disk;

    /// <summary>A página Sistema está à vista (ilha aberta nela)?</summary>
    public static void SetPageVisible(bool on) { s_page = on; Update(); }
    /// <summary>O que está fixado na ilha fechada (none/cpu/gpu/ram/net).</summary>
    public static void SetPinned(string pin) { s_pin = pin; Update(); }

    static void Update()
    {
        bool run = s_page || s_pin != "none";
        if (!run) { s_timer?.Stop(); return; }
        if (s_timer == null) { s_timer = new Timer(); s_timer.Tick += (_, _) => Tick(); }
        int ms = s_page ? 1000 : 2000;
        if (s_timer.Interval != ms) s_timer.Interval = ms;
        if (!s_timer.Enabled) { Open(); Tick(); s_timer.Start(); }
    }

    static void Open()
    {
        if (s_pdhTried) return;
        s_pdhTried = true;
        try
        {
            if (PdhOpenQuery(null, IntPtr.Zero, out s_qCpu) == 0
                && PdhAddEnglishCounter(s_qCpu, @"\Processor Information(_Total)\% Processor Utility", IntPtr.Zero, out s_cpu) != 0
                && PdhAddEnglishCounter(s_qCpu, @"\Processor(_Total)\% Processor Time", IntPtr.Zero, out s_cpu) != 0) s_qCpu = Close(s_qCpu);
            if (PdhOpenQuery(null, IntPtr.Zero, out s_qNet) == 0
                && (PdhAddEnglishCounter(s_qNet, @"\Network Interface(*)\Bytes Received/sec", IntPtr.Zero, out s_down) != 0
                    | PdhAddEnglishCounter(s_qNet, @"\Network Interface(*)\Bytes Sent/sec", IntPtr.Zero, out s_up) != 0)) s_qNet = Close(s_qNet);
            if (PdhOpenQuery(null, IntPtr.Zero, out s_qGpu) == 0
                && PdhAddEnglishCounter(s_qGpu, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out s_gpu) != 0) s_qGpu = Close(s_qGpu);
            if (PdhOpenQuery(null, IntPtr.Zero, out s_qTemp) == 0
                && PdhAddEnglishCounter(s_qTemp, @"\Thermal Zone Information(*)\Temperature", IntPtr.Zero, out s_temp) != 0) s_qTemp = Close(s_qTemp);
        }
        catch { }
    }

    static IntPtr Close(IntPtr q) { try { PdhCloseQuery(q); } catch { } return IntPtr.Zero; }

    // Lê uma consulta; as taxas (CPU, rede) precisam de duas leituras: a 1ª depois de um tempo parada só serve de base
    static readonly Dictionary<IntPtr, DateTime> s_lastRead = new();
    static bool Collect(IntPtr q)
    {
        if (q == IntPtr.Zero) return false;
        bool fresh = s_lastRead.TryGetValue(q, out var at) && (DateTime.UtcNow - at).TotalSeconds < 10;
        s_lastRead[q] = DateTime.UtcNow;
        return PdhCollectQueryData(q) == 0 && fresh;   // parada há tempo: esta leitura vira a base, o número vem na próxima
    }

    static void Tick()
    {
        int cpu = -1, gpu = -1, temp = -1;
        long down = -1, up = -1;
        if ((s_page || s_pin == "cpu") && Collect(s_qCpu)) cpu = (int)Math.Round(Math.Clamp(Single(s_cpu), 0, 100));
        if ((s_page || s_pin == "gpu") && s_qGpu != IntPtr.Zero && PdhCollectQueryData(s_qGpu) == 0) gpu = GpuBusiest();
        if (s_page && s_qTemp != IntPtr.Zero && PdhCollectQueryData(s_qTemp) == 0)
        {
            double max = 0;
            foreach (var (_, v) in Array(s_temp)) max = Math.Max(max, v);
            temp = max > 250 ? (int)Math.Round(max - 273.15) : -1;   // vem em Kelvin; zero/ausente = sem sensor
            if (temp is < 1 or > 125) temp = -1;
        }
        if ((s_page || s_pin == "net") && Collect(s_qNet))
        {
            down = 0; up = 0;
            foreach (var (n, v) in Array(s_down)) if (!Virtual(n)) down += (long)v;
            foreach (var (n, v) in Array(s_up)) if (!Virtual(n)) up += (long)v;
        }
        var mem = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        int ram = 0; double ramUsed = 0, ramTotal = 0;
        if (GlobalMemoryStatusEx(ref mem))
        {
            ramTotal = mem.ullTotalPhys / 1073741824.0;
            ramUsed = (mem.ullTotalPhys - mem.ullAvailPhys) / 1073741824.0;
            ram = (int)mem.dwMemoryLoad;
        }
        if ((DateTime.UtcNow - s_diskAt).TotalSeconds > 30)
        {
            s_diskAt = DateTime.UtcNow;
            try
            {
                var root = Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\";
                var d = new DriveInfo(root);
                double total = d.TotalSize / 1073741824.0, used = (d.TotalSize - d.TotalFreeSpace) / 1073741824.0;
                s_disk = ((int)Math.Round(used / total * 100), used, total, root.TrimEnd('\\'));
            }
            catch { }
        }
        Updated?.Invoke(new Sample(cpu, gpu, ram, ramUsed, ramTotal, s_disk.pct, s_disk.used, s_disk.total, s_disk.drive, temp, down, up));
    }

    // Placas de rede de mentira (loopback, filtros do Windows, VPN de máquina virtual): não somam
    static bool Virtual(string n) =>
        n.Contains("Loopback", StringComparison.OrdinalIgnoreCase) || n.Contains("isatap", StringComparison.OrdinalIgnoreCase)
        || n.Contains("Teredo", StringComparison.OrdinalIgnoreCase) || n.Contains("Hyper-V", StringComparison.OrdinalIgnoreCase)
        || n.Contains("VirtualBox", StringComparison.OrdinalIgnoreCase) || n.Contains("VMware", StringComparison.OrdinalIgnoreCase);

    // GPU: instâncias "pid_123_luid_0x..._phys_0_eng_3_engtype_3D". Soma os programas de cada motor; vale o motor mais ocupado.
    static int GpuBusiest()
    {
        var sum = new Dictionary<string, double>();
        foreach (var (n, v) in Array(s_gpu))
        {
            int i = n.IndexOf("luid_", StringComparison.Ordinal);
            var key = i >= 0 ? n[i..] : n;
            sum[key] = sum.TryGetValue(key, out var s) ? s + v : v;
        }
        double max = 0;
        foreach (var v in sum.Values) max = Math.Max(max, v);
        return (int)Math.Round(Math.Clamp(max, 0, 100));
    }

    static double Single(IntPtr counter)
    {
        if (counter == IntPtr.Zero) return 0;
        return PdhGetFormattedCounterValue(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, out _, out var v) == 0 && v.CStatus == 0 ? v.doubleValue : 0;
    }

    static List<(string, double)> Array(IntPtr counter)
    {
        var list = new List<(string, double)>();
        if (counter == IntPtr.Zero) return list;
        uint size = 0, count = 0;
        int r = PdhGetFormattedCounterArray(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, ref size, out count, IntPtr.Zero);
        if (r != unchecked((int)0x800007D2) || size == 0) return list;   // PDH_MORE_DATA
        var buf = Marshal.AllocHGlobal((int)size);
        try
        {
            if (PdhGetFormattedCounterArray(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, ref size, out count, buf) != 0) return list;
            int item = Marshal.SizeOf<PDH_FMT_COUNTERVALUE_ITEM>();
            for (int i = 0; i < count; i++)
            {
                var it = Marshal.PtrToStructure<PDH_FMT_COUNTERVALUE_ITEM>(buf + i * item);
                if (it.FmtValue.CStatus != 0) continue;
                list.Add((Marshal.PtrToStringUni(it.szName) ?? "", it.FmtValue.doubleValue));
            }
        }
        finally { Marshal.FreeHGlobal(buf); }
        return list;
    }

    // ---------- Windows ----------

    const uint PDH_FMT_DOUBLE = 0x00000200, PDH_FMT_NOCAP100 = 0x00008000;

    [StructLayout(LayoutKind.Sequential)]
    struct PDH_FMT_COUNTERVALUE { public uint CStatus; public double doubleValue; }
    [StructLayout(LayoutKind.Sequential)]
    struct PDH_FMT_COUNTERVALUE_ITEM { public IntPtr szName; public PDH_FMT_COUNTERVALUE FmtValue; }
    [StructLayout(LayoutKind.Sequential)]
    struct MEMORYSTATUSEX { public uint dwLength, dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual; }

    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQuery(string? source, IntPtr user, out IntPtr query);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
    [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll")] static extern int PdhCloseQuery(IntPtr query);
    [DllImport("pdh.dll")] static extern int PdhGetFormattedCounterValue(IntPtr counter, uint format, out uint type, out PDH_FMT_COUNTERVALUE value);
    [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint size, out uint count, IntPtr items);
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);
}
