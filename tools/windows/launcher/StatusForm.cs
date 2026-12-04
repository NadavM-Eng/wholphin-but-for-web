// The small "Show status" window of WholphinWeb.exe: release, port, running since, restarts, health, log folder.
using System;
using System.Drawing;
using System.Windows.Forms;

namespace WholphinWeb
{
    sealed class StatusForm : Form
    {
        readonly TextBox box;

        public StatusForm(Icon appIcon, Action openLogs, Action refresh)
        {
            Text = "Wholphin Web - status";
            Icon = appIcon;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(620, 300);

            box = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                WordWrap = false,
                ScrollBars = ScrollBars.Both,
                Font = new Font(FontFamily.GenericMonospace, 9f),
                Dock = DockStyle.Fill,
                TabStop = false,
            };
            var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, FlowDirection = FlowDirection.RightToLeft, AutoSize = true, Padding = new Padding(6) };
            var close = new Button { Text = "Close", AutoSize = true, DialogResult = DialogResult.Cancel };
            close.Click += delegate { Close(); };
            var again = new Button { Text = "Refresh", AutoSize = true };
            again.Click += delegate { refresh(); };
            var logs = new Button { Text = "Open log folder", AutoSize = true };
            logs.Click += delegate { openLogs(); };
            buttons.Controls.AddRange(new Control[] { close, again, logs });
            Controls.Add(box);
            Controls.Add(buttons);
            CancelButton = close;
        }

        public void SetText(string text)
        {
            box.Text = text.Replace("\r\n", "\n").Replace("\n", "\r\n");
            box.SelectionLength = 0;
        }
    }
}
