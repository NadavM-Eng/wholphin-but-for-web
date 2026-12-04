// Runs and watches the supervisor of one port for the tray app: starts dev\native\bin\supervise.mjs hidden, brings it
// back when it dies, and stops, restarts or holds it through the same files stop.ps1 and start.ps1 use.
//
// The supervisor (supervise.mjs) stays the one place that runs the server: crash restarts with back-off, the capped
// log, the per-port lock and the clean IPC stop all stay there. This class only decides when a supervisor should run:
//   - no "hold" file in run\<port>\ and no supervisor holds the port's lock pipe: start one (with --auto, so it
//     honours a hold that appears meanwhile and leaves quietly when another one got the lock first);
//   - a supervisor started elsewhere (start.ps1 -Release <other>) is watched, not replaced;
//   - Stop writes the hold file and a stop request, exactly like stop.ps1; Start removes the hold, like start.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace WholphinWeb
{
    sealed class Snapshot
    {
        /// <summary>running | starting | restarting | stopping | stopped | failing | quitting</summary>
        public string State = "starting";
        public bool Held, SupervisorAlive, Mine, Listening, ServerAlive;
        public int SupervisorPid, ServerPid, Restarts;
        public string Release = "", StartedAt = "", LastExit = "", Failure = "";
        public int RetryInSeconds;

        public string Key()
        {
            return State + "|" + Held + "|" + SupervisorAlive + "|" + Mine + "|" + ServerPid + "|" + Release + "|" + Restarts + "|" + Failure;
        }
    }

    /// <summary>tray.log next to the server log: the tray's own lines, at most about 2 x 512 KB.</summary>
    sealed class Log
    {
        const long Max = 512 * 1024;
        readonly string path;
        readonly object gate = new object();

        public Log(string dir)
        {
            path = Path.Combine(dir, "tray.log");
            try { Directory.CreateDirectory(dir); } catch { }
        }

        public void Write(string text)
        {
            lock (gate)
            {
                try
                {
                    var fi = new FileInfo(path);
                    if (fi.Exists && fi.Length > Max)
                    {
                        File.Delete(path + ".1");
                        File.Move(path, path + ".1");
                    }
                    File.AppendAllText(path, DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss.fffzzz") + " [tray] " + text + Environment.NewLine);
                }
                catch { }
            }
        }
    }

    sealed class Supervision
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool WaitNamedPipe(string name, uint timeout);

        const int StableSeconds = 60;
        readonly Settings s;
        readonly Log log;
        readonly object gate = new object();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        Process child;
        DateTime childStartedAt;
        DateTime nextStartAt = DateTime.MinValue;
        int failures;
        bool restartRequested;
        bool quitting;
        string failure = "";
        string lastKey = "";
        Snapshot current = new Snapshot();

        public event Action<Snapshot> Changed;

        public Supervision(Settings settings, Log log)
        {
            s = settings;
            this.log = log;
        }

        public Snapshot Current { get { lock (gate) return current; } }

        public void Start()
        {
            var t = new Thread(Loop) { IsBackground = true, Name = "supervision" };
            t.Start();
        }

        void Loop()
        {
            while (true)
            {
                Snapshot snap;
                lock (gate)
                {
                    if (quitting) return;
                    try { snap = Tick(); }
                    catch (Exception e) { log.Write("watch failed: " + e.Message); snap = current; }
                    current = snap;
                }
                var key = snap.Key();
                if (key != lastKey)
                {
                    lastKey = key;
                    var h = Changed;
                    if (h != null) h(snap);
                }
                wake.WaitOne(1000);
            }
        }

        static bool Exited(Process p)
        {
            try { return p.HasExited; } catch { return true; }
        }

        bool SupervisorAlive()
        {
            if (child != null && !Exited(child)) return true;
            // The supervisor's lock is a named pipe (supervise.mjs). WaitNamedPipe looks for it without connecting.
            if (WaitNamedPipe(@"\\.\pipe\" + s.LockPipe, 1)) return true;
            return Marshal.GetLastWin32Error() == 121; // ERROR_SEM_TIMEOUT: it exists, every instance is busy
        }

        Snapshot Tick()
        {
            var now = DateTime.UtcNow;
            bool held = File.Exists(s.HoldPath);
            if (child != null && Exited(child))
            {
                int code = -1;
                try { code = child.ExitCode; } catch { }
                double ran = (now - childStartedAt).TotalSeconds;
                child.Dispose();
                child = null;
                if (restartRequested || held || code == 0)
                {
                    // Asked to stop, or an --auto run that found a hold or another supervisor: not a failure.
                    log.Write("supervisor ended (exit " + code + ")");
                    nextStartAt = restartRequested ? now : now.AddSeconds(1);
                    if (code == 0) failure = "";
                }
                else
                {
                    if (ran >= StableSeconds) failures = 0;
                    failures++;
                    int delay = Math.Min(60, 1 << Math.Min(failures, 6));
                    nextStartAt = now.AddSeconds(delay);
                    failure = "the supervisor exited with code " + code + " (see the log)";
                    log.Write("supervisor ended unexpectedly (exit " + code + "); starting it again in " + delay + " s");
                }
            }

            bool alive = SupervisorAlive();
            if (!held && !alive && !quitting && now >= nextStartAt)
            {
                StartSupervisor(now);
                alive = child != null;
            }

            var snap = new Snapshot { Held = held, SupervisorAlive = alive, Mine = child != null, Failure = failure };
            if (!alive && nextStartAt > now) snap.RetryInSeconds = (int)Math.Ceiling((nextStartAt - now).TotalSeconds);
            var st = alive ? ReadState() : null;
            if (st != null)
            {
                snap.SupervisorPid = Int(st, "supervisorPid");
                snap.ServerPid = Int(st, "serverPid");
                snap.Restarts = Int(st, "restarts");
                snap.Release = Str(st, "release");
                snap.StartedAt = Str(st, "startedAt");
                object le;
                if (st.TryGetValue("lastExit", out le) && le is Dictionary<string, object>)
                {
                    var d = (Dictionary<string, object>)le;
                    snap.LastExit = "code " + Str(d, "code") + (Str(d, "signal") != "" ? " signal " + Str(d, "signal") : "") + " at " + Str(d, "at");
                }
            }
            snap.ServerAlive = snap.ServerPid > 0 && IsNode(snap.ServerPid);
            snap.Listening = snap.ServerAlive && IsListening(s.Port);

            if (quitting) snap.State = "quitting";
            else if (!alive) snap.State = held ? "stopped" : (failure != "" ? "failing" : "starting");
            else if (held) snap.State = "stopping";
            else if (restartRequested) snap.State = "restarting";
            else if (snap.ServerAlive && snap.Listening) snap.State = "running";
            else if (st != null && st.ContainsKey("waitingMs") && !snap.ServerAlive) snap.State = "restarting";
            else snap.State = "starting";
            return snap;
        }

        void StartSupervisor(DateTime now)
        {
            try
            {
                Directory.CreateDirectory(s.RunDir);
                var args = Settings.Quote(s.SupervisorJs) + " --home " + Settings.Quote(s.Home) + " --config " + Settings.Quote(s.Config) + " --port " + s.Port + " --auto";
                var psi = new ProcessStartInfo(s.Node, args) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = s.Home };
                child = Process.Start(psi);
                childStartedAt = now;
                restartRequested = false;
                log.Write("supervisor started: pid " + child.Id);
            }
            catch (Exception e)
            {
                child = null;
                failures++;
                int delay = Math.Min(60, 1 << Math.Min(failures, 6));
                nextStartAt = now.AddSeconds(delay);
                failure = "could not start node.exe: " + e.Message;
                log.Write(failure + "; trying again in " + delay + " s");
            }
        }

        Dictionary<string, object> ReadState()
        {
            try
            {
                using (var fs = new FileStream(s.StatePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var r = new StreamReader(fs, Encoding.UTF8))
                {
                    return new JavaScriptSerializer().DeserializeObject(r.ReadToEnd()) as Dictionary<string, object>;
                }
            }
            catch { return null; }
        }

        static int Int(Dictionary<string, object> d, string k)
        {
            object v;
            if (!d.TryGetValue(k, out v) || v == null) return 0;
            try { return Convert.ToInt32(v); } catch { return 0; }
        }

        static string Str(Dictionary<string, object> d, string k)
        {
            object v;
            return d.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : "";
        }

        static bool IsNode(int pid)
        {
            try { using (var p = Process.GetProcessById(pid)) return p.ProcessName.Equals("node", StringComparison.OrdinalIgnoreCase); }
            catch { return false; }
        }

        static bool IsListening(int port)
        {
            try
            {
                foreach (var ep in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()) if (ep.Port == port) return true;
            }
            catch { }
            return false;
        }

        void WriteFile(string path)
        {
            Directory.CreateDirectory(s.RunDir);
            File.WriteAllText(path, DateTime.Now.ToString("o"));
        }

        /// <summary>Like stop.ps1: a hold (stays stopped, also across sign-ins) and a stop request for the running supervisor.</summary>
        public void RequestStop()
        {
            lock (gate)
            {
                restartRequested = false;
                WriteFile(s.HoldPath);
                if (SupervisorAlive()) WriteFile(s.StopPath);
                log.Write("stop requested");
            }
            wake.Set();
        }

        string QuitPath { get { return Path.Combine(s.RunDir, "quit"); } }

        /// <summary>Like start.ps1: removes the hold (and a Quit marker); the watch loop starts the current release at once.</summary>
        public void RequestStart()
        {
            lock (gate)
            {
                try { File.Delete(s.HoldPath); } catch { }
                try { File.Delete(QuitPath); } catch { }
                failures = 0;
                failure = "";
                nextStartAt = DateTime.MinValue;
                log.Write("start requested");
            }
            wake.Set();
        }

        /// <summary>A clean stop of the running supervisor, then a fresh one on the current release.</summary>
        public void RequestRestart()
        {
            lock (gate)
            {
                try { File.Delete(s.HoldPath); } catch { }
                failures = 0;
                failure = "";
                nextStartAt = DateTime.MinValue;
                if (SupervisorAlive())
                {
                    restartRequested = true;
                    WriteFile(s.StopPath);
                }
                log.Write("restart requested");
            }
            wake.Set();
        }

        /// <summary>Stops whatever supervisor runs the port (cleanly, then by force like stop.ps1) and ends the watch loop. Blocking.</summary>
        public void Quit()
        {
            Process mine;
            int supPid, serverPid;
            lock (gate)
            {
                quitting = true;
                // Closed on purpose: the sign-in task's watchdog repeat must not bring the tray back during this sign-in.
                try { WriteFile(QuitPath); } catch (Exception e) { log.Write("could not write the quit marker: " + e.Message); }
                mine = child;
                var st = ReadState();
                supPid = st != null ? Int(st, "supervisorPid") : 0;
                serverPid = st != null ? Int(st, "serverPid") : 0;
                log.Write("quit requested");
            }
            wake.Set();
            if (!SupervisorAlive()) return;
            WriteFile(s.StopPath);
            var until = DateTime.UtcNow.AddSeconds(20);
            while (DateTime.UtcNow < until && SupervisorAlive()) Thread.Sleep(250);
            if (SupervisorAlive())
            {
                log.Write("the supervisor did not stop within 20 s; ending it");
                try
                {
                    if (mine != null && !Exited(mine)) mine.Kill();
                    else if (supPid > 0 && IsNode(supPid)) using (var p = Process.GetProcessById(supPid)) p.Kill();
                }
                catch { }
            }
            if (serverPid > 0 && IsNode(serverPid))
            {
                // Without its supervisor the server stops by itself (IPC disconnect); give it a moment, then end it.
                Thread.Sleep(3000);
                try { if (IsNode(serverPid)) using (var p = Process.GetProcessById(serverPid)) p.Kill(); } catch { }
            }
            try { File.Delete(s.StopPath); } catch { }
            log.Write("stopped for quit");
        }

        public string CurrentPointer()
        {
            try { return File.ReadAllText(Path.Combine(s.Home, "current")).Trim(); } catch { return ""; }
        }

        public bool Healthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(s.BaseUrl + "healthz");
                req.Proxy = null;
                req.Timeout = 3000;
                req.ReadWriteTimeout = 3000;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var r = new StreamReader(resp.GetResponseStream()))
                {
                    return resp.StatusCode == HttpStatusCode.OK && r.ReadToEnd().Contains("\"ok\"");
                }
            }
            catch { return false; }
        }

        static string Since(int pid)
        {
            try { using (var p = Process.GetProcessById(pid)) return p.StartTime.ToString("yyyy-MM-dd HH:mm:ss"); }
            catch { return "?"; }
        }

        /// <summary>The text of "Show status" (and of the status command): no configuration values, only paths and state.</summary>
        public string StatusText()
        {
            var n = Current;
            var sb = new StringBuilder();
            sb.AppendLine("Wholphin Web");
            sb.AppendLine("State: " + n.State + (n.Failure != "" ? " (" + n.Failure + ")" : "") + (n.RetryInSeconds > 0 && !n.Held ? ", next try in " + n.RetryInSeconds + " s" : ""));
            sb.AppendLine("Address: " + s.BaseUrl);
            sb.AppendLine("Port: " + s.Port);
            sb.AppendLine("Release: " + (n.SupervisorAlive && n.Release != "" ? n.Release : "-") + "   (current release: " + CurrentPointer() + ")");
            if (n.SupervisorAlive)
            {
                sb.AppendLine("Supervisor: pid " + n.SupervisorPid + ", running since " + Since(n.SupervisorPid) + (n.Mine ? ", started by this app" : ", started outside this app (start.ps1)"));
                sb.AppendLine("Server: " + (n.ServerAlive ? "pid " + n.ServerPid + ", running since " + Since(n.ServerPid) : "not running"));
                sb.AppendLine("Restarts after a crash: " + n.Restarts);
                if (n.LastExit != "") sb.AppendLine("Last server exit: " + n.LastExit);
                sb.AppendLine("Health: " + (Healthy() ? "ok" : "NOT OK"));
            }
            if (n.Held) sb.AppendLine("Held: stopped on purpose; Start server (or start.ps1) starts it again.");
            sb.AppendLine("Log folder: " + s.LogDir);
            sb.AppendLine("Configuration: " + s.Config);
            sb.AppendLine("Node: " + s.Node);
            return sb.ToString();
        }
    }
}
