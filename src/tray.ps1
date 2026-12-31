# Tray icon and panel for the hidden emulators (Windows). Started by up through src/tray.ts. Saved as UTF-8 WITH BOM: PowerShell 5.1 reads Korean only then.
# $State = what up wrote, $Activity = last command (one line, its mtime is the time). Quits when down removes $State or the emulators are gone.
# -Png <file>: draw the panel into a picture and exit, nothing on the screen.
param([string]$State, [string]$Activity, [string]$Png, [string]$Lang, [string]$Theme)

if (-not $Png) {
  $mutex = New-Object System.Threading.Mutex($false, 'Local\crewdroid-tray')
  if (-not $mutex.WaitOne(0)) { exit }
}

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
# WinForms, not WPF: the same panel in WPF took 131 MB of private memory instead of 102
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Windows.Forms;
public class CrewPanel : Form {
  public CrewPanel() { DoubleBuffered = true; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; KeyPreview = true; Text = "crewdroid"; }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x88; p.ClassStyle |= 0x20000; return p; } } // topmost, not in Alt+Tab, shadow
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); int round = 2; try { DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { } } // Windows 11; square before
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int s);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][CrewPanel]::SetProcessDPIAware()
[System.Windows.Forms.Application]::EnableVisualStyles()

if (-not $Lang) { $Lang = (Get-UICulture).TwoLetterISOLanguageName }
$ko = $Lang -eq 'ko'
$T = if ($ko) { @{
  starting = '에뮬레이터 {0}대 켜는 중'; running = '에뮬레이터 {0}대 실행 중'; some = '에뮬레이터 {1}대 중 {0}대 실행 중'
  last = '마지막 작업'; none = '아직 없음'; sec = '{0}초 전'; min = '{0}분 전'
  auto = '자동 꺼짐'; in = '{0}분 뒤'; soon = '1분 안에'; never = '안 함'
  keep = '{0}분 연장'; stop = '모두 끄기'; stopping = '끄는 중'; failed = '끄지 못함. 다른 작업이 끝난 뒤 다시 누르세요'; off = '꺼짐'
} } else { @{
  starting = 'Emulators starting: {0}'; running = 'Emulators running: {0}'; some = 'Emulators running: {0} of {1}'
  last = 'Last action'; none = 'None yet'; sec = '{0} s ago'; min = '{0} min ago'
  auto = 'Stops by itself'; in = 'in {0} min'; soon = 'within 1 min'; never = 'never'
  keep = 'Keep {0} min'; stop = 'Stop all'; stopping = 'Stopping'; failed = 'Could not stop. Try again when the other task is done'; off = 'stopped'
} }
# the command's name is shown for whatever is missing here
$act = if ($ko) { @{ shot = '화면 캡처'; screen = '화면 읽기'; tap = '누르기'; type = '글자 입력'; swipe = '밀기'; key = '버튼 누르기'; install = '앱 설치'; launch = '앱 실행'; logs = '로그 확인'
  layout = '화면 깨짐 검사'; triage = '오류 분석'; perf = '속도 측정'; net = '네트워크 변경'; env = '기기 상태 변경'; app = '앱 설정'; run = '시나리오 실행'; load = '부하 주기'; fold = '접기'; unfold = '펼치기'; hammer = '동시 접속 시험' } } else { @{} }
$android = @{ 31 = '12'; 32 = '12L'; 33 = '13'; 34 = '14'; 35 = '15'; 36 = '16' }

if (-not $Theme) { $Theme = if ((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme -eq 0) { 'dark' } else { 'light' } }
$c = if ($Theme -eq 'dark') { @{ bg = '#202124'; ink = '#F4F5F6'; line = '#3C4043'; hover = '#33363A'; ok = '#4ADE80'; wait = '#FBBF24' } } else { @{ bg = '#FFFFFF'; ink = '#17191C'; line = '#DADDE1'; hover = '#F0F2F4'; ok = '#15803D'; wait = '#B45309' } }

$script:badge = ''
$script:misses = 0
$script:s = $null
$script:running = @()
$script:panel = $null
$script:hidden = [DateTime]::MinValue
$script:down = $null
$script:failed = $false
$script:rows = @()

function Set-Badge([int]$n, [bool]$ready) {
  $key = "$n $ready"
  if ($key -eq $script:badge) { return }
  $script:badge = $key
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $color = if ($ready) { '#15803D' } else { '#B45309' }
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($color))
  $g.FillEllipse($brush, 0, 0, 31, 31)
  $font = New-Object System.Drawing.Font 'Segoe UI', 19, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'
  $fmt.LineAlignment = 'Center'
  $g.DrawString("$n", $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, 0, 32, 32), $fmt)
  $g.Dispose()
  $icon.Icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}

function Quit {
  Remove-Item -LiteralPath $State, $Activity -ErrorAction SilentlyContinue
  $icon.Visible = $false
  $icon.Dispose()
  if ($script:panel) { $script:panel.Close() }
  [System.Windows.Forms.Application]::Exit()
}

# start-up and drawing pages are not used again for a long time: give them back
function Trim {
  [GC]::Collect()
  $me = Get-Process -Id $PID
  $me.MaxWorkingSet = $me.MinWorkingSet
  $me.MaxWorkingSet = [IntPtr]([int64]1400MB)
}

function Get-Headline {
  $n = @($script:s.devices).Count
  if ($script:s.status -ne 'ready') { return $T.starting -f $n }
  if ($script:running.Count -eq $n) { return $T.running -f $n }
  return $T.some -f $script:running.Count, $n
}

function Get-Last {
  if (-not (Test-Path -LiteralPath $Activity)) { return $T.none }
  $age = [int][Math]::Max(0, ((Get-Date) - (Get-Item -LiteralPath $Activity).LastWriteTime).TotalSeconds)
  $when = if ($age -lt 60) { $T.sec -f $age } else { $T.min -f [Math]::Floor($age / 60) }
  $cmd, $serial = [IO.File]::ReadAllText($Activity).Trim() -split ' ', 2
  $name = if ($act[$cmd]) { $act[$cmd] } else { $cmd }
  return "$name, $when"
}

function Get-Auto {
  if (-not $script:s.idleMinutes) { return $T.never }
  $used = if (Test-Path -LiteralPath $script:s.idleFile) { (Get-Item -LiteralPath $script:s.idleFile).LastWriteTime } else { Get-Date }
  $left = $script:s.idleMinutes - ((Get-Date) - $used).TotalMinutes
  if ($left -le 1) { return $T.soon }
  return $T.in -f [Math]::Min($script:s.idleMinutes, [Math]::Ceiling($left))
}

$dpi = if ($Png) { 192 } else { $g0 = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero); $g0.DpiX; $g0.Dispose() }
function Px([double]$n) { [int][Math]::Round($n * $dpi / 96) }
function Color([string]$k) { [System.Drawing.ColorTranslator]::FromHtml($c[$k]) }
function New-Font([double]$size, [bool]$strong) {
  $name = if ($ko) { 'Malgun Gothic' } elseif ($strong) { 'Segoe UI Semibold' } else { 'Segoe UI' }
  New-Object System.Drawing.Font $name, (Px $size), $(if ($ko -and $strong) { 'Bold' } else { 'Regular' }), 'Pixel'
}
$plain = New-Font 14 $false
$strong = New-Font 14 $true
$title = New-Font 17 $true
$W = 344
$pad = 20

function Write-Text($g, [string]$text, $font, [double]$y, [string]$flags, [double]$h = 24, $x = $pad, $w = ($W - 2 * $pad)) {
  $rect = New-Object System.Drawing.Rectangle (Px $x), (Px $y), (Px $w), (Px $h)
  [System.Windows.Forms.TextRenderer]::DrawText($g, $text, $font, $rect, (Color 'ink'), [System.Windows.Forms.TextFormatFlags]"NoPadding, NoPrefix, $flags")
}

function New-Button([scriptblock]$click) {
  $b = New-Object System.Windows.Forms.Button
  $b.Size = New-Object System.Drawing.Size (Px 148), (Px 36)
  $b.Font = $strong
  $b.Cursor = 'Hand'
  $b.add_Click($click)
  # drawn here for the round corners; still a real button for Tab, Enter and screen readers
  $b.add_Paint({
    param($sender, $e)
    $g = $e.Graphics
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear((Color 'bg'))
    $d = Px 16
    $right = $sender.Width - 2 - $d
    $bottom = $sender.Height - 2 - $d
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddArc(1, 1, $d, $d, 180, 90)
    $path.AddArc($right, 1, $d, $d, 270, 90)
    $path.AddArc($right, $bottom, $d, $d, 0, 90)
    $path.AddArc(1, $bottom, $d, $d, 90, 90)
    $path.CloseFigure()
    $hover = $sender.Enabled -and $sender.ClientRectangle.Contains($sender.PointToClient([System.Windows.Forms.Cursor]::Position))
    $fill = New-Object System.Drawing.SolidBrush (Color $(if ($hover) { 'hover' } else { 'bg' }))
    $focus = $sender.Focused -and $script:keys
    $pen = New-Object System.Drawing.Pen (Color $(if ($focus) { 'ink' } else { 'line' })), $(if ($focus) { Px 2 } else { Px 1 })
    $g.FillPath($fill, $path)
    $g.DrawPath($pen, $path)
    [System.Windows.Forms.TextRenderer]::DrawText($g, $sender.Text, $sender.Font, $sender.ClientRectangle, (Color 'ink'), [System.Windows.Forms.TextFormatFlags]'HorizontalCenter, VerticalCenter')
    $fill.Dispose(); $pen.Dispose(); $path.Dispose()
  })
  $script:panel.Controls.Add($b)
  return $b
}

function New-Panel {
  $w = New-Object CrewPanel
  $script:panel = $w
  $w.BackColor = Color 'bg'
  $script:keep = New-Button { [IO.File]::SetLastWriteTime($script:s.idleFile, (Get-Date)); Show-State }
  $script:stop = New-Button {
    $script:failed = $false
    $script:down = Start-Process -FilePath $script:s.node -ArgumentList "`"$($script:s.bin)`" down" -WindowStyle Hidden -PassThru
    [void]$script:down.Handle # without it ExitCode stays empty
    Show-State
  }
  $w.add_Deactivate({ Hide-Panel })
  $w.add_KeyDown({ param($sender, $e) if ($e.KeyCode -eq 'Escape') { Hide-Panel } elseif ($e.KeyCode -eq 'Tab') { $script:keys = $true } })
  $w.add_Paint({
    param($sender, $e)
    $g = $e.Graphics
    $g.SmoothingMode = 'AntiAlias'
    $dot = New-Object System.Drawing.SolidBrush (Color $(if ($script:s.status -eq 'ready') { 'ok' } else { 'wait' }))
    $g.FillEllipse($dot, (Px $pad), (Px 25), (Px 10), (Px 10))
    $dot.Dispose()
    Write-Text $g (Get-Headline) $title 16 'VerticalCenter, EndEllipsis' 28 ($pad + 20) ($W - 2 * $pad - 20)
    $y = 54
    foreach ($row in $script:rows) {
      if ($row.line) {
        $pen = New-Object System.Drawing.Pen (Color 'line'), (Px 1)
        $g.DrawLine($pen, (Px $pad), (Px ($y + 6)), (Px ($W - $pad)), (Px ($y + 6)))
        $pen.Dispose()
        $y += 16
        continue
      }
      $right = [System.Windows.Forms.TextRenderer]::MeasureText($row.right, $row.rfont).Width * 96 / $dpi
      Write-Text $g $row.left $row.lfont $y 'VerticalCenter, EndEllipsis' 26 $pad ($W - 2 * $pad - $right - 8)
      Write-Text $g $row.right $row.rfont $y 'VerticalCenter, Right' 26
      $y += 26
    }
    if ($script:failed) { Write-Text $g $T.failed $plain ($y + 6) 'WordBreak' 44 }
  })
}

function Hide-Panel {
  $script:peek = $null
  $script:keys = $false
  if ($script:panel -and $script:panel.Visible) { $script:panel.Hide(); $script:hidden = Get-Date; Trim }
}

function Show-State {
  $ready = $script:s.status -eq 'ready'
  $devices = @($script:s.devices)
  $most = 8 # more would not fit a small screen; the headline has the full number
  $script:rows = @($devices | Select-Object -First $most | ForEach-Object {
    $name = if ($_.model) { $_.model -replace ' \(.*$' } else { $_.profile }
    $os = if ($android[[int]$_.api]) { "Android $($android[[int]$_.api])" } elseif ($_.api) { "API $($_.api)" } else { '' }
    if ($ready -and $script:running -notcontains $_.port) { $os = $T.off }
    @{ left = $name; right = $os; lfont = $strong; rfont = $plain }
  })
  if ($devices.Count -gt $most) { $script:rows += @{ left = "+$($devices.Count - $most)"; right = ''; lfont = $strong; rfont = $plain } }
  $script:rows += @{ line = $true }
  $script:rows += @{ left = $T.last; right = Get-Last; lfont = $plain; rfont = $strong }
  $script:rows += @{ left = $T.auto; right = Get-Auto; lfont = $plain; rfont = $strong }
  $y = 54 + 26 * ($script:rows.Count - 1) + 16 + $(if ($script:failed) { 52 } else { 0 }) + 12
  $script:keep.Visible = $ready -and $script:s.idleMinutes
  $script:keep.Text = $T.keep -f $script:s.idleMinutes
  $script:keep.Location = New-Object System.Drawing.Point (Px $pad), (Px $y)
  $script:stop.Visible = $ready
  $script:stop.Text = if ($script:down) { $T.stopping } else { $T.stop }
  $script:stop.Enabled = -not $script:down
  $script:stop.Location = New-Object System.Drawing.Point (Px ($W - $pad - 148)), (Px $y)
  $script:panel.ClientSize = New-Object System.Drawing.Size (Px $W), (Px ($y + $(if ($ready) { 36 + $pad } else { 6 })))
  $a = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $script:panel.Location = New-Object System.Drawing.Point ($a.Right - $script:panel.Width - (Px 12)), ($a.Bottom - $script:panel.Height - (Px 12))
  $script:panel.Invalidate($true)
}

function Read-State {
  $script:s = [IO.File]::ReadAllText($State) | ConvertFrom-Json
  # an emulator's console listens on its port; this costs a fraction of a WMI process query every tick
  $listening = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port)
  $script:running = @(@($script:s.devices.port) | Where-Object { $listening -contains $_ })
}

function Update {
  if (-not (Test-Path -LiteralPath $State)) { Quit; return }
  try { Read-State } catch { return } # mid-write: keep the last one, next tick reads it
  $ready = $script:s.status -eq 'ready'
  if ($ready) {
    $script:misses = if ($script:running.Count) { 0 } else { $script:misses + 1 }
    if ($script:misses -ge 2) { Quit; return }
  } elseif (-not (Get-Process -Id $script:s.pid -ErrorAction SilentlyContinue)) { Quit; return } # up died before it was ready
  Set-Badge $(if ($ready) { $script:running.Count } else { @($script:s.devices).Count }) $ready # ready: only the ones still alive
  $tip = "$(Get-Headline)`n$($T.last): $(Get-Last)"
  $icon.Text = $tip.Substring(0, [Math]::Min(63, $tip.Length))
  if ($script:down -and $script:down.HasExited) { $script:failed = $script:down.ExitCode -ne 0; $script:down = $null }
  if ($ready -and -not $script:greeted) {
    $script:greeted = $true
    $q = 0
    [void][CrewPanel]::SHQueryUserNotificationState([ref]$q)
    if ($q -eq 5) { Show-Panel $false } # 5 = free; not over a game, a presentation or a full-screen video
  }
  elseif ($script:panel -and $script:panel.Visible) { Show-State }
  if ($script:peek -and (Get-Date) -gt $script:peek -and -not $script:panel.Bounds.Contains([System.Windows.Forms.Cursor]::Position)) { Hide-Panel }
  $timer.Interval = if ($script:panel -and $script:panel.Visible) { 1000 } else { 5000 }
}

# $focus = the user clicked the icon: stay until they click elsewhere. Otherwise it is the one greeting per up: 5 s, never takes the focus.
function Show-Panel([bool]$focus) {
  if (-not $script:panel) { New-Panel }
  Show-State
  $script:peek = if ($focus) { $null } else { (Get-Date).AddSeconds(5) }
  $script:panel.Show()
  if ($focus) { $script:panel.Activate() }
  $timer.Interval = 1000
}

if ($Png) {
  Read-State
  $script:running = @($script:s.devices.port)
  New-Panel
  Show-State
  $script:panel.Opacity = 0 # controls draw only once the window exists
  $script:panel.Show()
  $bmp = New-Object System.Drawing.Bitmap $script:panel.Width, $script:panel.Height
  $script:panel.DrawToBitmap($bmp, (New-Object System.Drawing.Rectangle 0, 0, $bmp.Width, $bmp.Height))
  $bmp.Save($Png)
  exit
}

$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.add_MouseUp({
  # a click on the icon first takes the focus away from the open panel and hides it: that click closes, it does not reopen
  if (((Get-Date) - $script:hidden).TotalMilliseconds -gt 300) { Show-Panel $true }
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({ Update })

Update
if ($script:s) {
  $icon.Visible = $true
  $timer.Start()
  Trim
  [System.Windows.Forms.Application]::Run()
}
