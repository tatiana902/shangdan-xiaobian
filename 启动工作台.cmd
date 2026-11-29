@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference='Stop'; $url='http://127.0.0.1:4179';" ^
  "function Ready {try {return (Invoke-RestMethod ($url+'/api/status') -TimeoutSec 3).studio -eq $true} catch {return $false}};" ^
  "if(-not (Ready)) {" ^
  "$node=(Get-Command node.exe -ErrorAction SilentlyContinue).Source; if(-not $node){$node=Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'};" ^
  "if(-not (Test-Path -LiteralPath $node)){throw 'Node.js 22 or newer is required.'};" ^
  "if(-not (Get-Command codex.exe -ErrorAction SilentlyContinue) -and -not $env:STUDIO_CODEX_BIN){$bin=Join-Path $env:LOCALAPPDATA 'OpenAI/Codex/bin'; if(Test-Path -LiteralPath $bin){$cli=Get-ChildItem -LiteralPath $bin -Filter codex.exe -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if($cli){$env:STUDIO_CODEX_BIN=$cli.FullName}}};" ^
  "$arguments=if(Test-Path -LiteralPath '.env'){@('--env-file=.env','server.cjs')}else{@('server.cjs')};" ^
  "$service=Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru;" ^
  "for($i=0;$i -lt 20;$i++){Start-Sleep -Milliseconds 350; if(Ready){break}; if($service.HasExited){throw 'The local studio could not start. Check port 4179.'}};" ^
  "if(-not (Ready)){throw 'The local studio did not start.'}}; Start-Process $url"
if errorlevel 1 pause
