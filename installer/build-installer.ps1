param(
    [string]$OutputPath = (Join-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'нейро') 'AnixartMet-Setup.exe')
)

$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
$csc = "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$csFile = Join-Path $PSScriptRoot 'AniDeskInstaller.cs'
$iconFile = Join-Path $projectDir 'icon\icon.ico'
$logoFile = Join-Path $projectDir 'public\assets\icons\anidesk-transparent.png'
$sevenZr = Join-Path $PSScriptRoot '7zr.exe'
$sevenZa64 = Join-Path $PSScriptRoot '7za-x64.exe'
$compressor = if (Test-Path $sevenZa64) { $sevenZa64 } else { $sevenZr }
$packagedDir = Join-Path $projectDir 'out\AniDesk-win32-x64'
$stageDir = Join-Path $PSScriptRoot '_stage'
$payload7z = Join-Path $PSScriptRoot 'payload.7z'

if (-not (Test-Path $csc)) { throw "csc.exe not found: $csc" }
if (-not (Test-Path $sevenZr)) { throw "7zr.exe not found: $sevenZr" }
if (-not (Test-Path $packagedDir)) { throw "Packaged app dir not found: $packagedDir. Run npm run package first." }
if (-not (Test-Path $iconFile)) { throw "Icon not found: $iconFile" }

Write-Host "Staging trimmed app directory..."
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
Copy-Item -Path (Join-Path $packagedDir '*') -Destination $stageDir -Recurse -Force

# Keep only Russian and English-US Chromium locales (saves ~47 MB uncompressed)
$localesDir = Join-Path $stageDir 'locales'
if (Test-Path $localesDir) {
    Get-ChildItem -Path $localesDir -File | Where-Object { $_.Name -notin @('ru.pak', 'en-US.pak') } | Remove-Item -Force
}

# Remove large unused license dump and unused CPU-only Vulkan SwiftShader / WER telemetry DLLs
foreach ($unusedFile in @('LICENSES.chromium.html', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll', 'electron_wer.dll')) {
    $targetUnused = Join-Path $stageDir $unusedFile
    if (Test-Path $targetUnused) { Remove-Item -Force $targetUnused }
}

$rawBytes = (Get-ChildItem -Path $stageDir -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host ("Trimmed raw size: {0:N2} MB" -f ($rawBytes / 1MB))

Write-Host "Compressing payload with 7-Zip BCJ + LZMA2 Ultra (solid)..."
if (Test-Path $payload7z) { Remove-Item -Force $payload7z }
Push-Location $stageDir
try {
    if ($compressor -eq $sevenZa64) {
        & $compressor a -t7z -mx=9 -myx=9 -md=384m -mfb=273 -ms=on -mmt=2 $payload7z '*' | Out-Host
    } else {
        & $compressor a -t7z -m0=lzma2 -mx=9 -mfb=273 -md=64m -ms=on -mmt=2 $payload7z '*' | Out-Host
    }
    if ($LASTEXITCODE -ne 0) { throw "7-Zip compression failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

Write-Host "Verifying archive integrity with embedded 32-bit 7zr.exe..."
& $sevenZr t $payload7z | Out-Host
if ($LASTEXITCODE -ne 0) { throw "32-bit 7zr.exe failed to verify payload.7z (exit code $LASTEXITCODE)" }

$p7zItem = Get-Item $payload7z
Write-Host ("Compressed payload.7z: {0:N2} MB" -f ($p7zItem.Length / 1MB))

$outputDir = Split-Path -Parent $OutputPath
if ($outputDir -and -not (Test-Path $outputDir)) { New-Item -ItemType Directory -Force -Path $outputDir | Out-Null }

Write-Host "Compiling compressed AnixartMet smart installer..."
& $csc `
    /nologo `
    /target:winexe `
    /platform:x64 `
    /optimize+ `
    /utf8output `
    /codepage:65001 `
    "/win32icon:$iconFile" `
    "/resource:$sevenZr,7zr.exe" `
    "/resource:$iconFile,AnixartMet.ico" `
    "/resource:$logoFile,AnixartMetLogo.png" `
    "/resource:$payload7z,AnixartMetPayload.7z" `
    /r:System.dll `
    /r:System.Core.dll `
    /r:System.Drawing.dll `
    /r:System.Windows.Forms.dll `
    /r:System.Web.Extensions.dll `
    /r:Microsoft.CSharp.dll `
    "/out:$OutputPath" `
    $csFile

if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed with exit code $LASTEXITCODE"
}

Remove-Item -Recurse -Force $stageDir -ErrorAction SilentlyContinue
Remove-Item -Force $payload7z -ErrorAction SilentlyContinue

$item = Get-Item $OutputPath
Write-Host ("Built compressed AnixartMet installer: {0} ({1:N2} MB)" -f $item.FullName, ($item.Length / 1MB))
