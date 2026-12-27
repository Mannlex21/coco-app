# Respaldo de la base de producción (solo lee). Deja roles.sql, schema.sql y data.sql en respaldos\diario\<fecha>
# y conserva los últimos 14. No incluye los archivos subidos (fotos): solo la base.
#   powershell -ExecutionPolicy Bypass -File scripts\respaldo.ps1
# Restaurar en un proyecto nuevo: psql con roles.sql, schema.sql y data.sql, en ese orden.
$ErrorActionPreference = "Continue"  # docker y npx escriben avisos en stderr; se revisa el código de salida
Set-Location (Split-Path $PSScriptRoot)

$root = "respaldos\diario"
$dest = Join-Path $root (Get-Date -Format "yyyy-MM-dd")
New-Item -ItemType Directory -Force $dest | Out-Null
Start-Transcript -Path (Join-Path $root "ultimo.log") -Force | Out-Null

$startedDocker = $false
docker info *> $null
if ($LASTEXITCODE -ne 0) {
	docker desktop start
	$startedDocker = $true
}

$failed = $false
foreach ($part in @(@("roles.sql", "--role-only"), @("schema.sql", ""), @("data.sql", "--data-only --use-copy"))) {
	$file = Join-Path $dest $part[0]
	$flags = @($part[1] -split " " | Where-Object { $_ })
	npx --yes supabase db dump --linked @flags -f "$file.tmp"
	if ($LASTEXITCODE -ne 0 -or -not (Test-Path "$file.tmp") -or (Get-Item "$file.tmp").Length -eq 0) { $failed = $true; break }
	Move-Item -Force "$file.tmp" $file
}
# Un respaldo sin las cuentas no sirve para recuperar nada.
if (-not $failed -and -not (Select-String -Path (Join-Path $dest "data.sql") -Pattern 'COPY "auth"."users"' -Quiet)) { $failed = $true }

if ($startedDocker) { docker desktop stop }

if ($failed) {
	Write-Output "FALLÓ el respaldo del $(Get-Date -Format s). No se borró ninguno anterior."
	Stop-Transcript | Out-Null
	exit 1
}
Get-ChildItem $root -Directory | Where-Object { Test-Path (Join-Path $_.FullName "data.sql") } |
	Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Recurse -Force
Write-Output "Respaldo listo en $dest"
Stop-Transcript | Out-Null
