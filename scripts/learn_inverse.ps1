param(
    [string]$Python = "python",
    [ValidateRange(1, 10000)][int]$Epochs = 40,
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
    $splits = @("train", "val", "test")
    $missingMaps = $splits | Where-Object { !(Test-Path -LiteralPath "data/cache/inverse/$_.npz" -PathType Leaf) }
    if ($Rebuild -or $missingMaps -or !(Test-Path -LiteralPath "data/cache/inverse/counts.json")) {
        if (!(Test-Path "models/fusion/best.pt")) {
            & ./scripts/finetune.ps1 -Python $Python
        }
        $missingImages = $splits | Where-Object { !(Test-Path -LiteralPath "data/cache/atlas/${_}_labeled.npz" -PathType Leaf) }
        if ($Rebuild -or $missingImages -or !(Test-Path -LiteralPath "data/cache/atlas/sources.json")) {
            Invoke-TrainingStep "src/atlas_data.py"
        }
        if ($Rebuild -or !(Test-Path "models/atlas/outline.pt")) {
            Invoke-TrainingStep "src/refine.py"
        }
        Invoke-TrainingStep "src/observations.py"
    }
    if ($Rebuild -or !(Test-Path "web/assets/whole-heart.bin") -or !(Test-Path "web/assets/reference-p95.bin") -or !(Test-Path "data/whole/scores.npy")) {
        Invoke-TrainingStep "src/wholeheart.py"
    }
    $options = @("--epochs", "$Epochs")
    if ($WarmStart) { $options += "--resume" }
    Invoke-TrainingStep "src/train_directions.py" $options
} finally {
    $env:PYTHONPATH = $oldPath
    Pop-Location
}
