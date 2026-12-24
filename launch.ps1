# HYPRN-67 v1.0.0 offline launcher (Windows PowerShell 5.1 or later; nothing to install, no administrator rights).
# Serves this folder to this computer only (http://localhost), read-only, and opens the default browser.
param([int]$Port = 8067, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
if (-not (Test-Path -LiteralPath ($root + '05_INTERACTIVE_PROTOTYPE\src\index.html'))) {
  Write-Host 'The website files are not next to this launcher. Extract the whole zip first, then start it from the extracted folder.' -ForegroundColor Yellow; exit 1
}
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.webp' = 'image/webp'; '.jpg' = 'image/jpeg'; '.woff2' = 'font/woff2'; '.glb' = 'model/gltf-binary'; '.txt' = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8' }

$listener = $null
foreach ($p in $Port..($Port + 20)) {                     # another program may already use the first port
  $l = New-Object Net.HttpListener; $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $Port = $p; break } catch { $l.Close() }
}
if (-not $listener) { Write-Host 'No free local port was found. Close other local servers and try again.' -ForegroundColor Yellow; exit 1 }

$url = "http://localhost:$Port/"
Write-Host "HYPRN-67 is running at $url"
Write-Host 'Keep this window open while you present. Close it to stop.'
if (-not $NoBrowser) { try { Start-Process $url } catch { Write-Host "Open $url in Chrome or Edge." } }

try {
  while ($listener.IsListening) {
    $wait = $listener.BeginGetContext($null, $null)
    while (-not $wait.AsyncWaitHandle.WaitOne(250)) { }    # short waits, so Ctrl+C works
    $c = $listener.EndGetContext($wait); $r = $c.Response
    try {
      $r.Headers['Cache-Control'] = 'no-cache'; $r.Headers['X-Content-Type-Options'] = 'nosniff'
      $path = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/').Replace('/', '\')
      if ($path -eq '' -or $path.EndsWith('\')) { $path += 'index.html' }
      $file = $null
      try { $file = [IO.Path]::GetFullPath($root + $path) } catch { }
      if ($c.Request.HttpMethod -notin 'GET', 'HEAD') { $r.StatusCode = 405 }
      elseif (-not $file -or -not $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($file)) { $r.StatusCode = 404 }
      else {
        $body = [IO.File]::ReadAllBytes($file)
        $type = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]; if (-not $type) { $type = 'application/octet-stream' }
        $r.ContentType = $type; $r.ContentLength64 = $body.Length
        if ($c.Request.HttpMethod -eq 'GET') { $r.OutputStream.Write($body, 0, $body.Length) }
      }
    } catch { }                                            # the browser closed the connection early: carry on
    finally { try { $r.Close() } catch { } }
  }
} finally { $listener.Close() }
