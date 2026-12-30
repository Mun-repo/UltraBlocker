# Met a jour le dossier de l'extension. Copie hors du dossier par installer-maj-auto.ps1.
param([Parameter(Mandatory)][string]$Dossier, [string]$Url = 'https://github.com/Mun-repo/UltraBlocker/archive/refs/heads/main.zip')
$ErrorActionPreference = 'Stop'
if (Test-Path (Join-Path $Dossier '.git')) { git -C $Dossier pull --ff-only --quiet; exit $LASTEXITCODE }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ub-' + [guid]::NewGuid())
try {
    New-Item -ItemType Directory $tmp | Out-Null
    $zip = Join-Path $tmp 'ub.zip'
    Invoke-WebRequest $Url -OutFile $zip -UseBasicParsing
    Expand-Archive $zip (Join-Path $tmp 'x')
    $src = (Get-ChildItem (Join-Path $tmp 'x') -Directory | Select-Object -First 1).FullName
    $neuf = [version](Get-Content -Raw (Join-Path $src 'manifest.json') | ConvertFrom-Json).version
    $ici = [version](Get-Content -Raw (Join-Path $Dossier 'manifest.json') | ConvertFrom-Json).version
    if ($neuf -gt $ici) {
        # manifest.json en dernier : l'extension se recharge quand son numero change.
        Get-ChildItem $src -Force | Where-Object Name -ne 'manifest.json' | Copy-Item -Destination $Dossier -Recurse -Force
        Copy-Item (Join-Path $src 'manifest.json') $Dossier -Force
    }
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
