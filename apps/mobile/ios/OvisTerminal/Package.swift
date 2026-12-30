// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "OvisTerminal",
    platforms: [.iOS(.v15), .macOS(.v13)],
    products: [.library(name: "OvisTerminal", targets: ["OvisTerminal"])],
    targets: [
        // The official build of libghostty-vt, by the checksum Ghostty signs (PACKAGING-LIBGHOSTTY.md there). Its name is the one of the framework in it.
        .binaryTarget(
            name: "ghostty-vt",
            url: "https://release.files.ghostty.org/libghostty-vt/1.1.0/ghostty-vt-1.1.0.xcframework.zip",
            checksum: "b5f38b438b152a9814ecb17b97b8303e61a56533613034f4486af4395def236a"),
        .target(name: "OvisTerminal", dependencies: ["ghostty-vt"]),
        .testTarget(name: "OvisTerminalTests", dependencies: ["OvisTerminal"])
    ]
)
