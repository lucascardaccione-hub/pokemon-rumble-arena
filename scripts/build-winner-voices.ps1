# Graba "¡<NOMBRE> GANA!" para cada personaje (voz "Microsoft Pablo", enérgica, como el resto del narrador) en assets/announcer/win/<id>.mp3
# Uso: powershell -File scripts/build-winner-voices.ps1 [-Only samid,viale]   (sin -Only, graba los que falten)
# Este archivo se guarda con BOM para que PowerShell 5.1 lea bien los acentos.
param([string[]]$Only)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
[void][Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]

$methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asTask = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$asProgress = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' } | Select-Object -First 1
function Wait-Operation($op, [type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(); $t.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq 'Microsoft Pablo' } | Select-Object -First 1
if (-not $synth.Voice) { throw 'Falta la voz Microsoft Pablo (es-ES) de Windows' }

$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root 'assets\announcer\win'
New-Item -ItemType Directory -Force $out | Out-Null
$work = Join-Path $env:TEMP "winner-voices-$PID"
$raw = Join-Path $work 'raw'
$mastered = Join-Path $work 'master'
New-Item -ItemType Directory -Force $raw, $mastered | Out-Null

# Nombres que la voz en español pronunciaría mal
$say = @{
  gotenks = 'Gotenks'; sasuke = 'Sásuke'; spiderman = 'Espáiderman'; doom = 'Doctor Dum'; ironman = 'Áiron Man'
  tungsahur = 'Tung Tung Tung Sajúr'; nidoran_f = 'Nidoran hembra'; nidoran_m = 'Nidoran macho'; genio = 'Genio'; matt = 'Mat'; josa = 'Yosa'
}

Push-Location $root
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$list = node -e "import('./src/data/pokemon.js').then(m=>console.log(JSON.stringify([...m.ALL_POKEMON_FORMS,...m.EXCLUSIVE_LINES.flatMap(l=>l.stages)].map(f=>[f.id,f.name]))))" | ConvertFrom-Json
Pop-Location

foreach ($item in $list) {
  $id = $item[0]
  if ($Only) { if ($Only -notcontains $id) { continue } } elseif (Test-Path (Join-Path $out "$id.mp3")) { continue }
  $name = if ($say[$id]) { $say[$id] } else { $item[1] -replace '♀', ' hembra' -replace '♂', ' macho' }
  $text = [Security.SecurityElement]::Escape("¡$name gana!")
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='es-ES'><voice name='$($synth.Voice.DisplayName)'><prosody rate='1.12' pitch='+4%' volume='x-loud'>$text</prosody></voice></speak>"
  $result = Wait-Operation ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $file = [IO.File]::Create((Join-Path $raw "$id.wav"))
  [IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($result).CopyTo($file)
  $file.Close()
}

node (Join-Path $PSScriptRoot 'master-announcer.mjs') $raw $mastered | Out-Null

$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3([Windows.Media.MediaProperties.AudioEncodingQuality]::Low)
$profile.Audio.ChannelCount = 1
$profile.Audio.SampleRate = 22050
$profile.Audio.Bitrate = 48000
$folder = Wait-Operation ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync((Resolve-Path $out).Path)) ([Windows.Storage.StorageFolder])
$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder
foreach ($wav in Get-ChildItem $mastered -Filter *.wav) {
  $source = Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($wav.FullName)) ([Windows.Storage.StorageFile])
  $target = Wait-Operation ($folder.CreateFileAsync("$($wav.BaseName).mp3", [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
  $ready = Wait-Operation ($transcoder.PrepareFileTranscodeAsync($source, $target, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $ready.CanTranscode) { throw "No se pudo convertir $($wav.Name): $($ready.FailureReason)" }
  [void]$asProgress.MakeGenericMethod([double]).Invoke($null, @($ready.TranscodeAsync())).Wait()
}
Remove-Item -Recurse -Force $work
$files = Get-ChildItem $out -Filter *.mp3
"voces: $($files.Count) de $($list.Count), $([Math]::Round(($files | Measure-Object Length -Sum).Sum / 1MB, 1)) MB"
