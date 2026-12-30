/// How wide an emoji is, as herdr and herdr-core lay it out: the rule of packages/terminal/ghostty/vt.ts (`GhosttyVt.write`), which
/// the recordings of apps/web/ways hold both to. Mode 2027 joins letters into one cell, and more of them than those two do, so
/// it is on only for a code point that joins an emoji, and off again whatever a program asks for.
struct Joins {
    enum Part { case bytes(Range<Int>), clusters(Bool), keepColumns }
    private enum State { case ground, escape, bracket, privateMode, other, string }
    private var state = State.ground, param = 0, sawClusters = false, sawColumns = false, afterJoiner = false, broken = true

    /// A selector, a skin tone, the mark of a keycap, a tag or a letter of a flag.
    private static func joins(_ point: UInt32) -> Bool {
        switch point {
        case 0x200D, 0xFE0E, 0xFE0F, 0x20E3, 0x1F3FB...0x1F3FF, 0xE0020...0xE007F, 0x1F1E6...0x1F1FF: return true
        default: return false
        }
    }

    /// Says what to do with `bytes`, in turn. A sequence may go on in the next ones.
    mutating func read(_ bytes: UnsafeBufferPointer<UInt8>, _ does: (Part) -> Void) {
        var start = 0, at = 0
        func flush(_ end: Int) { if end > start { does(.bytes(start..<end)) }; start = end }
        while at < bytes.count {
            let byte = bytes[at]
            defer { at += 1 }
            if byte == 0x1B { state = .escape; broken = true; continue }
            if state == .ground {
                if byte < 0x20 { continue }
                if byte < 0x80 { afterJoiner = false; broken = false; continue }
                if byte < 0xC0 { continue }
                if byte < 0xE0 || byte >= 0xF8 { afterJoiner = false; broken = false; continue }
                let length = byte >= 0xF0 ? 4 : 3
                if at + length > bytes.count { continue }
                let rest = (1..<length).reduce(UInt32(byte) & (length == 3 ? 0x0F : 0x07)) { $0 << 6 | UInt32(bytes[at + $1] & 0x3F) }
                // nothing joins across a sequence
                if !broken, Self.joins(rest) || (afterJoiner && Unicode.Scalar(rest)?.properties.isEmoji == true) {
                    flush(at)
                    does(.clusters(true))
                    flush(at + length)
                    does(.clusters(false))
                }
                afterJoiner = rest == 0x200D && !broken
                broken = false
                at += length - 1
                continue
            }
            if state == .string {
                if byte == 0x07 || byte == 0x18 || byte == 0x1A { state = .ground }
                continue
            }
            // a control in the midst of a sequence does not end it, but for the two that cancel it
            if (byte < 0x20 && byte != 0x18 && byte != 0x1A) || byte == 0x7F { continue }
            switch state {
            case .escape: state = byte == 0x5B ? .bracket : [0x5D, 0x50, 0x5F, 0x5E, 0x58].contains(byte) ? .string : .ground
            case .bracket:
                state = byte == 0x3F ? .privateMode : byte >= 0x40 && byte <= 0x7E ? .ground : .other
                (param, sawClusters, sawColumns) = (0, false, false)
            case .other: if byte >= 0x40 && byte <= 0x7E { state = .ground }
            default:
                if byte >= 0x30 && byte <= 0x39 { param = min(param * 10 + Int(byte) - 0x30, 1_000_000); continue }
                sawClusters = sawClusters || param == 2027
                sawColumns = sawColumns || param == 40
                if byte == 0x3B || byte == 0x3A { param = 0; continue }
                if byte == 0x68 || byte == 0x72 {
                    if sawClusters { flush(at + 1); does(.clusters(false)) }
                    // the pane keeps its columns whatever a program asks for
                    if sawColumns { flush(at + 1); does(.keepColumns) }
                }
                state = .ground
            }
        }
        flush(bytes.count)
    }

    mutating func reset() { (afterJoiner, broken) = (false, true) }
}
