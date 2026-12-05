Pod::Spec.new do |s|
  s.name = 'ArgoHeaderScroll'
  s.version = '1.0.0'
  s.summary = 'Register a scroll view with the native navigation header'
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
