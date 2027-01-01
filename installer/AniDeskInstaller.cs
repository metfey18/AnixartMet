using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("AnixartMet Installer")]
[assembly: AssemblyDescription("Установщик и обновлятор AnixartMet")]
[assembly: AssemblyProduct("AnixartMet")]
[assembly: AssemblyVersion("1.2.6.0")]
[assembly: AssemblyFileVersion("1.2.6.0")]

namespace AniDeskInstaller
{
    internal enum InstallMode
    {
        Install,
        Update,
        Reinstall
    }

    internal static class BuildInfo
    {
        public const string BuildId = "1.2.6";
        public const string DisplayVersion = "v1.2.6";
        public const string DisplayFull = "AnixartMet v1.2.6";
        public const string PayloadResourceName = "AnixartMetPayload.7z";
        public const string SevenZrResourceName = "7zr.exe";
        public const string IconResourceName = "AnixartMet.ico";
        public const string LogoResourceName = "AnixartMetLogo.png";
        public const string AppSubdir = "app-0.0.1-beta8";
        public const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\AniDesk";
        public const string MarkerFileName = "wt-version.txt";
    }

    internal sealed class InstallStatus
    {
        public InstallMode Mode;
        public bool IsInstalled;
        public string InstalledVersion;
        public string InstalledMarker;
        public string InstallPath;
        public bool IsRunning;
    }

    internal sealed class SilentUpdateOptions
    {
        public bool Enabled;
        public int WaitPid;
        public string TargetDir;
        public string InstallRoot;
        public string RelaunchExe;
    }

    internal static class NativeMethods
    {
        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        public const int WM_NCLBUTTONDOWN = 0xA1;
        public const int HTCAPTION = 0x2;
    }

    internal static class DrawHelpers
    {
        public static GraphicsPath CreateRoundRect(RectangleF rect, float radius)
        {
            var path = new GraphicsPath();
            float r = Math.Max(0, Math.Min(radius, Math.Min(rect.Width, rect.Height) / 2f));
            if (r <= 0.1f)
            {
                path.AddRectangle(rect);
                return path;
            }
            float d = r * 2f;
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    internal static class InstallerCore
    {
        private static string UpdaterLogPath
        {
            get
            {
                var dir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "anidesk");
                return Path.Combine(dir, "updater.log");
            }
        }

        public static void Log(string message)
        {
            try
            {
                var logPath = UpdaterLogPath;
                Directory.CreateDirectory(Path.GetDirectoryName(logPath));
                var line = "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + Environment.NewLine;
                File.AppendAllText(logPath, line);
            }
            catch { }
        }

        public static InstallStatus Detect()
        {
            var status = new InstallStatus
            {
                Mode = InstallMode.Install,
                IsInstalled = false,
                InstalledVersion = null,
                InstalledMarker = null,
                InstallPath = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "AniDesk")
            };

            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(BuildInfo.UninstallKey))
                {
                    if (key != null)
                    {
                        var loc = key.GetValue("InstallLocation") as string;
                        var ver = key.GetValue("DisplayVersion") as string;
                        if (!string.IsNullOrWhiteSpace(loc))
                        {
                            status.InstallPath = loc;
                        }
                        if (!string.IsNullOrWhiteSpace(ver))
                        {
                            status.InstalledVersion = ver.Trim();
                        }
                        status.IsInstalled = true;
                    }
                }
            }
            catch { }

            if (Directory.Exists(status.InstallPath))
            {
                var appDirs = Directory.GetDirectories(status.InstallPath, "app-*");
                var exeFound = appDirs.Any(d => File.Exists(Path.Combine(d, "anidesk.exe")))
                    || File.Exists(Path.Combine(status.InstallPath, "anidesk.exe"));
                if (exeFound)
                {
                    status.IsInstalled = true;
                    if (string.IsNullOrWhiteSpace(status.InstalledVersion) && appDirs.Length > 0)
                    {
                        var latest = appDirs.OrderByDescending(d => d).First();
                        var dirName = Path.GetFileName(latest);
                        status.InstalledVersion = dirName.StartsWith("app-") ? dirName.Substring(4) : dirName;
                    }
                }
                else if (!status.IsInstalled)
                {
                    status.IsInstalled = false;
                }

                var markerPath = Path.Combine(status.InstallPath, BuildInfo.MarkerFileName);
                if (File.Exists(markerPath))
                {
                    try
                    {
                        status.InstalledMarker = File.ReadAllText(markerPath).Trim();
                    }
                    catch
                    {
                        status.InstalledMarker = null;
                    }
                }
            }
            else
            {
                status.IsInstalled = false;
            }

            if (status.IsInstalled)
            {
                if (!string.IsNullOrEmpty(status.InstalledMarker) &&
                    string.Equals(status.InstalledMarker, BuildInfo.BuildId, StringComparison.OrdinalIgnoreCase))
                {
                    status.Mode = InstallMode.Reinstall;
                }
                else
                {
                    status.Mode = InstallMode.Update;
                }
            }
            else
            {
                status.Mode = InstallMode.Install;
            }

            status.IsRunning = GetRunningAniDeskProcesses().Length > 0;
            return status;
        }

        public static Process[] GetRunningAniDeskProcesses()
        {
            try
            {
                return Process.GetProcessesByName("anidesk");
            }
            catch
            {
                return new Process[0];
            }
        }

        public static void WaitForPidAndCloseAniDesk(int waitPid, string targetDirFilter)
        {
            if (waitPid > 0)
            {
                try
                {
                    using (var proc = Process.GetProcessById(waitPid))
                    {
                        if (!proc.HasExited)
                        {
                            proc.WaitForExit(7000);
                        }
                    }
                }
                catch { }
            }

            var normFilter = string.IsNullOrWhiteSpace(targetDirFilter)
                ? null
                : Path.GetFullPath(targetDirFilter).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;

            var procs = GetRunningAniDeskProcesses();
            foreach (var p in procs)
            {
                if (ShouldStopProcess(p, normFilter))
                {
                    try { p.CloseMainWindow(); } catch { }
                }
            }

            Thread.Sleep(900);

            foreach (var p in GetRunningAniDeskProcesses())
            {
                if (ShouldStopProcess(p, normFilter))
                {
                    try
                    {
                        p.Kill();
                        p.WaitForExit(4000);
                    }
                    catch { }
                }
            }

            Thread.Sleep(350);
        }

        private static bool ShouldStopProcess(Process p, string normFilter)
        {
            if (normFilter == null) return true;
            try
            {
                var path = p.MainModule != null ? p.MainModule.FileName : null;
                if (string.IsNullOrEmpty(path)) return true;
                var full = Path.GetFullPath(path);
                if (full.StartsWith(normFilter, StringComparison.OrdinalIgnoreCase)) return true;
                // Also stop Squirrel root stub if located in parent dir
                var parent = Path.GetDirectoryName(normFilter.TrimEnd(Path.DirectorySeparatorChar));
                if (!string.IsNullOrEmpty(parent))
                {
                    var stub = Path.Combine(parent, "anidesk.exe");
                    if (string.Equals(full, stub, StringComparison.OrdinalIgnoreCase)) return true;
                }
                return false;
            }
            catch
            {
                return true;
            }
        }

        public static void ExtractResource(string resourceName, string destinationPath)
        {
            var asm = Assembly.GetExecutingAssembly();
            using (var input = asm.GetManifestResourceStream(resourceName))
            {
                if (input == null)
                {
                    throw new InvalidOperationException("Внутри установщика не найден ресурс: " + resourceName);
                }
                using (var output = File.Create(destinationPath))
                {
                    var buffer = new byte[1024 * 1024];
                    int read;
                    while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        output.Write(buffer, 0, read);
                    }
                }
            }
        }

        public static int RunProcessWait(string exePath, string args)
        {
            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                Arguments = args,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using (var proc = Process.Start(psi))
            {
                if (proc == null) return -1;
                proc.WaitForExit();
                return proc.ExitCode;
            }
        }

        public static void ExtractPayloadWithRetry(string sevenZrPath, string archivePath, string targetAppDir)
        {
            Directory.CreateDirectory(targetAppDir);
            int lastCode = -1;
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                lastCode = RunProcessWait(sevenZrPath, "x -y -o\"" + targetAppDir + "\" \"" + archivePath + "\"");
                if (lastCode == 0) return;
                Log("7zr extract attempt " + attempt + " failed with code " + lastCode);
                if (attempt < 3)
                {
                    WaitForPidAndCloseAniDesk(0, targetAppDir);
                    Thread.Sleep(700 * attempt);
                }
            }
            throw new InvalidOperationException("Ошибка распаковки архива (код " + lastCode + ").");
        }

        public static void ApplyPostInstall(string installPath, string targetAppDir, bool? desktopShortcutOverride)
        {
            if (Directory.Exists(installPath))
            {
                File.WriteAllText(Path.Combine(installPath, BuildInfo.MarkerFileName), BuildInfo.BuildId);
            }

            var stubExe = Path.Combine(installPath, "anidesk.exe");
            var realExe = Path.Combine(targetAppDir, "anidesk.exe");
            var launchTarget = File.Exists(stubExe) ? stubExe : realExe;
            var updateExe = Path.Combine(installPath, "Update.exe");
            var iconDest = Path.Combine(installPath, "AnixartMet.ico");
            try
            {
                using (var iconStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(BuildInfo.IconResourceName))
                {
                    if (iconStream != null)
                    {
                        using (var fs = File.Create(iconDest))
                        {
                            iconStream.CopyTo(fs);
                        }
                    }
                }
            }
            catch { }
            var iconLocation = File.Exists(iconDest) ? iconDest + ",0" : realExe + ",0";

            try
            {
                using (var key = Registry.CurrentUser.CreateSubKey(BuildInfo.UninstallKey))
                {
                    if (key != null)
                    {
                        key.SetValue("DisplayName", "AnixartMet");
                        key.SetValue("DisplayVersion", BuildInfo.BuildId);
                        key.SetValue("DisplayIcon", iconLocation);
                        key.SetValue("InstallLocation", installPath);
                        if (File.Exists(updateExe))
                        {
                            key.SetValue("UninstallString", "\"" + updateExe + "\" --uninstall");
                        }
                        else
                        {
                            var uninstallCmd = Path.Combine(installPath, "Uninstall-AnixartMet.cmd");
                            File.WriteAllText(
                                uninstallCmd,
                                "@echo off\r\n" +
                                "taskkill /IM anidesk.exe /F >nul 2>&1\r\n" +
                                "del /F /Q \"%USERPROFILE%\\Desktop\\AnixartMet.lnk\" >nul 2>&1\r\n" +
                                "del /F /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\AnixartMet.lnk\" >nul 2>&1\r\n" +
                                "reg delete \"HKCU\\" + BuildInfo.UninstallKey + "\" /f >nul 2>&1\r\n" +
                                "rmdir /S /Q \"" + installPath + "\" >nul 2>&1\r\n");
                            key.SetValue("UninstallString", "cmd /c \"" + uninstallCmd + "\"");
                        }
                    }
                }
            }
            catch { }

            try
            {
                var settingsDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "anidesk");
                Directory.CreateDirectory(settingsDir);
                var settingsPath = Path.Combine(settingsDir, "settings.json");
                var serializer = new JavaScriptSerializer();
                Dictionary<string, object> dict;
                if (File.Exists(settingsPath))
                {
                    var raw = File.ReadAllText(settingsPath).TrimStart('\uFEFF');
                    dict = serializer.Deserialize<Dictionary<string, object>>(raw) ?? new Dictionary<string, object>();
                }
                else
                {
                    dict = new Dictionary<string, object>
                    {
                        { "EnableRPC", true }
                    };
                }
                dict.Remove("AutoUpdate");
                dict.Remove("EnableAnalytics");
                File.WriteAllText(settingsPath, serializer.Serialize(dict));
            }
            catch { }

            try
            {
                var startMenuShortcut = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    "AnixartMet.lnk");
                CreateShortcut(startMenuShortcut, launchTarget, installPath, "AnixartMet", iconLocation);
            }
            catch { }

            var desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            var oldShortcut = Path.Combine(desktopDir, "AniDesk.lnk");
            var newShortcut = Path.Combine(desktopDir, "AnixartMet.lnk");
            bool shouldKeepDesktop = desktopShortcutOverride.HasValue
                ? desktopShortcutOverride.Value
                : (File.Exists(newShortcut) || File.Exists(oldShortcut));

            if (shouldKeepDesktop)
            {
                try
                {
                    if (File.Exists(oldShortcut)) File.Delete(oldShortcut);
                    CreateShortcut(newShortcut, launchTarget, installPath, "AnixartMet", iconLocation);
                }
                catch { }
            }
            else if (desktopShortcutOverride.HasValue)
            {
                try
                {
                    if (File.Exists(oldShortcut)) File.Delete(oldShortcut);
                    if (File.Exists(newShortcut)) File.Delete(newShortcut);
                }
                catch { }
            }

            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "ie4uinit.exe",
                    Arguments = "-show",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                });
            }
            catch { }
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description, string iconLocation)
        {
            if (!File.Exists(targetPath)) return;
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic lnk = shell.CreateShortcut(shortcutPath);
            lnk.TargetPath = targetPath;
            lnk.WorkingDirectory = workingDir;
            lnk.Description = description;
            lnk.IconLocation = !string.IsNullOrEmpty(iconLocation) ? iconLocation : targetPath + ",0";
            lnk.Save();
        }

        public static void LaunchAniDesk(string installPath, string targetAppDir, string explicitExe)
        {
            string target = null;
            if (!string.IsNullOrWhiteSpace(explicitExe) && File.Exists(explicitExe))
            {
                target = explicitExe;
            }
            else
            {
                var stubExe = Path.Combine(installPath, "anidesk.exe");
                var realExe = Path.Combine(targetAppDir, "anidesk.exe");
                target = File.Exists(stubExe) ? stubExe : realExe;
            }
            if (!string.IsNullOrWhiteSpace(target) && File.Exists(target))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = target,
                        WorkingDirectory = Path.GetDirectoryName(target),
                        UseShellExecute = true
                    });
                }
                catch (Exception ex)
                {
                    Log("Launch failed: " + ex.Message);
                }
            }
        }

        public static void ScheduleSelfDelete(string selfPath)
        {
            try
            {
                var tempRoot = Path.GetFullPath(Path.GetTempPath()).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                var fullSelf = Path.GetFullPath(selfPath);
                if (!fullSelf.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase)) return;

                Process.Start(new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c ping -n 3 127.0.0.1 >nul & del /f /q \"" + fullSelf + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                });
            }
            catch { }
        }

        public static int RunSilentUpdate(SilentUpdateOptions opts)
        {
            Log("=== Silent update started -> " + BuildInfo.DisplayFull + " ===");
            var detected = Detect();
            var installRoot = !string.IsNullOrWhiteSpace(opts.InstallRoot) ? opts.InstallRoot : detected.InstallPath;
            var targetAppDir = !string.IsNullOrWhiteSpace(opts.TargetDir)
                ? opts.TargetDir
                : Path.Combine(installRoot, BuildInfo.AppSubdir);

            var tempDir = Path.Combine(Path.GetTempPath(), "anixartmet-silent-" + Guid.NewGuid().ToString("N"));
            var temp7zr = Path.Combine(tempDir, "7zr.exe");
            var tempArchive = Path.Combine(tempDir, "payload.7z");

            try
            {
                Log("TargetDir=" + targetAppDir + " InstallRoot=" + installRoot + " WaitPid=" + opts.WaitPid);
                WaitForPidAndCloseAniDesk(opts.WaitPid, targetAppDir);

                Directory.CreateDirectory(tempDir);
                ExtractResource(BuildInfo.SevenZrResourceName, temp7zr);
                ExtractResource(BuildInfo.PayloadResourceName, tempArchive);

                ExtractPayloadWithRetry(temp7zr, tempArchive, targetAppDir);
                ApplyPostInstall(installRoot, targetAppDir, null);
                Log("Silent update completed cleanly.");

                LaunchAniDesk(installRoot, targetAppDir, opts.RelaunchExe);
                ScheduleSelfDelete(Application.ExecutablePath);
                return 0;
            }
            catch (Exception ex)
            {
                Log("ERROR: " + ex);
                MessageBox.Show(
                    "Не удалось автоматически обновить AnixartMet:\r\n" + ex.Message +
                    "\r\n\r\nПодробности записаны в %APPDATA%\\anidesk\\updater.log",
                    "Ошибка обновления AnixartMet",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                LaunchAniDesk(installRoot, targetAppDir, opts.RelaunchExe);
                return 1;
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch { }
            }
        }
    }

    internal sealed class PillButton : Control
    {
        public Color BaseColor { get; set; }
        public Color HoverColor { get; set; }
        public Color BorderColor { get; set; }
        public float CornerRadius { get; set; }
        public bool IsPrimary { get; set; }
        private bool _hover;
        private bool _pressed;

        public PillButton()
        {
            CornerRadius = 11f;
            BaseColor = Color.FromArgb(255, 58, 108);
            HoverColor = Color.FromArgb(255, 82, 128);
            BorderColor = Color.Transparent;
            ForeColor = Color.White;
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI Semibold", 9.8f, FontStyle.Bold);
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.UserPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.SupportsTransparentBackColor,
                true);
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { _hover = false; _pressed = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { _pressed = true; Invalidate(); } base.OnMouseDown(e); }
        protected override void OnMouseUp(MouseEventArgs e) { _pressed = false; Invalidate(); base.OnMouseUp(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            var rect = new RectangleF(1f, _pressed ? 1.5f : 0.5f, Width - 2.5f, Height - 2.5f);
            using (var path = DrawHelpers.CreateRoundRect(rect, CornerRadius))
            {
                if (!Enabled)
                {
                    using (var b = new SolidBrush(Color.FromArgb(46, 46, 56)))
                    {
                        g.FillPath(b, path);
                    }
                }
                else if (IsPrimary)
                {
                    var c1 = _hover ? HoverColor : BaseColor;
                    var c2 = _hover
                        ? ControlPaint.Light(BaseColor, 0.14f)
                        : ControlPaint.Dark(BaseColor, 0.14f);
                    using (var lg = new LinearGradientBrush(rect, c1, c2, 18f))
                    {
                        g.FillPath(lg, path);
                    }
                    using (var hi = new Pen(Color.FromArgb(60, 255, 255, 255), 1f))
                    {
                        g.DrawPath(hi, path);
                    }
                }
                else
                {
                    var fill = _hover ? Color.FromArgb(52, 52, 64) : BaseColor;
                    using (var b = new SolidBrush(fill))
                    {
                        g.FillPath(b, path);
                    }
                    if (BorderColor.A > 0)
                    {
                        using (var pen = new Pen(BorderColor, 1f))
                        {
                            g.DrawPath(pen, path);
                        }
                    }
                }
            }

            var fg = Enabled ? ForeColor : Color.FromArgb(140, 140, 152);
            TextRenderer.DrawText(
                g,
                Text,
                Font,
                new Rectangle(0, _pressed ? 1 : 0, Width, Height),
                fg,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }

    internal sealed class ChromeIconButton : Control
    {
        public bool IsClose { get; set; }
        private bool _hover;

        public ChromeIconButton()
        {
            Size = new Size(34, 30);
            Cursor = Cursors.Hand;
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.UserPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.SupportsTransparentBackColor,
                true);
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (_hover)
            {
                var bg = IsClose ? Color.FromArgb(220, 56, 86) : Color.FromArgb(36, 255, 255, 255);
                using (var path = DrawHelpers.CreateRoundRect(new RectangleF(1, 1, Width - 2, Height - 2), 8f))
                using (var b = new SolidBrush(bg))
                {
                    g.FillPath(b, path);
                }
            }

            var col = _hover && IsClose ? Color.White : Color.FromArgb(196, 194, 206);
            using (var pen = new Pen(col, 1.55f))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                float cx = Width / 2f;
                float cy = Height / 2f;
                if (IsClose)
                {
                    g.DrawLine(pen, cx - 4.5f, cy - 4.5f, cx + 4.5f, cy + 4.5f);
                    g.DrawLine(pen, cx + 4.5f, cy - 4.5f, cx - 4.5f, cy + 4.5f);
                }
                else
                {
                    g.DrawLine(pen, cx - 5f, cy + 1f, cx + 5f, cy + 1f);
                }
            }
        }
    }

    internal sealed class ToggleOption : Control
    {
        private bool _checked = true;
        private bool _hover;

        public bool Checked
        {
            get { return _checked; }
            set { _checked = value; Invalidate(); }
        }

        public Color AccentColor { get; set; }

        public ToggleOption()
        {
            AccentColor = Color.FromArgb(255, 62, 112);
            Cursor = Cursors.Hand;
            Font = new Font("Segoe UI", 9.6f);
            ForeColor = Color.FromArgb(230, 228, 236);
            Size = new Size(496, 34);
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.UserPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.SupportsTransparentBackColor,
                true);
            BackColor = Color.Transparent;
        }

        protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnClick(EventArgs e)
        {
            if (Enabled)
            {
                _checked = !_checked;
                Invalidate();
            }
            base.OnClick(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            if (_hover && Enabled)
            {
                using (var hp = DrawHelpers.CreateRoundRect(new RectangleF(0, 0, Width - 1, Height - 1), 10f))
                using (var hb = new SolidBrush(Color.FromArgb(14, 255, 255, 255)))
                {
                    g.FillPath(hb, hp);
                }
            }

            // Text on left
            var textRect = new Rectangle(12, 0, Width - 74, Height);
            TextRenderer.DrawText(
                g,
                Text,
                Font,
                textRect,
                Enabled ? ForeColor : Color.FromArgb(128, 128, 140),
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);

            // Sleek toggle switch on right
            float swW = 40f, swH = 22f;
            float swX = Width - swW - 12f;
            float swY = (Height - swH) / 2f;
            var trackRect = new RectangleF(swX, swY, swW, swH);

            using (var trackPath = DrawHelpers.CreateRoundRect(trackRect, swH / 2f))
            {
                Color trackColor = !Enabled
                    ? Color.FromArgb(46, 46, 54)
                    : (_checked ? AccentColor : Color.FromArgb(56, 56, 68));
                using (var tb = new SolidBrush(trackColor))
                {
                    g.FillPath(tb, trackPath);
                }
                if (!_checked)
                {
                    using (var pen = new Pen(Color.FromArgb(42, 255, 255, 255), 1f))
                    {
                        g.DrawPath(pen, trackPath);
                    }
                }
            }

            float knobSize = 16f;
            float knobX = _checked ? (swX + swW - knobSize - 3f) : (swX + 3f);
            float knobY = swY + (swH - knobSize) / 2f;
            using (var kb = new SolidBrush(Enabled ? Color.White : Color.FromArgb(180, 180, 190)))
            {
                g.FillEllipse(kb, knobX, knobY, knobSize, knobSize);
            }
        }
    }

    internal sealed class GlowProgressBar : Control
    {
        private int _value;
        public int Value
        {
            get { return _value; }
            set
            {
                _value = Math.Max(0, Math.Min(100, value));
                Invalidate();
            }
        }

        public Color ColorStart { get; set; }
        public Color ColorEnd { get; set; }

        public GlowProgressBar()
        {
            ColorStart = Color.FromArgb(255, 62, 112);
            ColorEnd = Color.FromArgb(255, 130, 168);
            Size = new Size(496, 8);
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.UserPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.SupportsTransparentBackColor,
                true);
            BackColor = Color.Transparent;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            var track = new RectangleF(0, 0, Width - 1, Height - 1);
            using (var tp = DrawHelpers.CreateRoundRect(track, Height / 2f))
            using (var tb = new SolidBrush(Color.FromArgb(36, 36, 48)))
            {
                g.FillPath(tb, tp);
            }

            if (_value > 0)
            {
                float fillW = Math.Max(Height, (Width - 1) * (_value / 100f));
                var fillRect = new RectangleF(0, 0, fillW, Height - 1);
                using (var fp = DrawHelpers.CreateRoundRect(fillRect, Height / 2f))
                using (var lg = new LinearGradientBrush(fillRect, ColorStart, ColorEnd, 0f))
                {
                    g.FillPath(lg, fp);
                }
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly Color _accentInstall = Color.FromArgb(255, 62, 112);
        private readonly Color _accentInstall2 = Color.FromArgb(255, 128, 164);
        private readonly Color _accentUpdate = Color.FromArgb(46, 204, 113);
        private readonly Color _accentUpdate2 = Color.FromArgb(56, 224, 198);
        private readonly Color _accentReinstall = Color.FromArgb(245, 158, 11);
        private readonly Color _accentReinstall2 = Color.FromArgb(251, 204, 68);

        private InstallStatus _status;
        private Image _logoImage;
        private string _badgeText = "УСТАНОВКА";
        private string _headlineText = "AnixartMet";
        private string _subtitleText = BuildInfo.DisplayVersion;
        private string _descText = "";
        private string _statusText = "Готово к запуску.";
        private Color _accent = Color.FromArgb(255, 62, 112);
        private Color _accent2 = Color.FromArgb(255, 128, 164);

        private ToggleOption _chkDesktop;
        private ToggleOption _chkLaunch;
        private GlowProgressBar _progress;
        private PillButton _actionBtn;
        private PillButton _cancelBtn;
        private ChromeIconButton _minBtn;
        private ChromeIconButton _closeBtn;

        private bool _working;
        private bool _done;

        public MainForm(InstallStatus overrideStatus = null)
        {
            _status = overrideStatus ?? InstallerCore.Detect();
            LoadBrandAssets();
            BuildUI();
            ApplyStatus();
        }

        private void LoadBrandAssets()
        {
            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            try
            {
                using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(BuildInfo.LogoResourceName))
                {
                    if (s != null)
                    {
                        using (var ms = new MemoryStream())
                        {
                            s.CopyTo(ms);
                            ms.Position = 0;
                            _logoImage = Image.FromStream(ms);
                        }
                    }
                }
            }
            catch { }

            if (_logoImage == null && Icon != null)
            {
                try { _logoImage = Icon.ToBitmap(); } catch { }
            }
        }

        private void BuildUI()
        {
            Text = "AnixartMet";
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(560, 452);
            BackColor = Color.FromArgb(14, 14, 19);
            ForeColor = Color.FromArgb(240, 238, 245);
            Font = new Font("Segoe UI", 9.5f);
            DoubleBuffered = true;

            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);

            // Apply rounded region
            UpdateRoundedRegion();

            _minBtn = new ChromeIconButton
            {
                Location = new Point(Width - 82, 12),
                IsClose = false
            };
            _minBtn.Click += (s, e) => WindowState = FormWindowState.Minimized;
            Controls.Add(_minBtn);

            _closeBtn = new ChromeIconButton
            {
                Location = new Point(Width - 44, 12),
                IsClose = true
            };
            _closeBtn.Click += (s, e) => Close();
            Controls.Add(_closeBtn);

            _chkDesktop = new ToggleOption
            {
                Location = new Point(32, 256),
                Size = new Size(496, 32),
                Checked = true,
                Text = "Ярлык на рабочем столе"
            };
            Controls.Add(_chkDesktop);

            _chkLaunch = new ToggleOption
            {
                Location = new Point(32, 290),
                Size = new Size(496, 32),
                Checked = true,
                Text = "Запустить AnixartMet после завершения"
            };
            Controls.Add(_chkLaunch);

            _progress = new GlowProgressBar
            {
                Location = new Point(32, 369),
                Size = new Size(496, 8),
                Value = 0
            };
            Controls.Add(_progress);

            _cancelBtn = new PillButton
            {
                Location = new Point(268, 392),
                Size = new Size(112, 40),
                Text = "Отмена",
                IsPrimary = false,
                BaseColor = Color.FromArgb(30, 30, 39),
                BorderColor = Color.FromArgb(28, 255, 255, 255),
                ForeColor = Color.FromArgb(215, 213, 224)
            };
            _cancelBtn.Click += (s, e) => Close();
            Controls.Add(_cancelBtn);

            _actionBtn = new PillButton
            {
                Location = new Point(390, 392),
                Size = new Size(138, 40),
                IsPrimary = true
            };
            _actionBtn.Click += async (s, e) =>
            {
                if (_done)
                {
                    Close();
                    return;
                }
                await RunInstallAsync();
            };
            Controls.Add(_actionBtn);

            MouseDown += OnDragStart;
        }

        private void UpdateRoundedRegion()
        {
            using (var path = DrawHelpers.CreateRoundRect(new RectangleF(0, 0, Width, Height), 18f))
            {
                Region = new Region(path);
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                // Subtle Windows 11 drop shadow when available
                int val = 2;
                NativeMethods.DwmSetWindowAttribute(Handle, 33, ref val, sizeof(int));
            }
            catch { }
        }

        private void OnDragStart(object sender, MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left && e.Y < 118)
            {
                NativeMethods.ReleaseCapture();
                NativeMethods.SendMessage(Handle, NativeMethods.WM_NCLBUTTONDOWN, NativeMethods.HTCAPTION, 0);
            }
        }

        private void ApplyStatus()
        {
            if (_status.Mode == InstallMode.Install)
            {
                _accent = _accentInstall;
                _accent2 = _accentInstall2;
                _badgeText = "УСТАНОВКА";
                _headlineText = "AnixartMet";
                _subtitleText = "Новая установка · " + BuildInfo.DisplayVersion;
                _descText = "На этом компьютере AnixartMet ещё не установлен.\nБудет выполнена чистая установка клиента с поддержкой совместного просмотра, синхронизации и рамок профиля.";
                _actionBtn.Text = "Установить";
            }
            else if (_status.Mode == InstallMode.Update)
            {
                _accent = _accentUpdate;
                _accent2 = _accentUpdate2;
                _badgeText = "ОБНОВЛЕНИЕ";
                _headlineText = "AnixartMet";
                var oldVer = !string.IsNullOrWhiteSpace(_status.InstalledMarker)
                    ? _status.InstalledMarker
                    : (string.IsNullOrWhiteSpace(_status.InstalledVersion) ? "старая версия" : _status.InstalledVersion);
                var oldDisplay = oldVer.Length > 0 && char.IsDigit(oldVer[0]) ? "v" + oldVer : oldVer;
                _subtitleText = oldDisplay + "  →  " + BuildInfo.DisplayVersion;
                _descText = "Найдена установленная версия (" + oldDisplay + ").\nФайлы обновятся до " + BuildInfo.DisplayVersion + " — аккаунт, история, тир-лист и все настройки сохранятся.";
                _actionBtn.Text = "Обновить";
            }
            else
            {
                _accent = _accentReinstall;
                _accent2 = _accentReinstall2;
                _badgeText = "ПЕРЕУСТАНОВКА";
                _headlineText = "AnixartMet";
                _subtitleText = "Уже установлено · " + BuildInfo.DisplayVersion;
                _descText = "Версия " + BuildInfo.DisplayVersion + " уже установлена на этом ПК.\nПереустановка восстановит файлы приложения, сохранив вход, историю и все настройки.";
                _actionBtn.Text = "Переустановить";
            }

            _actionBtn.BaseColor = _accent;
            _actionBtn.HoverColor = _accent2;
            _chkDesktop.AccentColor = _accent;
            _chkLaunch.AccentColor = _accent;
            _progress.ColorStart = _accent;
            _progress.ColorEnd = _accent2;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            // Deep obsidian base gradient
            using (var bg = new LinearGradientBrush(
                new Rectangle(0, 0, Width, Height),
                Color.FromArgb(18, 17, 25),
                Color.FromArgb(11, 11, 15),
                90f))
            {
                g.FillRectangle(bg, 0, 0, Width, Height);
            }

            // Ambient accent glow top-left behind Rei icon
            using (var gp = new GraphicsPath())
            {
                gp.AddEllipse(-90, -100, 390, 290);
                using (var pgb = new PathGradientBrush(gp))
                {
                    pgb.CenterColor = Color.FromArgb(52, _accent.R, _accent.G, _accent.B);
                    pgb.SurroundColors = new[] { Color.FromArgb(0, _accent.R, _accent.G, _accent.B) };
                    g.FillPath(pgb, gp);
                }
            }

            // Subtle secondary violet glow bottom-right
            using (var gp2 = new GraphicsPath())
            {
                gp2.AddEllipse(Width - 220, Height - 190, 320, 260);
                using (var pgb2 = new PathGradientBrush(gp2))
                {
                    pgb2.CenterColor = Color.FromArgb(24, 139, 92, 246);
                    pgb2.SurroundColors = new[] { Color.FromArgb(0, 139, 92, 246) };
                    g.FillPath(pgb2, gp2);
                }
            }

            // Outer delicate border matching rounded window
            using (var borderPath = DrawHelpers.CreateRoundRect(new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 17.5f))
            using (var borderPen = new Pen(Color.FromArgb(30, 255, 255, 255), 1.1f))
            {
                g.DrawPath(borderPen, borderPath);
            }

            // Top thin subtle label
            using (var fTop = new Font("Segoe UI Semibold", 8.2f))
            {
                TextRenderer.DrawText(
                    g,
                    "ANIXARTMET SETUP",
                    fTop,
                    new Rectangle(32, 16, 200, 20),
                    Color.FromArgb(128, 126, 146),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            }

            // Hero icon halo + crisp Rei logo
            var iconRect = new RectangleF(32, 46, 68, 68);
            using (var halo = new GraphicsPath())
            {
                halo.AddEllipse(iconRect.X - 6, iconRect.Y - 6, iconRect.Width + 12, iconRect.Height + 12);
                using (var hb = new PathGradientBrush(halo))
                {
                    hb.CenterColor = Color.FromArgb(62, _accent.R, _accent.G, _accent.B);
                    hb.SurroundColors = new[] { Color.FromArgb(0, _accent.R, _accent.G, _accent.B) };
                    g.FillPath(hb, halo);
                }
            }
            if (_logoImage != null)
            {
                g.DrawImage(_logoImage, iconRect);
            }

            // Mode badge pill
            using (var bf = new Font("Segoe UI", 7.8f, FontStyle.Bold))
            {
                var sz = TextRenderer.MeasureText(_badgeText, bf);
                var badgeRect = new RectangleF(114, 49, sz.Width + 18, 22);
                using (var bp = DrawHelpers.CreateRoundRect(badgeRect, 11f))
                using (var bb = new SolidBrush(Color.FromArgb(40, _accent.R, _accent.G, _accent.B)))
                using (var bpen = new Pen(Color.FromArgb(115, _accent.R, _accent.G, _accent.B), 1f))
                {
                    g.FillPath(bb, bp);
                    g.DrawPath(bpen, bp);
                }
                using (var dotB = new SolidBrush(_accent))
                {
                    g.FillEllipse(dotB, badgeRect.X + 8, badgeRect.Y + 7.5f, 6.5f, 6.5f);
                }
                TextRenderer.DrawText(
                    g,
                    _badgeText,
                    bf,
                    new Rectangle((int)badgeRect.X + 16, (int)badgeRect.Y, (int)badgeRect.Width - 18, (int)badgeRect.Height),
                    Color.FromArgb(248, 246, 252),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            }

            // Title + Subtitle
            using (var tf = new Font("Segoe UI", 19f, FontStyle.Bold))
            {
                TextRenderer.DrawText(
                    g,
                    _headlineText,
                    tf,
                    new Rectangle(112, 70, 390, 32),
                    Color.White,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            }
            using (var sf = new Font("Segoe UI Semibold", 9.6f))
            {
                TextRenderer.DrawText(
                    g,
                    _subtitleText,
                    sf,
                    new Rectangle(114, 100, 390, 22),
                    Color.FromArgb(174, 172, 190),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            }

            // Translucent info card
            var cardRect = new RectangleF(32, 134, Width - 64, 114);
            using (var cp = DrawHelpers.CreateRoundRect(cardRect, 14f))
            using (var cb = new SolidBrush(Color.FromArgb(210, 24, 24, 33)))
            using (var cpen = new Pen(Color.FromArgb(24, 255, 255, 255), 1f))
            {
                g.FillPath(cb, cp);
                g.DrawPath(cpen, cp);
            }

            using (var df = new Font("Segoe UI", 9.2f))
            {
                TextRenderer.DrawText(
                    g,
                    _descText,
                    df,
                    new Rectangle((int)cardRect.X + 16, (int)cardRect.Y + 13, (int)cardRect.Width - 32, 56),
                    Color.FromArgb(228, 226, 236),
                    TextFormatFlags.Left | TextFormatFlags.WordBreak);
            }

            // Inner divider + path pill
            var pathPill = new RectangleF(cardRect.X + 14, cardRect.Y + 74, cardRect.Width - 28, 28);
            using (var pp = DrawHelpers.CreateRoundRect(pathPill, 8f))
            using (var pb = new SolidBrush(Color.FromArgb(120, 10, 10, 15)))
            using (var ppen = new Pen(Color.FromArgb(18, 255, 255, 255), 1f))
            {
                g.FillPath(pb, pp);
                g.DrawPath(ppen, pp);
            }
            using (var pf = new Font("Segoe UI", 8.5f))
            {
                TextRenderer.DrawText(
                    g,
                    "Папка:  " + _status.InstallPath,
                    pf,
                    new Rectangle((int)pathPill.X + 10, (int)pathPill.Y, (int)pathPill.Width - 20, (int)pathPill.Height),
                    Color.FromArgb(168, 166, 184),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.PathEllipsis);
            }

            // Running notice if active
            if (_status.IsRunning && !_done && !_working)
            {
                using (var wf = new Font("Segoe UI Semibold", 8.2f))
                {
                    TextRenderer.DrawText(
                        g,
                        "• Запущенный AnixartMet будет закрыт автоматически перед обновлением",
                        wf,
                        new Rectangle(44, 325, Width - 88, 18),
                        Color.FromArgb(255, 206, 102),
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
                }
            }

            // Status & percent row above progress bar
            using (var stf = new Font("Segoe UI", 8.8f))
            {
                TextRenderer.DrawText(
                    g,
                    _statusText,
                    stf,
                    new Rectangle(32, 346, 420, 20),
                    _done ? Color.FromArgb(94, 234, 154) : Color.FromArgb(172, 170, 188),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
            }

            if (_working || _done || _progress.Value > 0)
            {
                using (var pf2 = new Font("Segoe UI Semibold", 8.8f))
                {
                    TextRenderer.DrawText(
                        g,
                        _progress.Value + "%",
                        pf2,
                        new Rectangle(Width - 96, 346, 64, 20),
                        Color.FromArgb(236, 234, 244),
                        TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
                }
            }
        }

        private void SetProgress(string text, int value)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action(() => SetProgress(text, value)));
                return;
            }
            _statusText = text;
            _progress.Value = value;
            Invalidate(new Rectangle(0, 320, Width, 56));
        }

        private async Task RunInstallAsync()
        {
            if (_working) return;
            _working = true;
            _actionBtn.Enabled = false;
            _cancelBtn.Enabled = false;
            _chkDesktop.Enabled = false;
            _chkLaunch.Enabled = false;

            var tempDir = Path.Combine(Path.GetTempPath(), "anixartmet-setup-" + Guid.NewGuid().ToString("N"));
            var temp7zr = Path.Combine(tempDir, "7zr.exe");
            var tempArchive = Path.Combine(tempDir, "payload.7z");
            bool keepDesktop = _chkDesktop.Checked;
            bool launchAfter = _chkLaunch.Checked;

            bool shouldAutoClose = false;
            try
            {
                Directory.CreateDirectory(tempDir);

                if (_status.IsRunning || InstallerCore.GetRunningAniDeskProcesses().Length > 0)
                {
                    SetProgress("Закрываю запущенный AnixartMet...", 10);
                    await Task.Run(() => InstallerCore.WaitForPidAndCloseAniDesk(0, _status.InstallPath));
                }

                SetProgress("Подготовка файлов...", 24);
                await Task.Run(() =>
                {
                    InstallerCore.ExtractResource(BuildInfo.SevenZrResourceName, temp7zr);
                    InstallerCore.ExtractResource(BuildInfo.PayloadResourceName, tempArchive);
                });

                var installRoot = _status.InstallPath;
                var targetAppDir = Path.Combine(installRoot, BuildInfo.AppSubdir);
                var verb = _status.Mode == InstallMode.Install
                    ? "Распаковка AnixartMet..."
                    : (_status.Mode == InstallMode.Update ? "Обновление файлов..." : "Восстановление файлов...");
                SetProgress(verb, 55);
                await Task.Run(() => InstallerCore.ExtractPayloadWithRetry(temp7zr, tempArchive, targetAppDir));

                SetProgress("Применение ярлыков и настроек...", 88);
                await Task.Run(() => InstallerCore.ApplyPostInstall(installRoot, targetAppDir, keepDesktop));

                _done = true;
                SetProgress(
                    _status.Mode == InstallMode.Install
                        ? "Готово! AnixartMet успешно установлен."
                        : "Готово! AnixartMet успешно обновлён.",
                    100);

                _actionBtn.Text = "Закрыть";
                _actionBtn.BaseColor = _accentUpdate;
                _actionBtn.HoverColor = _accentUpdate2;
                _actionBtn.Enabled = true;
                _cancelBtn.Visible = false;
                _progress.ColorStart = _accentUpdate;
                _progress.ColorEnd = _accentUpdate2;

                if (launchAfter)
                {
                    InstallerCore.LaunchAniDesk(installRoot, targetAppDir, null);
                }

                if (_status.Mode == InstallMode.Update)
                {
                    shouldAutoClose = true;
                    await Task.Delay(450);
                }
            }
            catch (Exception ex)
            {
                SetProgress("Ошибка: " + ex.Message, 0);
                MessageBox.Show(this, ex.Message, "Ошибка установки", MessageBoxButtons.OK, MessageBoxIcon.Error);
                _actionBtn.Enabled = true;
                _cancelBtn.Enabled = true;
                _chkDesktop.Enabled = true;
                _chkLaunch.Enabled = true;
            }
            finally
            {
                _working = false;
                try
                {
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch { }
                if (shouldAutoClose && !IsDisposed)
                {
                    Close();
                }
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (_working && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && _logoImage != null)
            {
                _logoImage.Dispose();
                _logoImage = null;
            }
            base.Dispose(disposing);
        }
    }

    internal static class Program
    {
        private static SilentUpdateOptions ParseSilentArgs(string[] args)
        {
            var opts = new SilentUpdateOptions();
            if (args == null) return opts;
            for (int i = 0; i < args.Length; i++)
            {
                var a = args[i];
                if (string.Equals(a, "--silent-update", StringComparison.OrdinalIgnoreCase))
                {
                    opts.Enabled = true;
                }
                else if (string.Equals(a, "--wait-pid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int pid;
                    if (int.TryParse(args[++i], out pid)) opts.WaitPid = pid;
                }
                else if (string.Equals(a, "--target-dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.TargetDir = args[++i];
                }
                else if (string.Equals(a, "--install-root", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.InstallRoot = args[++i];
                }
                else if (string.Equals(a, "--relaunch", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    opts.RelaunchExe = args[++i];
                }
            }
            return opts;
        }

        [STAThread]
        private static int Main(string[] args)
        {
            if (args != null && args.Any(a => string.Equals(a, "--detect", StringComparison.OrdinalIgnoreCase)))
            {
                var status = InstallerCore.Detect();
                Console.WriteLine("MODE=" + status.Mode);
                Console.WriteLine("INSTALLED=" + status.IsInstalled);
                Console.WriteLine("VERSION=" + (status.InstalledVersion ?? ""));
                Console.WriteLine("MARKER=" + (status.InstalledMarker ?? ""));
                Console.WriteLine("PATH=" + (status.InstallPath ?? ""));
                Console.WriteLine("RUNNING=" + status.IsRunning);
                return 0;
            }

            var silentOpts = ParseSilentArgs(args);
            if (silentOpts.Enabled)
            {
                return InstallerCore.RunSilentUpdate(silentOpts);
            }

            try
            {
                NativeMethods.SetProcessDPIAware();
            }
            catch { }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
            return 0;
        }
    }
}
