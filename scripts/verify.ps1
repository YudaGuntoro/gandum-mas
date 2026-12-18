param([switch]$MySqlIntegration)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    dotnet test tests/GandumMasOee.Tests/GandumMasOee.Tests.csproj -c Release
    if ($LASTEXITCODE -ne 0) { throw 'Backend tests failed.' }
    Push-Location Frontend
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
        npm test
        if ($LASTEXITCODE -ne 0) { throw 'Frontend contract tests failed.' }
        npm run lint -- --max-warnings 0
        if ($LASTEXITCODE -ne 0) { throw 'Frontend lint failed.' }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
        npm audit --omit=dev
        if ($LASTEXITCODE -ne 0) { throw 'Production dependency audit failed.' }
    } finally { Pop-Location }
    if ($MySqlIntegration) {
        python tests/integration/mysql_smoke.py
        if ($LASTEXITCODE -ne 0) { throw 'Isolated MySQL integration checks failed.' }
    }
} finally { Pop-Location }
