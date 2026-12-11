Pod::Spec.new do |s|
  s.name = 'ArgoVoiceGlow'
  s.version = '1.0.0'
  s.summary = 'VoiceGlowKit behind the Composer'
  s.license = { :type => 'MIT', :file => 'VoiceGlowKit/LICENSE' }
  s.author = 'Argo'
  s.homepage = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms = { :ios => '18.0' }
  s.source = { :git => '' }
  s.static_framework = true
  s.swift_version = '5.9'

  s.dependency 'ExpoModulesCore'
  s.dependency 'ArgoConversationLevels'
  s.source_files = '**/*.{swift,metal}'
  s.resource_bundles = { 'VoiceGlowKit' => ['VoiceGlowKit/LICENSE'] }
  s.pod_target_xcconfig = {
    'METAL_LIBRARY_OUTPUT_DIR' => '$(TARGET_BUILD_DIR)/VoiceGlowKit.bundle',
  }
end
