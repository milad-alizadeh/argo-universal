require 'xcodeproj'
Dir.chdir(File.dirname(__FILE__))
project = Xcodeproj::Project.new('LightboxProbe.xcodeproj')
target = project.new_target(:ui_test_bundle, 'LightboxProbe', :ios, '18.0')
target.source_build_phase.add_file_reference(project.main_group.new_file('LightboxSwipeTests.swift'))
target.build_configurations.each do |config|
  config.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'dev.argo.lightboxprobe'
  config.build_settings['GENERATE_INFOPLIST_FILE'] = 'YES'
  config.build_settings['SWIFT_VERSION'] = '5.0'
end
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.add_test_target(target)
scheme.save_as(project.path, 'LightboxProbe', true)
project.save
