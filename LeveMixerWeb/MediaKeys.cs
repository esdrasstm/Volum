using System;
using System.Runtime.InteropServices;
using System.Threading;

namespace Volum;

/// <summary>
/// Teclas de volume e de mídia (aumentar, abaixar, mudo, tocar/pausar, próxima, anterior, parar) passam
/// pelo Volum antes do Windows: o Volum faz a ação e mostra na ilha, e o Windows não mostra o aviso dele.
/// Gancho de teclado (WH_KEYBOARD_LL) numa thread só dele, que só olha essas 7 teclas e devolve todas as
/// outras na hora, sem guardar nada. Só existe com a ilha e os indicadores ligados. Se o Volum fechar,
/// o Windows tira o gancho e as teclas voltam ao normal.
/// </summary>
static class MediaKeys
{
    public const int VolMute = 0xAD, VolDown = 0xAE, VolUp = 0xAF, Next = 0xB0, Prev = 0xB1, StopKey = 0xB2, PlayPause = 0xB3;

    static Thread? _thread;
    static uint _threadId;
    static IntPtr _hook;
    static HookProc? _proc;   // guardado: o Windows chama este delegate enquanto o gancho existir
    static Action<int>? _onKey;

    public static bool Running => _thread != null;

    /// <summary>Sem nada tocando: as teclas de mídia seguem para o Windows (ele abre/retoma o último player).</summary>
    public static volatile bool PassMedia;

    /// <summary>Aviso de volume / de mídia desligado em Configurações (0.11.0): essas teclas seguem para o Windows,
    /// que mostra o aviso dele.</summary>
    public static volatile bool PassVolume, PassMediaAlways;

    /// <summary>Liga o gancho. onKey é chamado (na thread do gancho) a cada tecla apertada; repetir segurando também conta.</summary>
    public static void Start(Action<int> onKey)
    {
        if (_thread != null) return;
        _onKey = onKey;
        var ready = new ManualResetEventSlim();
        _thread = new Thread(() =>
        {
            _threadId = GetCurrentThreadId();
            _proc = Hook;
            _hook = SetWindowsHookEx(13 /* WH_KEYBOARD_LL */, _proc, GetModuleHandle(null), 0);
            ready.Set();
            while (GetMessage(out _, IntPtr.Zero, 0, 0) > 0) { }   // o gancho precisa de uma fila de mensagens viva
            if (_hook != IntPtr.Zero) UnhookWindowsHookEx(_hook);
            _hook = IntPtr.Zero;
        }) { IsBackground = true, Name = "Volum: teclas de mídia" };
        _thread.Start();
        ready.Wait(2000);
    }

    public static void Stop()
    {
        if (_thread == null) return;
        PostThreadMessage(_threadId, 0x0012 /* WM_QUIT */, IntPtr.Zero, IntPtr.Zero);
        _thread.Join(1000);
        _thread = null;
        _onKey = null;
    }

    /// <summary>Tira e põe o gancho de novo. O Windows remove em silêncio um gancho que demorou a responder
    /// (LowLevelHooksTimeout, ex.: PC travado ao acordar do sono), e não avisa; a ilha chama isto ao voltar do sono
    /// e ao desbloquear a sessão, que é quando isso costuma acontecer.</summary>
    public static void Restart()
    {
        var onKey = _onKey;
        if (_thread == null || onKey == null) return;
        Stop();
        Start(onKey);
        DevLog.Write("MediaKeys: gancho reinstalado");
    }

    const int LLKHF_LOWER_IL_INJECTED = 0x02, LLKHF_INJECTED = 0x10;

    /// <summary>Somado ao código da tecla no onKey: a tecla veio SIMULADA por outro programa (já seguiu para o Windows,
    /// que faz a ação); a ilha só mostra o indicador.</summary>
    public const int Injected = 0x1000;

    // Precisa ser rápido (o Windows desiste do gancho se demorar): só confere a tecla e avisa a ilha (BeginInvoke,
    // nunca espera a ilha). Teclas simuladas por outro programa (PowerToys Keyboard Manager, AutoHotkey, macros, e os
    // programas de teclados gamer como G HUB/Synapse, que mandam as teclas de mídia assim) seguem para o Windows sem o
    // Volum engolir nem agir; nas de mídia a ilha ainda mostra o indicador (as de volume ela já vê pelo aviso de volume).
    static IntPtr Hook(int code, IntPtr wParam, IntPtr lParam)
    {
        if (code >= 0)
        {
            int vk = Marshal.ReadInt32(lParam);
            int flags = Marshal.ReadInt32(lParam, 8);   // KBDLLHOOKSTRUCT: vkCode, scanCode, flags
            bool media = vk is >= Next and <= PlayPause;
            if ((flags & (LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED)) != 0)
            {
                if (media && !PassMediaAlways && !PassMedia && ((int)wParam is 0x0100 or 0x0104))
                    try { _onKey?.Invoke(vk | Injected); } catch { }
                return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
            }
            if (media ? PassMediaAlways : (PassVolume && vk is >= VolMute and <= VolUp)) return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
            if (vk is >= VolMute and <= PlayPause && !(media && PassMedia))
            {
                int msg = (int)wParam;
                if (msg is 0x0100 /* WM_KEYDOWN */ or 0x0104 /* WM_SYSKEYDOWN */)
                {
                    try { _onKey?.Invoke(vk); } catch { }
                }
                return (IntPtr)1;   // engole a tecla (apertar e soltar): o Windows não faz nada nem mostra o aviso dele
            }
        }
        return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
    }

    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; }

    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int idHook, HookProc fn, IntPtr hMod, uint threadId);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint threadId, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string? name);
}
