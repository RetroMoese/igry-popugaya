# serve.ps1 - minimal static file server for local PWA testing (http://127.0.0.1:8080/)
# Also accepts POST /__save with JSON {name, dataUrl} to write PNG icons into assets/icons/.
$ErrorActionPreference = 'Stop'
$root = 'D:\testglm2'
$port = 8080
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$port/")
$listener.Start()
Write-Output "Serving $root at http://127.0.0.1:$port/"
$mime = @{
  '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'
  '.css'='text/css; charset=utf-8';   '.json'='application/json; charset=utf-8'
  '.svg'='image/svg+xml';             '.png'='image/png'
  '.mp3'='audio/mpeg';                '.webm'='audio/webm'
  '.ico'='image/x-icon';              '.txt'='text/plain; charset=utf-8'
  '.md'='text/plain; charset=utf-8'
}
function Is-InsideRoot([string]$p) {
  $full = [System.IO.Path]::GetFullPath($p)
  return $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
}
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $req = $ctx.Request; $res = $ctx.Response
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    if ($req.HttpMethod -eq 'POST' -and $path -eq '/__save') {
      $body = (New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)).ReadToEnd()
      $json = ConvertFrom-Json $body
      $name = [System.IO.Path]::GetFileName($json.name)   # strip any path parts
      if ($name -notmatch '^[A-Za-z0-9._-]+$') { $res.StatusCode = 400; $res.OutputStream.Close(); continue }
      $dataUrl = [string]$json.dataUrl
      if ($dataUrl -notmatch '^data:image/(png|svg\+xml);base64,(.+)$') { $res.StatusCode = 400; $res.OutputStream.Close(); continue }
      $bytes = [Convert]::FromBase64String($Matches[2])
      $target = Join-Path $root ("assets\icons\" + $name)
      if (-not (Is-InsideRoot $target)) { $res.StatusCode = 403; $res.OutputStream.Close(); continue }
      [System.IO.File]::WriteAllBytes($target, $bytes)
      $res.StatusCode = 200
      $msg = [System.Text.Encoding]::UTF8.GetBytes("saved $name ($($bytes.Length) bytes)")
      $res.OutputStream.Write($msg, 0, $msg.Length)
      $res.OutputStream.Close()
      continue
    }
    if ($path -eq '/') { $path = '/index.html' }
    $file = Join-Path $root ($path -replace '/', '\')
    if ((Test-Path $file -PathType Leaf) -and (Is-InsideRoot $file)) {
      $ext = [System.IO.Path]::GetExtension($file).ToLower()
      $type = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $res.ContentType = $type
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $res.StatusCode = 404
      $msg = [System.Text.Encoding]::UTF8.GetBytes("404: $path")
      $res.OutputStream.Write($msg, 0, $msg.Length)
    }
    $res.OutputStream.Close()
  } catch {
    try { $ctx.Response.StatusCode = 500; $ctx.Response.OutputStream.Close() } catch {}
  }
}
