import Compression
import XCTest
@testable import OvisTerminal

/// What herdr and herdr-core printed, and what they say the screen shows then: the recordings the web terminal is held to (apps/web/ways/ways.recorded.ts), and its rule.
final class RecordingTests: XCTestCase {
    private static let folder = URL(fileURLWithPath: #filePath).appendingPathComponent("../../../../../../web/ways/recordings").standardizedFileURL

    private func unzip(_ file: URL) throws -> Data {
        // ten bytes of head without a name, as Bun writes it, and eight behind it
        let packed = try Data(contentsOf: file), body = packed.dropFirst(10).dropLast(8), size = packed.suffix(4).reversed().reduce(0) { $0 << 8 | Int($1) }
        XCTAssertEqual(packed[3], 0, "\(file.lastPathComponent) has more in its head")
        var out = Data(count: size)
        let count = out.withUnsafeMutableBytes { to in body.withUnsafeBytes { from in compression_decode_buffer(to.bindMemory(to: UInt8.self).baseAddress!, size, from.bindMemory(to: UInt8.self).baseAddress!, body.count, nil, COMPRESSION_ZLIB) } }
        XCTAssertEqual(count, size)
        return out
    }

    private func trimmed(_ text: String) -> String { var text = Substring(text); while let last = text.last, last.isWhitespace { text.removeLast() }; return String(text) }
    private func lines(_ text: String, _ pictures: Bool) -> [String] { trimmed(text.precomposedStringWithCanonicalMapping).components(separatedBy: "\n").filter { !pictures || !trimmed($0).isEmpty } }
    private func columns(_ text: String) -> Int { let engine = Engine(columns: 1000, rows: 1); engine.write(text); return engine.look()?.look.at?.x ?? 0 }

    private func differ(_ rows: [String], _ said: [String], _ width: Int, joins: Bool, full: Bool) -> [String] {
        var left = rows, wrong: [String] = []
        for line in said.reversed() {
            let said = trimmed(line)
            guard let last = left.popLast() else { if joins && full { break }; wrong.append("(no row) | \(said)"); continue }
            var shown = trimmed(last)
            while joins, shown.utf16.count < said.utf16.count, let above = left.last, !trimmed(above).isEmpty {
                left.removeLast()
                shown = trimmed((said.hasSuffix(above + shown) ? above : above.hasSuffix(" ") ? String(above.dropLast()) : above) + shown)
            }
            let cut = joins && full && left.isEmpty && !shown.isEmpty && said.hasSuffix(shown) && columns(said) - columns(shown) >= width - 1
            if shown != said && !cut { wrong.append("\(shown) | \(said)") }
        }
        return wrong + left.map { "\($0) | (no line)" }
    }

    func testEveryRecordingEndsWithTheScreenItsRuntimeSays() throws {
        let files = try FileManager.default.contentsOfDirectory(at: Self.folder, includingPropertiesForKeys: nil).filter { $0.lastPathComponent.hasSuffix(".json.gz") }
        XCTAssertGreaterThan(files.count, 30)
        for file in files {
            let name = file.lastPathComponent, all = try XCTUnwrap(JSONSerialization.jsonObject(with: unzip(file)) as? [String: Any]), size = all["size"] as! [String: Int]
            let engine = Engine(columns: size["cols"]!, rows: size["rows"]!), herdr1 = name.contains("herdr1"), pictures = name.hasPrefix("pictures")
            for event in all["events"] as! [[Any]] where event[1] as? String == "o" { engine.write(event[2] as! String) }
            let screen = all["screen"] as! String, shown = engine.text()
            let wrong = differ(lines(shown.joined(separator: "\n"), pictures), lines(herdr1 ? screen.replacingOccurrences(of: "हिन्दी", with: "हि  ") : screen, pictures), engine.columns, joins: !herdr1, full: !trimmed(shown.last!).isEmpty)
            XCTAssertEqual(wrong, [], name)
        }
    }

    func testAnEmojiThatComesInTwoWritesIsStillOne() {
        let family = Array("👨‍👩‍👧".utf8), engine = Engine(columns: 20, rows: 1)
        for piece in ["👨", "\u{200D}", "👩", "\u{200D}", "👧", "|"] { engine.write(piece) }
        XCTAssertEqual(engine.text(), [String(decoding: family, as: UTF8.self) + "|" + String(repeating: " ", count: 17)])
    }

    func testAProgramThatAsksForClustersGetsTheWidthsOfTheOthers() {
        let engine = Engine(columns: 10, rows: 1)
        engine.write("\u{1B}[?25;2027hहि|")
        let plain = Engine(columns: 10, rows: 1)
        plain.write("हि|")
        XCTAssertEqual(engine.text(), plain.text())
    }
}
