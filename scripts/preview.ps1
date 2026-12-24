param([string]$Python = 'python', [int]$Port = 8877)
& $Python -m http.server $Port --bind 127.0.0.1 --directory "$PSScriptRoot/../web"
