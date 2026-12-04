Pod::Spec.new do |s|
  s.name = 'ArgoWindowCapture'
  s.version = '1.0.0'
  s.summary = 'Capture the foreground Argo window'
  s.license = 'MIT'
  s.author = 'Argo'
  s.homepage = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms = { :ios => '18.0' }
  s.source = { git: '' }
  s.static_framework = true
  s.swift_version = '5.9'

  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
