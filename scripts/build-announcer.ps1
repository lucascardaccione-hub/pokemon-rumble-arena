# Genera las frases del narrador con la voz "Microsoft Pablo" de Windows y las masteriza.
# Uso: powershell -File scripts/build-announcer.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
  Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } |
  Select-Object -First 1

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq 'Microsoft Pablo' } | Select-Object -First 1
if (-not $synth.Voice) { throw 'Falta la voz Microsoft Pablo (es-ES) de Windows' }

# Frases cortas y gritadas, como el locutor de un juego de pelea
$lines = @{
  intro_contenders = '¡Prepárense para pelear!'
  intro_boss       = '¡Atención! ¡Un jefe legendario!'
  round_1          = '¡Ronda uno!'
  round_2          = '¡Ronda dos!'
  round_final      = '¡Ronda final!'
  fight            = '¡Peleen!'
  ko               = '¡Nocaut!'
  ko_finish        = '¡Nocaut! ¡Combate terminado!'
  time_up          = '¡Se acabó el tiempo!'
  draw             = '¡Empate!'
  win_player       = '¡Victoria!'
  win_blue         = '¡Gana el equipo azul!'
  win_red          = '¡Gana el equipo rojo!'
  win_champion     = '¡Tenemos un campeón!'
  win_raid         = '¡Jefe derrotado!'
  lose_match       = '¡Derrota!'
}

$raw = Join-Path $env:TEMP "announcer-raw-$PID"
New-Item -ItemType Directory -Force $raw | Out-Null
foreach ($key in $lines.Keys) {
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='es-ES'><voice name='$($synth.Voice.DisplayName)'><prosody rate='0.92' pitch='+6%' volume='x-loud'>$($lines[$key])</prosody></voice></speak>"
  $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($synth.SynthesizeSsmlToStreamAsync($ssml)))
  $task.Wait()
  $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result)
  $file = [System.IO.File]::Create((Join-Path $raw "$key.wav"))
  $stream.CopyTo($file)
  $file.Close()
}

node (Join-Path $PSScriptRoot 'master-announcer.mjs') $raw (Join-Path $PSScriptRoot '..\assets\announcer')
Remove-Item -Recurse -Force $raw
