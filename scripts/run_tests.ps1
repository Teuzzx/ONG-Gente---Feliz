# Test runner for backend endpoints
# Wait for /health then run volunteer signup, create payment and confirm it
$tries=0
while($tries -lt 10){
  try{
    $r=Invoke-RestMethod -Uri http://localhost:3000/health -UseBasicParsing -TimeoutSec 2
    if($r.status -eq 'ok'){ Write-Output 'HEALTH_OK'; break }
  } catch{}
  Start-Sleep -Seconds 1
  $tries=$tries+1
}
if($tries -ge 10){ Write-Output 'HEALTH_TIMEOUT'; exit 2 }
Write-Output 'health reached'

try{
  $vol = Invoke-RestMethod -Uri http://localhost:3000/api/volunteer -Method POST -Body (ConvertTo-Json @{name='Teste Vol'; email='voluntario@example.com'; phone='12345678'; area='Comunicação'; motivation='Quero ajudar'; recaptchaToken='test'}) -ContentType 'application/json' -UseBasicParsing
  Write-Output 'VOL_RESPONSE_OK'
  $vol | ConvertTo-Json -Depth 5 | Write-Output
} catch {
  Write-Output 'VOL_ERROR'
  Write-Output $_.Exception.Message
}

Start-Sleep -Seconds 1

try{
  $pay = Invoke-RestMethod -Uri http://localhost:3000/api/payments -Method POST -Body (ConvertTo-Json @{name='Doador Test'; email='doador@example.com'; amount=15}) -ContentType 'application/json' -UseBasicParsing
  Write-Output 'PAY_RESPONSE_OK'
  $pay | ConvertTo-Json -Depth 5 | Write-Output
} catch {
  Write-Output 'PAY_ERROR'
  Write-Output $_.Exception.Message
}

Start-Sleep -Seconds 1

try{
  if($pay -and $pay.paymentId){
    $confirm = Invoke-RestMethod -Uri ("http://localhost:3000/api/payments/$($pay.paymentId)/confirm") -Method POST -ContentType 'application/json' -UseBasicParsing
    Write-Output 'CONFIRM_RESPONSE_OK'
    $confirm | ConvertTo-Json -Depth 5 | Write-Output
  } else {
    Write-Output 'NO_PAYMENT_CREATED'
  }
} catch {
  Write-Output 'CONFIRM_ERROR'
  Write-Output $_.Exception.Message
}

Start-Sleep -Seconds 1

try{
  Write-Output 'DATA_JSON:'
  Get-Content -Raw -Path .\data.json | Write-Output
} catch {
  Write-Output 'READ_DATA_ERROR'
  Write-Output $_.Exception.Message
}
