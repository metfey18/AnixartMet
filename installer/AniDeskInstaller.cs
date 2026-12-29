using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("AnixartMet Installer")]
[assembly: AssemblyDescription("Установщик и обновлятор AnixartMet")]
[assembly: AssemblyProduct("AnixartMet")]
[assembly: AssemblyVersion("0.0.1.10")]
[assembly: AssemblyFileVersion("0.0.1.10")]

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
        public const string BuildId = "0.0.1-beta.8-met32";
        public const string DisplayVersion = "0.0.1-beta.8 (AnixartMet r32)";
        public const string PayloadResourceName = "AnixartMetPayload.7z";
        public const string SevenZrResourceName = "7zr.exe";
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

    internal static class NativeMethods
    {
        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();
    }

    internal static class InstallerDetector
    {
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
            catch
            {
                // Ignore registry read issues and fall back to filesystem scan.
            }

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
    }

    internal sealed class RoundedButton : Button
    {
        public int CornerRadius { get; set; }
        public Color BaseColor { get; set; }
        public Color HoverColor { get; set; }
        private bool _hover;

        public RoundedButton()
        {
            CornerRadius = 10;
            BaseColor = Color.FromArgb(204, 46, 86);
            HoverColor = Color.FromArgb(224, 62, 102);
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            ForeColor = Color.White;
            Cursor = Cursors.Hand;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            _hover = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var path = CreateRoundRect(rect, CornerRadius))
            {
                Color fill = !Enabled ? Color.FromArgb(65, 65, 65) : (_hover ? HoverColor : BaseColor);
                using (var brush = new SolidBrush(fill))
                {
                    e.Graphics.FillPath(brush, path);
                }
            }
            TextRenderer.DrawText(
                e.Graphics,
                Text,
                Font,
                ClientRectangle,
                Enabled ? ForeColor : Color.FromArgb(160, 160, 160),
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }

        private static GraphicsPath CreateRoundRect(Rectangle rect, int radius)
        {
            var path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly Color _bg = Color.FromArgb(18, 18, 18);
        private readonly Color _card = Color.FromArgb(26, 25, 25);
        private readonly Color _border = Color.FromArgb(44, 40, 40);
        private readonly Color _text = Color.FromArgb(228, 225, 220);
        private readonly Color _muted = Color.FromArgb(165, 160, 152);
        private readonly Color _accentInstall = Color.FromArgb(204, 46, 86);
        private readonly Color _accentUpdate = Color.FromArgb(82, 182, 40);
        private readonly Color _accentReinstall = Color.FromArgb(223, 150, 14);

        private InstallStatus _status;
        private readonly bool _autoTestMode;
        private Label _badgeLabel;
        private Label _titleLabel;
        private Label _descLabel;
        private Label _pathLabel;
        private Label _runningLabel;
        private CheckBox _chkDesktop;
        private CheckBox _chkLaunch;
        private ProgressBar _progress;
        private Label _statusLabel;
        private RoundedButton _actionBtn;
        private RoundedButton _cancelBtn;
        private bool _working;
        private bool _done;

        public MainForm(bool autoTestMode)
        {
            _autoTestMode = autoTestMode;
            _status = InstallerDetector.Detect();
            BuildUI();
            ApplyStatus();
        }

        private void BuildUI()
        {
            Text = "AnixartMet";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(540, 420);
            BackColor = _bg;
            ForeColor = _text;
            Font = new Font("Segoe UI", 9.5f);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                // Ignore icon extraction errors.
            }

            // Header icon + badge + title
            var iconBox = new PictureBox
            {
                Location = new Point(26, 24),
                Size = new Size(52, 52),
                SizeMode = PictureBoxSizeMode.Zoom
            };
            if (Icon != null) iconBox.Image = Icon.ToBitmap();
            Controls.Add(iconBox);

            _badgeLabel = new Label
            {
                Location = new Point(92, 22),
                AutoSize = true,
                Padding = new Padding(8, 3, 8, 3),
                Font = new Font("Segoe UI", 8f, FontStyle.Bold),
                ForeColor = Color.White
            };
            Controls.Add(_badgeLabel);

            _titleLabel = new Label
            {
                Location = new Point(90, 46),
                Size = new Size(424, 32),
                Font = new Font("Segoe UI", 15f, FontStyle.Bold),
                ForeColor = _text
            };
            Controls.Add(_titleLabel);

            // Info card
            var infoCard = new Panel
            {
                Location = new Point(26, 94),
                Size = new Size(488, 108),
                BackColor = _card
            };
            infoCard.Paint += (s, e) =>
            {
                using (var pen = new Pen(_border, 1))
                {
                    e.Graphics.DrawRectangle(pen, 0, 0, infoCard.Width - 1, infoCard.Height - 1);
                }
            };
            Controls.Add(infoCard);

            _descLabel = new Label
            {
                Location = new Point(16, 14),
                Size = new Size(456, 52),
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = _text
            };
            infoCard.Controls.Add(_descLabel);

            _pathLabel = new Label
            {
                Location = new Point(16, 68),
                Size = new Size(456, 20),
                Font = new Font("Segoe UI", 8.5f),
                ForeColor = _muted
            };
            infoCard.Controls.Add(_pathLabel);

            _runningLabel = new Label
            {
                Location = new Point(26, 210),
                Size = new Size(488, 22),
                Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
                ForeColor = Color.FromArgb(255, 198, 92),
                Visible = false
            };
            Controls.Add(_runningLabel);

            // Options
            _chkDesktop = new CheckBox
            {
                Location = new Point(28, 242),
                Size = new Size(486, 24),
                Checked = true,
                ForeColor = _text,
                Text = "Создать / обновить ярлык на рабочем столе"
            };
            Controls.Add(_chkDesktop);

            _chkLaunch = new CheckBox
            {
                Location = new Point(28, 272),
                Size = new Size(486, 24),
                Checked = true,
                ForeColor = _text,
                Text = "Запустить AnixartMet после завершения"
            };
            Controls.Add(_chkLaunch);

            _statusLabel = new Label
            {
                Location = new Point(26, 328),
                Size = new Size(488, 20),
                Font = new Font("Segoe UI", 8.8f),
                ForeColor = _muted,
                Text = "Готово к запуску."
            };
            Controls.Add(_statusLabel);

            _progress = new ProgressBar
            {
                Location = new Point(26, 350),
                Size = new Size(488, 8),
                Style = ProgressBarStyle.Continuous,
                Minimum = 0,
                Maximum = 100,
                Value = 0
            };
            Controls.Add(_progress);

            _cancelBtn = new RoundedButton
            {
                Location = new Point(262, 370),
                Size = new Size(116, 36),
                Text = "Отмена",
                BaseColor = Color.FromArgb(46, 44, 44),
                HoverColor = Color.FromArgb(62, 60, 60),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
            };
            _cancelBtn.Click += (s, e) => Close();
            Controls.Add(_cancelBtn);

            _actionBtn = new RoundedButton
            {
                Location = new Point(388, 370),
                Size = new Size(126, 36),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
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
        }

        private void ApplyStatus()
        {
            if (_status.Mode == InstallMode.Install)
            {
                _badgeLabel.Text = "УСТАНОВКА";
                _badgeLabel.BackColor = _accentInstall;
                _titleLabel.Text = "Установка AnixartMet";
                _descLabel.Text =
                    "AnixartMet / AniDesk не найден на этом компьютере.\r\n" +
                    "Будет выполнена новая установка версии " + BuildInfo.DisplayVersion + ".";
                _actionBtn.Text = "Установить";
                _actionBtn.BaseColor = _accentInstall;
                _actionBtn.HoverColor = Color.FromArgb(224, 62, 102);
            }
            else if (_status.Mode == InstallMode.Update)
            {
                _badgeLabel.Text = "ОБНОВЛЕНИЕ";
                _badgeLabel.BackColor = _accentUpdate;
                _titleLabel.Text = "Обновление AnixartMet";
                var oldVer = !string.IsNullOrWhiteSpace(_status.InstalledMarker)
                    ? _status.InstalledMarker
                    : (string.IsNullOrWhiteSpace(_status.InstalledVersion) ? "неизвестна" : _status.InstalledVersion);
                _descLabel.Text =
                    "Обнаружена установленная версия: " + oldVer + ".\r\n" +
                    "Будет обновлена до " + BuildInfo.DisplayVersion + ". Аккаунт и настройки сохранятся.";
                _actionBtn.Text = "Обновить";
                _actionBtn.BaseColor = _accentUpdate;
                _actionBtn.HoverColor = Color.FromArgb(98, 200, 56);
            }
            else
            {
                _badgeLabel.Text = "ПЕРЕУСТАНОВКА";
                _badgeLabel.BackColor = _accentReinstall;
                _titleLabel.Text = "Переустановка AnixartMet";
                _descLabel.Text =
                    "Версия " + BuildInfo.DisplayVersion + " уже установлена.\r\n" +
                    "Можно переустановить её с сохранением аккаунта, истории и настроек.";
                _actionBtn.Text = "Переустановить";
                _actionBtn.BaseColor = _accentReinstall;
                _actionBtn.HoverColor = Color.FromArgb(238, 168, 34);
            }

            _pathLabel.Text = "Папка: " + _status.InstallPath;
            if (_status.IsRunning)
            {
                _runningLabel.Visible = true;
                _runningLabel.Text = "⚠ Приложение сейчас запущено — оно будет закрыто автоматически.";
            }
            else
            {
                _runningLabel.Visible = false;
            }
        }

        private void SetProgress(string text, int value)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action(() => SetProgress(text, value)));
                return;
            }
            _statusLabel.Text = text;
            _progress.Value = Math.Max(0, Math.Min(100, value));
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

            try
            {
                Directory.CreateDirectory(tempDir);

                if (_status.IsRunning || InstallerDetector.GetRunningAniDeskProcesses().Length > 0)
                {
                    SetProgress("Закрываю запущенный AnixartMet...", 10);
                    await Task.Run(() => CloseRunningAniDesk());
                }

                SetProgress("Подготовка распаковщика...", 22);
                await Task.Run(() =>
                {
                    ExtractResource(BuildInfo.SevenZrResourceName, temp7zr);
                    ExtractResource(BuildInfo.PayloadResourceName, tempArchive);
                });

                var installRoot = _status.InstallPath;
                var targetAppDir = Path.Combine(installRoot, BuildInfo.AppSubdir);
                var verb = _status.Mode == InstallMode.Install ? "Установка" : (_status.Mode == InstallMode.Update ? "Обновление" : "Переустановка");
                SetProgress(verb + " файлов AnixartMet...", 50);
                await Task.Run(() =>
                {
                    Directory.CreateDirectory(targetAppDir);
                    int exitCode = RunProcessWait(temp7zr, "x -y -o\"" + targetAppDir + "\" \"" + tempArchive + "\"");
                    if (exitCode != 0)
                    {
                        throw new InvalidOperationException("Ошибка распаковки архива (код " + exitCode + ").");
                    }
                });

                SetProgress("Применение настроек...", 85);
                await Task.Run(() => ApplyPostInstall(installRoot, targetAppDir, keepDesktop));

                SetProgress("Готово! " + (_status.Mode == InstallMode.Install ? "AnixartMet установлен." : "AnixartMet обновлён."), 100);
                _done = true;
                _actionBtn.Text = "Закрыть";
                _actionBtn.BaseColor = _accentUpdate;
                _actionBtn.HoverColor = Color.FromArgb(98, 200, 56);
                _actionBtn.Enabled = true;
                _cancelBtn.Visible = false;

                if (launchAfter)
                {
                    LaunchAniDesk(installRoot, targetAppDir);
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
                catch
                {
                    // Ignore temp cleanup failure.
                }
            }
        }

        private static void CloseRunningAniDesk()
        {
            var procs = InstallerDetector.GetRunningAniDeskProcesses();
            foreach (var p in procs)
            {
                try
                {
                    p.CloseMainWindow();
                }
                catch { }
            }
            System.Threading.Thread.Sleep(1200);
            foreach (var p in InstallerDetector.GetRunningAniDeskProcesses())
            {
                try
                {
                    p.Kill();
                    p.WaitForExit(3000);
                }
                catch { }
            }
        }

        private static void ExtractResource(string resourceName, string destinationPath)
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

        private static int RunProcessWait(string exePath, string args)
        {
            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                Arguments = args,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using (var proc = Process.Start(psi))
            {
                if (proc == null) return -1;
                proc.WaitForExit();
                return proc.ExitCode;
            }
        }

        private void ApplyPostInstall(string installPath, string targetAppDir, bool keepDesktopShortcut)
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
                using (var iconStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("AnixartMet.ico"))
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

            // Create / update Start Menu shortcut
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
            if (keepDesktopShortcut)
            {
                try
                {
                    if (File.Exists(oldShortcut)) File.Delete(oldShortcut);
                    CreateShortcut(newShortcut, launchTarget, installPath, "AnixartMet", iconLocation);
                }
                catch { }
            }
            else
            {
                try
                {
                    if (File.Exists(oldShortcut)) File.Delete(oldShortcut);
                    if (File.Exists(newShortcut)) File.Delete(newShortcut);
                }
                catch { }
            }

            // Refresh Windows Explorer icon cache immediately
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "ie4uinit.exe",
                    Arguments = "-show",
                    UseShellExecute = false,
                    CreateNoWindow = true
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

        private static void LaunchAniDesk(string installPath, string targetAppDir)
        {
            var stubExe = Path.Combine(installPath, "anidesk.exe");
            var realExe = Path.Combine(targetAppDir, "anidesk.exe");
            var target = File.Exists(stubExe) ? stubExe : realExe;
            if (File.Exists(target))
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
                catch { }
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

        public string GetSummaryText()
        {
            return _badgeLabel.Text + " | " + _titleLabel.Text + " | " + _actionBtn.Text + " | " + _descLabel.Text.Replace("\r\n", " ");
        }
    }

    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            if (args != null && args.Any(a => string.Equals(a, "--detect", StringComparison.OrdinalIgnoreCase)))
            {
                var status = InstallerDetector.Detect();
                Console.WriteLine("MODE=" + status.Mode);
                Console.WriteLine("INSTALLED=" + status.IsInstalled);
                Console.WriteLine("VERSION=" + (status.InstalledVersion ?? ""));
                Console.WriteLine("MARKER=" + (status.InstalledMarker ?? ""));
                Console.WriteLine("PATH=" + (status.InstallPath ?? ""));
                Console.WriteLine("RUNNING=" + status.IsRunning);
                return 0;
            }

            try
            {
                NativeMethods.SetProcessDPIAware();
            }
            catch { }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var form = new MainForm(false);
            Application.Run(form);
            return 0;
        }
    }
}
