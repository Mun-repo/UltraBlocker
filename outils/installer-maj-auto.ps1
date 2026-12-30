# A lancer une seule fois : met a jour l'extension a chaque ouverture de session, puis toutes les heures.
$ErrorActionPreference = 'Stop'
$dossier = Split-Path -Parent $PSScriptRoot
$chez = Join-Path $env:LOCALAPPDATA 'UltraBlocker'
New-Item -ItemType Directory $chez -Force | Out-Null
$script = Join-Path $chez 'maj.ps1'
# Copie fixe : une mise a jour telechargee ne change jamais le script que Windows execute.
Copy-Item (Join-Path $PSScriptRoot 'maj.ps1') $script -Force
Unblock-File $script
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell -NoProfile -ExecutionPolicy Bypass -File `"$script`" -Dossier `"$dossier`""
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "UltraBlocker-MAJ" -Action $action -Trigger $logon,$hourly -Settings $settings -Force | Out-Null
Write-Host "Mise a jour automatique installee pour $dossier"
