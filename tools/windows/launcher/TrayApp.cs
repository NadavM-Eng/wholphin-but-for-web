// The tray icon of WholphinWeb.exe: its menu (open the app or admin, status, log folder, restart, stop, start, quit),
// the state in the tooltip, and a named pipe that lets scripts and tests run the same menu items without a mouse.
using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace WholphinWeb
{
    sealed class TrayApp : ApplicationContext
    {
        [DllImport("user32.dll")]
        static extern bool DestroyIcon(IntPtr handle);

        readonly Settings s;
        readonly Log log;
        readonly Supervision sup;
        readonly SynchronizationContext ui;
        readonly NotifyIcon icon;
        readonly ContextMenuStrip menu;
        readonly ToolStripMenuItem header, open, admin, status, logs, restart, stop, start, quit;
        readonly Icon normalIcon, grayIcon;
        StatusForm statusForm;
        bool quitting;

        public TrayApp(Settings settings, Log log)
        {
            s = settings;
            this.log = log;
            ui = SynchronizationContext.Current;
            normalIcon = LoadIcon();
            grayIcon = Gray(normalIcon);

            menu = new ContextMenuStrip();
            header = new ToolStripMenuItem("Wholphin Web") { Enabled = false };
            open = Item("Open Wholphin Web", delegate { Launch("open", s.BaseUrl); });
            open.Font = new Font(open.Font, FontStyle.Bold);
            admin = Item("Open admin", delegate { Launch("open", s.BaseUrl + "admin"); });
            status = Item("Show status", delegate { ShowStatus(); });
            logs = Item("Open log folder", delegate { OpenLogFolder(); });
            restart = Item("Restart server", delegate { sup.RequestRestart(); });
            stop = Item("Stop server", delegate { sup.RequestStop(); });
            start = Item("Start server", delegate { sup.RequestStart(); });
            quit = Item("Quit Wholphin Web", delegate { Quit(); });
            menu.Items.AddRange(new ToolStripItem[] {
                header, new ToolStripSeparator(), open, admin, new ToolStripSeparator(), status, logs,
                new ToolStripSeparator(), restart, stop, start, new ToolStripSeparator(), quit,
            });

            icon = new NotifyIcon { Icon = normalIcon, Text = "Wholphin Web", ContextMenuStrip = menu, Visible = true };
            icon.DoubleClick += delegate { open.PerformClick(); };

            sup = new Supervision(s, log);
            sup.Changed += snap => ui.Post(_ => Show(snap), null);
            log.Write("tray up: pid " + Process.GetCurrentProcess().Id + ", port " + s.Port + (s.Auto ? ", auto" : "") + (s.TestOpen != null ? ", test mode" : ""));
            // Started by hand (not by the sign-in task): that is a request to run the server, as start.ps1 is.
            if (!s.Auto) sup.RequestStart();
            sup.Start();
            new Thread(PipeLoop) { IsBackground = true, Name = "commands" }.Start();
        }

        static ToolStripMenuItem Item(string text, EventHandler click)
        {
            var m = new ToolStripMenuItem(text);
            m.Click += click;
            return m;
        }

        static Icon LoadIcon()
        {
            using (var st = typeof(TrayApp).Assembly.GetManifestResourceStream("WholphinWeb.app.ico"))
            {
                return st != null ? new Icon(st, SystemInformation.SmallIconSize) : SystemIcons.Application;
            }
        }

        /// <summary>The stopped look: the same icon, greyed out the way a disabled menu image is.</summary>
        static Icon Gray(Icon src)
        {
            using (var bmp = src.ToBitmap())
            using (var gray = (Bitmap)ToolStripRenderer.CreateDisabledImage(bmp))
            {
                IntPtr h = gray.GetHicon();
                try { return (Icon)Icon.FromHandle(h).Clone(); }
                finally { DestroyIcon(h); }
            }
        }

        static string Describe(Snapshot n)
        {
            switch (n.State)
            {
                case "running": return "running";
                case "starting": return "starting";
                case "restarting": return "restarting";
                case "stopping": return "stopping";
                case "stopped": return "stopped";
                case "failing": return "not running, retrying";
                case "quitting": return "quitting";
                default: return n.State;
            }
        }

        void Show(Snapshot n)
        {
            if (icon == null || !icon.Visible) return;
            string text = "Wholphin Web: " + Describe(n) + " (port " + s.Port + ")";
            if (n.State == "running" && n.Restarts > 0) text += ", " + n.Restarts + " crash restart" + (n.Restarts == 1 ? "" : "s");
            // NotifyIcon.Text takes at most 63 characters in the .NET Framework.
            icon.Text = text.Length > 63 ? text.Substring(0, 63) : text;
            header.Text = text.Length > 63 ? text.Substring(0, 63) : text;
            bool up = n.State == "running" || n.State == "starting" || n.State == "restarting";
            icon.Icon = up ? normalIcon : grayIcon;
            bool busy = quitting || n.State == "quitting";
            stop.Enabled = !busy && !n.Held;
            start.Enabled = !busy && (n.Held || !n.SupervisorAlive);
            restart.Enabled = !busy;
            quit.Enabled = !busy;
            if (statusForm != null && !statusForm.IsDisposed) RefreshStatusForm();
        }

        /// <summary>Opens a URL or folder, or in test mode writes what it would open to the --test-open file.</summary>
        void Launch(string kind, string target)
        {
            log.Write(kind + " " + target);
            if (Record(kind + " " + target)) return;
            try
            {
                if (kind == "folder") Process.Start(new ProcessStartInfo("explorer.exe", Settings.Quote(target)) { UseShellExecute = true });
                else Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
            }
            catch (Exception e) { log.Write("could not open " + target + ": " + e.Message); }
        }

        bool Record(string line)
        {
            if (s.TestOpen == null) return false;
            try { File.AppendAllText(s.TestOpen, line + Environment.NewLine); } catch { }
            return true;
        }

        void OpenLogFolder()
        {
            try { Directory.CreateDirectory(s.LogDir); } catch { }
            Launch("folder", s.LogDir);
        }

        void ShowStatus()
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                string text = sup.StatusText();
                ui.Post(__ =>
                {
                    if (Record("status-window" + Environment.NewLine + text.TrimEnd())) return;
                    if (statusForm == null || statusForm.IsDisposed)
                    {
                        statusForm = new StatusForm(normalIcon, OpenLogFolder, RefreshStatusForm);
                        statusForm.SetText(text);
                        statusForm.Show();
                    }
                    else
                    {
                        statusForm.SetText(text);
                        statusForm.Activate();
                    }
                }, null);
            });
        }

        void RefreshStatusForm()
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                string text = sup.StatusText();
                ui.Post(__ => { if (statusForm != null && !statusForm.IsDisposed) statusForm.SetText(text); }, null);
            });
        }

        void Quit()
        {
            if (quitting) return;
            quitting = true;
            icon.Text = "Wholphin Web: stopping (port " + s.Port + ")";
            foreach (ToolStripItem i in menu.Items) if (i != header) i.Enabled = false;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try { sup.Quit(); } catch (Exception e) { log.Write("quit: " + e.Message); }
                ui.Post(__ =>
                {
                    log.Write("tray exiting");
                    if (statusForm != null && !statusForm.IsDisposed) statusForm.Close();
                    icon.Visible = false;
                    icon.Dispose();
                    ExitThread();
                }, null);
            });
        }

        /// <summary>
        /// Commands from tray.ps1, start.ps1 and tests, one line per connection. Menu commands click the real menu item
        /// on the UI thread, so they run exactly what a click runs. Only this account can write to the pipe.
        /// </summary>
        void PipeLoop()
        {
            while (true)
            {
                try
                {
                    using (var server = new NamedPipeServerStream(Settings.TrayPipe(s.Port), PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.None))
                    {
                        server.WaitForConnection();
                        var reader = new StreamReader(server, new UTF8Encoding(false));
                        string line = (reader.ReadLine() ?? "").Trim();
                        string reply;
                        try { reply = Dispatch(line); } catch (Exception e) { reply = "error: " + e.Message; }
                        var bytes = new UTF8Encoding(false).GetBytes(reply.TrimEnd() + "\n");
                        server.Write(bytes, 0, bytes.Length);
                        server.Flush();
                        try { server.WaitForPipeDrain(); } catch { }
                    }
                }
                catch (Exception e)
                {
                    log.Write("command pipe: " + e.Message);
                    Thread.Sleep(1000);
                }
            }
        }

        string Dispatch(string command)
        {
            if (command == "status") return sup.StatusText();
            string result = null;
            ui.Send(_ => result = OnUi(command), null);
            return result;
        }

        string OnUi(string command)
        {
            ToolStripMenuItem item = null;
            switch (command)
            {
                case "ping": return "pong " + Process.GetCurrentProcess().Id + " " + sup.Current.State;
                case "state": return sup.Current.State;
                case "tooltip": return icon.Text;
                case "menu":
                    var sb = new StringBuilder();
                    foreach (ToolStripItem i in menu.Items) if (!(i is ToolStripSeparator)) sb.AppendLine(i.Text + (i.Enabled ? "" : " [disabled]"));
                    return sb.ToString();
                case "double-click": item = open; break;
                case "open": item = open; break;
                case "admin": item = admin; break;
                case "logs": item = logs; break;
                case "show-status": item = status; break;
                case "restart": item = restart; break;
                case "stop": item = stop; break;
                case "start": item = start; break;
                case "quit": item = quit; break;
                default: return "unknown command: " + command;
            }
            if (!item.Enabled) return "not available now: " + item.Text;
            if (command == "double-click") { OnDoubleClick(); return "ok"; }
            item.PerformClick();
            return "ok";
        }

        /// <summary>What a double-click on the icon runs (NotifyIcon has no public way to raise its DoubleClick).</summary>
        void OnDoubleClick()
        {
            typeof(NotifyIcon).GetMethod("OnDoubleClick", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)
                .Invoke(icon, new object[] { EventArgs.Empty });
        }

        protected override void ExitThreadCore()
        {
            if (icon != null) { icon.Visible = false; icon.Dispose(); }
            base.ExitThreadCore();
        }
    }
}
