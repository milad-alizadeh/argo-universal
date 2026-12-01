Pod::Spec.new do |s|
  s.name           = 'ArgoConversationLevels'
  s.version        = '1.0.0'
  s.summary        = 'Argo Conversation levels: how loud the microphone and the voice are, read natively'
  s.description    = 'Reads a Conversation peer connection\'s audio levels on a native timer and hands them to a worklet on the UI runtime, so the Band moves without the JavaScript thread.'
  s.license        = 'MIT'
  s.author         = 'Argo'
  s.homepage       = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoModulesWorklets'
  # The peer connection is react-native-webrtc's; `PeerStats.m` reads it through that pod's `WebRTCModule.h`.
  s.dependency 'react-native-webrtc'
  s.dependency 'JitsiWebRTC'

  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,swift}"
  s.swift_version = '5.9'
end
