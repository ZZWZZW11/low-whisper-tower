param([ValidatePattern('^E0[1-9]$')][string]$Ending)
$ErrorActionPreference = 'Stop'
# Run from frontend. This is an isolated Vite preview, never the player server.
$env:LWT_CHAPTER = $Ending
@'
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
const id=process.env.LWT_CHAPTER;
const html=await readFile('dist/index.html','utf8');
const tag=html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/);
const {steps}=JSON.parse(await readFile(`test-results/nine-routes/${id}.json`,'utf8'));
const contents=`import {resume} from './tools/resume-live-ui.mjs'; resume(${JSON.stringify({steps})},${JSON.stringify(id)}).catch(e=>console.error(e.message)); import(${JSON.stringify(tag[1])});`;
await build({stdin:{contents,resolveDir:process.cwd(),loader:'js'},bundle:true,format:'esm',platform:'browser',external:['/assets/*'],outfile:`dist/demo-${id}.js`});
await writeFile(`dist/demo-${id}.html`,html.replace(tag[0],`<script type="module" src="/demo-${id}.js"></script>`));
'@ | node --input-type=module
if($LASTEXITCODE) {throw 'Cannot build the on-screen recording driver'}
$processes=Get-CimInstance Win32_Process
$recorder=$processes | Where-Object {$_.Name -eq 'node.exe' -and $_.CommandLine -like '*tools/record-chapters.mjs*'} | Select-Object -First 1
$edge=$processes | Where-Object {$_.ParentProcessId -eq $recorder.ProcessId -and $_.Name -eq 'msedge.exe'} | Select-Object -First 1
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$window=[Windows.Automation.AutomationElement]::FromHandle((Get-Process -Id $edge.ProcessId).MainWindowHandle)
$address=$window.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Edit))
$addressValue=$address.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
if ($addressValue.Current.Value -notmatch '^(?:http://)?127\.0\.0\.1:14891/.*seven') {throw 'Active page is not the isolated demo game'}
$keys=New-Object -ComObject WScript.Shell
if (-not $keys.AppActivate([int]$edge.ProcessId)) {throw 'Demo Edge unavailable'}
$keys.SendKeys('^l')
$addressValue.SetValue("http://127.0.0.1:14891/demo-${Ending}.html?seven")
$keys.SendKeys('{ENTER}')
Start-Sleep -Milliseconds 400
if($address.Current.HasKeyboardFocus -and $addressValue.Current.Value -match '/demo-E0[1-9]\.html\?seven$') {$keys.SendKeys('{ENTER}')}
