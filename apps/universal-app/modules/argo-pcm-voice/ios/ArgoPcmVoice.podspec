Pod::Spec.new do |s|
  s.name           = 'ArgoPcmVoice'
  s.version        = '1.0.0'
  s.summary        = 'Argo Grok voice audio: the microphone and the voice as PCM16, captured and played natively'
  s.description    = 'Captures the microphone with echo cancellation as 100 ms PCM16 chunks and plays the voice\'s PCM16 for a Grok voice Conversation.'
  s.license        = 'MIT'
  s.author         = 'Argo'
  s.homepage       = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.swift"
  s.swift_version = '5.9'
end
