// swift-tools-version:5.9
import PackageDescription

// Runs the iOS level path (`../ios/LevelCore.swift`, linked in) on the Mac: `swift test` in this directory.
let package = Package(
  name: "LevelCore",
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "LevelCore"),
    .testTarget(name: "LevelCoreTests", dependencies: ["LevelCore"]),
  ]
)
