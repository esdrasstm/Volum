using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace Volum;

/// <summary>
/// Atalhos globais: um para abrir o mixer e outro (0.11.0) para abrir/fechar a ilha, de qualquer lugar,
/// inclusive no meio de um jogo. Leve: nada fica checando o teclado; o Windows avisa (WM_HOTKEY) só quando
/// as teclas são apertadas. As mensagens chegam numa janela invisível só de mensagens, que vive enquanto o
/// app roda (o MixerForm pode ser descartado no modo leve).
/// </summary>
static class GlobalHotkey
{
    // Modificadores do Windows (os mesmos números ficam salvos em AppSettings.HotkeyMods)
    public const uint Alt = 0x1, Ctrl = 0x2, Shift = 0x4;
    const uint NoRepeat = 0x4000;   // segurar as teclas não dispara de novo

    /// <summary>Um atalho registrado no Windows (número próprio na janela de mensagens).</summary>
    public sealed class Slot
    {
        readonly int _id;
        uint _mods, _key;
        bool _paused;
        public event Action? Pressed;
        internal Slot(int id) => _id = id;
        internal void Fire() => Pressed?.Invoke();

        /// <summary>Registra o atalho (key 0 = desligado). Falso se outro app já usa essas teclas.</summary>
        public bool Set(uint mods, uint key)
        {
            var w = Window;
            UnregisterHotKey(w.Handle, _id);
            _mods = mods; _key = key; _paused = false;
            return key == 0 || RegisterHotKey(w.Handle, _id, mods | NoRepeat, key);
        }

        /// <summary>Solta o atalho enquanto a pessoa grava um novo nas configurações.</summary>
        public void Pause()
        {
            if (s_window == null || _paused) return;
            UnregisterHotKey(s_window.Handle, _id);
            _paused = true;
        }

        /// <summary>Volta o atalho que estava antes da pausa (gravação cancelada ou janela fechada no meio).</summary>
        public void Resume() { if (_paused) Set(_mods, _key); }
    }

    /// <summary>Atalho da ilha (abre/fecha a ilha aberta, mesmo escondida).</summary>
    public static readonly Slot Island = new(2);
    static readonly Slot s_mixer = new(1);

    static Receiver? s_window;
    static Receiver Window => s_window ??= new Receiver();

    // O atalho do mixer continua com os nomes de antes
    public static event Action? Pressed { add => s_mixer.Pressed += value; remove => s_mixer.Pressed -= value; }
    public static bool Set(uint mods, uint key) => s_mixer.Set(mods, key);
    public static void Pause() => s_mixer.Pause();
    public static void Resume() => s_mixer.Resume();

    sealed class Receiver : NativeWindow
    {
        public Receiver() => CreateHandle(new CreateParams { Parent = new IntPtr(-3) });   // HWND_MESSAGE

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0312)   // WM_HOTKEY
            {
                if (m.WParam == (IntPtr)1) s_mixer.Fire();
                else if (m.WParam == (IntPtr)2) Island.Fire();
            }
            base.WndProc(ref m);
        }
    }

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);

    [DllImport("user32.dll")]
    static extern bool UnregisterHotKey(IntPtr hWnd, int id);
}
