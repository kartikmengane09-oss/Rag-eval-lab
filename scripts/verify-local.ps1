$ErrorActionPreference = 'Stop'

Write-Host 'Installing backend dependencies (creates server/package-lock.json if absent)...' -ForegroundColor Cyan
npm --prefix server install
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }

Write-Host 'Installing frontend dependencies (creates web/package-lock.json if absent)...' -ForegroundColor Cyan
npm --prefix web install
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }

Write-Host 'Running TypeScript checks...' -ForegroundColor Cyan
npm run typecheck
if ($LASTEXITCODE -ne 0) { throw 'TypeScript checks failed.' }

Write-Host 'Running backend tests...' -ForegroundColor Cyan
npm test
if ($LASTEXITCODE -ne 0) { throw 'Backend tests failed.' }

Write-Host 'Building backend and frontend...' -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }

Write-Host 'All local verification steps passed. Commit server/package-lock.json and web/package-lock.json.' -ForegroundColor Green
