# Launch all 3 local services for AI Resume-to-Job Recommendation System (Windows PowerShell)
$root = $PSScriptRoot

Write-Host "Starting Python ML Service (http://127.0.0.1:5001)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\ml-service'; py -3.11 app.py"

Start-Sleep -Seconds 2

Write-Host "Starting Node.js API Gateway (http://127.0.0.1:5000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\server'; node src/index.js"

Start-Sleep -Seconds 2

Write-Host "Starting React Frontend (http://localhost:5173)..." -ForegroundColor Magenta
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"

Write-Host "`nAll 3 local services launched!" -ForegroundColor Yellow
Write-Host "  Frontend : http://localhost:5173"
Write-Host "  Node API : http://127.0.0.1:5000/api/health"
Write-Host "  Python ML: http://127.0.0.1:5001/health"
Write-Host "`nDemo Accounts:"
Write-Host "  Candidate: dayanand@example.com / Demo@123"
Write-Host "  Admin    : admin@example.com / Admin@123"
