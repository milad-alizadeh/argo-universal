Pod::Spec.new do |s|
  s.name           = 'ArgoSpin'
  s.version        = '1.0.0'
  s.summary        = 'Argo spin: turns what it holds in the render server'
  s.description    = 'A native view that turns its content about its centre with a Core Animation rotation, so a spinning mark costs the App no work per frame.'
  s.license        = 'MIT'
  s.author         = 'Argo'
  s.homepage       = 'https://github.com/milad-alizadeh/argo-universal'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.swift_version = '5.9'
end
