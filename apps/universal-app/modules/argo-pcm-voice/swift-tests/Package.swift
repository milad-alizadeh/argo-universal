// swift-tools-version:5.9
import PackageDescription

// Runs the iOS PCM path (`../ios/PcmCore.swift`, linked in) on the Mac: `swift test` in this directory.
let package = Package(
  name: "PcmCore",
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "PcmCore"),
    .testTarget(name: "PcmCoreTests", dependencies: ["PcmCore"]),
  ]
)
