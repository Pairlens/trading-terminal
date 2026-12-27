# Desktop helpers for the Windows security check run (see security-check.cjs).
#
#   win.ps1 screenshot <path.png>   whole virtual screen to a PNG
#   win.ps1 windows <process name>  that process's top-level windows as JSON
#   win.ps1 close <window title>    post WM_CLOSE, as the title bar's X does
#   win.ps1 click <x>,<y>           press the mouse there, in physical pixels
param(
  [Parameter(Mandatory = $true)][string]$Action,
  [string]$Arg = ''
)
$ErrorActionPreference = 'Stop'

Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class PairlensWin {
  public delegate bool EnumProc(IntPtr hwnd, IntPtr lparam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc proc, IntPtr lparam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd, out RECT rect);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }

  public static List<IntPtr> TopLevel() {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => { list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }

  public static string Title(IntPtr hwnd) {
    var sb = new StringBuilder(512);
    GetWindowText(hwnd, sb, sb.Capacity);
    return sb.ToString();
  }
}
"@

# Physical pixels everywhere, so the rectangles match the screenshot.
[PairlensWin]::SetProcessDPIAware() | Out-Null

switch ($Action) {
  'screenshot' {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bitmap.Size)
    $bitmap.Save($Arg, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
    Write-Output $Arg
  }
  'windows' {
    $pids = @(Get-Process -Name $Arg -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
    $foreground = [PairlensWin]::GetForegroundWindow()
    $rows = foreach ($hwnd in [PairlensWin]::TopLevel()) {
      $procId = [uint32]0
      [PairlensWin]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null
      if ($pids -notcontains $procId) { continue }
      $rect = New-Object PairlensWin+RECT
      $client = New-Object PairlensWin+RECT
      [PairlensWin]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
      [PairlensWin]::GetClientRect($hwnd, [ref]$client) | Out-Null
      $owner = [PairlensWin]::GetWindow($hwnd, 4)
      [pscustomobject]@{
        hwnd       = $hwnd.ToInt64()
        title      = [PairlensWin]::Title($hwnd)
        visible    = [PairlensWin]::IsWindowVisible($hwnd)
        foreground = ($hwnd -eq $foreground)
        owner      = $owner.ToInt64()
        ownerTitle = if ($owner -ne [IntPtr]::Zero) { [PairlensWin]::Title($owner) } else { '' }
        dpi        = [PairlensWin]::GetDpiForWindow($hwnd)
        rect       = @($rect.Left, $rect.Top, $rect.Right, $rect.Bottom)
        client     = @(($client.Right - $client.Left), ($client.Bottom - $client.Top))
      }
    }
    ConvertTo-Json -InputObject @($rows) -Compress -Depth 4
  }
  'close' {
    $closed = 0
    foreach ($hwnd in [PairlensWin]::TopLevel()) {
      if ([PairlensWin]::Title($hwnd) -eq $Arg -and [PairlensWin]::IsWindowVisible($hwnd)) {
        [PairlensWin]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
        $closed++
      }
    }
    Write-Output $closed
  }
  'click' {
    $x, $y = $Arg -split ',' | ForEach-Object { [int]$_ }
    [PairlensWin]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 200
    [PairlensWin]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 80
    [PairlensWin]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  }
  default { throw "unknown action $Action" }
}
