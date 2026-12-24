param(
    [string]$Python = "python",
    [int]$Epochs = 10,
    [int]$Batch = 48,
    [switch]$Rebuild,
    [switch]$WarmStart
)
$ErrorActionPreference = "Stop"
Push-Location (Resolve-Path "$PSScriptRoot/..")
try {
    if (Test-Path ".work/deps/onnx") { $env:PYTHONPATH = (Resolve-Path ".work/deps").Path }
    if ($Rebuild -or !(Test-Path "data/processed/data_summary.json")) {
        & $Python -u src/prepare.py
        if ($LASTEXITCODE) { throw "Failed preparing public data" }
    }
    $options = @("--epochs", $Epochs, "--batch", $Batch)
    if ($WarmStart) {
        $options += @("--resume", "models/fusion/best.pt", "--lr", 0.0003)
    } elseif (Test-Path ".work/init.pth") {
        $options += @("--init", ".work/init.pth")
    }
    & $Python -u src/train.py @options
    if ($LASTEXITCODE) { throw "Training failed" }
    & $Python src/export.py
    if ($LASTEXITCODE) { throw "ONNX verification failed" }
} finally { Pop-Location }
