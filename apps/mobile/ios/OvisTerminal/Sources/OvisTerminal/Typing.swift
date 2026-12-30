/// What a keyboard writes into a field, as a program reads it: letters, and a backspace for each that goes. iOS tells no composition
/// of Korean, it writes the syllable anew with each letter, so the last one is held back until another follows or it is done with.
public struct Typing {
    /// What the program has of the field.
    private var sent: [Character] = []
    /// The syllable that may still change.
    public private(set) var held = ""
    public init() {}

    private static func composes(_ letter: Character) -> Bool {
        guard let point = letter.unicodeScalars.first?.value else { return false }
        return (0x1100...0x11FF).contains(point) || (0x3131...0x318E).contains(point) || (0xAC00...0xD7A3).contains(point)
    }

    /// The field has `text` now. `done`: nothing of it changes any more.
    public mutating func field(_ text: String, done: Bool = false) -> String {
        var letters = Array(text)
        held = ""
        if !done, let last = letters.last, Self.composes(last) { held = String(letters.removeLast()) }
        let same = zip(sent, letters).prefix { $0 == $1 }.count
        defer { sent = letters }
        return String(repeating: "\u{7F}", count: sent.count - same) + String(letters[same...])
    }

    /// A new line: the field is empty.
    public mutating func begin() { sent = []; held = "" }
}
