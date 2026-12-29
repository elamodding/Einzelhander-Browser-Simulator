# Nur fuer app/pruefen.mjs: bedient das Setup wie ein Mensch. Ordner eintragen (ohne Angabe gilt der Vorschlag), Weiter, Rueckfrage bestaetigen, Fertigstellen.
param([string]$Setup, [string]$Folder, [string]$Picture)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class W {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, StringBuilder s);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string s);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  public struct R { public int L, T, Right, B; }
  public static string Class(IntPtr h) { var s = new StringBuilder(200); GetClassName(h, s, 200); return s.ToString(); }
  public static string Text(IntPtr h) { var s = new StringBuilder(2000); SendMessage(h, 0x0D, (IntPtr)2000, s); return s.ToString(); }
  public static List<IntPtr> Windows(uint pid) { var l = new List<IntPtr>(); EnumWindows((h, x) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h) && Class(h) == "#32770") l.Add(h); return true; }, IntPtr.Zero); return l; }
  public static List<IntPtr> Children(IntPtr w) { var l = new List<IntPtr>(); EnumChildWindows(w, (h, x) => { if (IsWindowVisible(h)) l.Add(h); return true; }, IntPtr.Zero); return l; }
}
'@
function Wait-For($what, $test) { for ($i = 0; $i -lt 400; $i++) { $r = & $test; if ($r) { return $r }; Start-Sleep -Milliseconds 300 }; throw "Zu lange gewartet: $what" }
function Press($window) { [void][W]::PostMessage([W]::GetDlgItem($window, 1), 0xF5, [IntPtr]::Zero, [IntPtr]::Zero) }
function Photo($window, $name) {
  [void][W]::SetForegroundWindow($window); Start-Sleep -Milliseconds 700
  $r = New-Object W+R; [void][W]::GetWindowRect($window, [ref]$r)
  $b = New-Object Drawing.Bitmap ($r.Right - $r.L), ($r.B - $r.T); $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size)
  $f = Join-Path $Picture "$name.png"; $b.Save($f); "BILD $name " + [Convert]::ToBase64String([IO.File]::ReadAllBytes($f))
}
$p = Start-Process -FilePath $Setup -PassThru
$main = Wait-For 'Ordnerseite' { [W]::Windows($p.Id) | Where-Object { [W]::Children($_) | Where-Object { [W]::Class($_) -eq 'Edit' } } | Select-Object -First 1 }
$edit = [W]::Children($main) | Where-Object { [W]::Class($_) -eq 'Edit' } | Select-Object -First 1
"Vorschlag: $([W]::Text($edit))"
if ($Folder) { [void][W]::SendMessage($edit, 0x0C, [IntPtr]::Zero, $Folder) }
if ($Picture) { Photo $main 'setup-ordner' }
Press $main
if ($Folder) {
$ask = Wait-For 'Rueckfrage' { [W]::Windows($p.Id) | Where-Object { $_ -ne $main } | Select-Object -First 1 }
if ($Picture) { Photo $ask 'setup-rueckfrage' }
Press $ask
}
$run = Wait-For 'Fertig-Seite' { [W]::Children($main) | Where-Object { [W]::Class($_) -eq 'Button' -and [W]::Text($_) -like 'Einzelhandel-Live starten*' } | Select-Object -First 1 }
if ($Picture) { Photo $main 'setup-fertig' }
[void][W]::SendMessage($run, 0xF1, [IntPtr]::Zero, $null)
Press $main
if (-not $p.WaitForExit(30000)) { throw 'Das Setup endet nicht.' }
exit $p.ExitCode
