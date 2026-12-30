# A lancer une seule fois : met a jour le dossier depuis GitHub a chaque ouverture de session, puis toutes les heures.
$repo = Split-Path -Parent $PSScriptRoot
$git = (Get-Command git -ErrorAction Stop).Source
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless `"$git`" -C `"$repo`" pull --ff-only --quiet"
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "UltraBlocker-MAJ" -Action $action -Trigger $logon,$hourly -Settings $settings -Force -ErrorAction Stop | Out-Null
Write-Host "Mise a jour automatique installee pour $repo"
