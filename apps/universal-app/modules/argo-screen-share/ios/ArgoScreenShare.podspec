Pod::Spec.new do |s|
  s.name = 'ArgoScreenShare'
  s.version = '1.0.0'
  s.summary = 'Share the iPhone screen with a Session through ScreenCaptureKit on iOS 27 and later'
  s.license = 'MIT'
  s.author = 'Argo'
  s.homepage = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms = { :ios => '18.0' }
  s.source = { git: '' }
  s.static_framework = true
  s.swift_version = '5.9'
  # The simulator SDK has no ScreenCaptureKit. A weak link still fails that link.
  # A conditional OTHER_LDFLAGS replaces the whole list, so the device flag
  # lives in its own setting and the shared list only mentions that setting.
  s.user_target_xcconfig = {
    'OTHER_LDFLAGS' => '$(ARGO_SCREEN_CAPTURE_WEAK)',
    'ARGO_SCREEN_CAPTURE_WEAK[sdk=iphoneos*]' => '-weak_framework ScreenCaptureKit'
  }

  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
