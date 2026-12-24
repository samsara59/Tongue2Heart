param(
    [string]$Python = "python",
    [ValidateRange(1, 10000)][int]$Epochs = 45,
    [switch]$Rebuild,
    [switch]$WarmStart
)
$ErrorActionPreference = "Stop"
Push-Location (Resolve-Path "$PSScriptRoot/..")
$oldPath = $env:PYTHONPATH
function Invoke-TrainingStep([string]$File, [string[]]$Options) {
    & $Python -u $File @Options
    if ($LASTEXITCODE) { throw "Failed running $File" }
}
try {
    if (Test-Path ".work/deps/onnx") { $env:PYTHONPATH = (Resolve-Path ".work/deps").Path }
    if (!(Test-Path "models/fusion/best.pt")) {
        & ./scripts/finetune.ps1 -Python $Python
    }
    if ($Rebuild -or !(Test-Path "models/atlas/sources.json")) {
        Invoke-TrainingStep "src/atlas_data.py"
        $Rebuild = $true
    }
    if ($Rebuild -or !(Test-Path "models/atlas/outline.pt")) {
        Invoke-TrainingStep "src/refine.py"
        $Rebuild = $true
    }
    if ($Rebuild -or !(Test-Path "models/inverse/counts.json")) {
        Invoke-TrainingStep "src/observations.py"
    }
    if (!(Test-Path "web/assets/ventricles.bin")) {
        Invoke-TrainingStep "src/ventricles.py"
    }
    $options = @("--epochs", "$Epochs")
    if ($WarmStart) { $options += "--resume" }
    Invoke-TrainingStep "src/inverse.py" $options
    Invoke-TrainingStep "src/audit.py"
    Invoke-TrainingStep "src/condition.py"
} finally {
    $env:PYTHONPATH = $oldPath
    Pop-Location
}
