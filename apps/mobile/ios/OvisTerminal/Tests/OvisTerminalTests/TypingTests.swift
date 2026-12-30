import XCTest
@testable import OvisTerminal

/// The fields are what the keyboards of the iOS 27 simulator and of Gboard on Android 16 wrote, letter by letter.
final class TypingTests: XCTestCase {
    private func typed(_ fields: [String], done: Bool = true) -> String {
        var typing = Typing(), all = fields.map { typing.field($0) }.joined()
        if done { all += typing.field(fields.last ?? "", done: true) }
        return all
    }
    func testASyllableGoesOnceItIsWhole() {
        XCTAssertEqual(typed(["ㅎ", "하", "한", "한ㄱ", "한그", "한글"]), "한글")
        XCTAssertEqual(typed(["ㅎ", "하", "한", "한ㄱ", "한그", "한글"], done: false), "한")
    }
    func testAConsonantMovesOnToTheNextSyllable() {
        XCTAssertEqual(typed(["ㄱ", "가", "갑", "값", "값ㅇ", "값이", "값익", "값이가", "값이각", "값이가가"]), "값이가가")
        XCTAssertEqual(typed(["ㄱ", "가", "갑", "값", "갑시"]), "갑시")
    }
    func testABackspaceInASyllableIsNoneForTheProgram() {
        XCTAssertEqual(typed(["ㅎ", "하", "한", "한ㄱ", "한그", "한글", "한그"]), "한그")
        XCTAssertEqual(typed(["한", "한글", "한", ""]), "한\u{7F}")
    }
    func testWhatIsHeldIsShown() {
        var typing = Typing()
        _ = typing.field("한그")
        XCTAssertEqual(typing.held, "그")
        XCTAssertEqual(typing.field("한그 "), "그 ")
        XCTAssertEqual(typing.held, "")
    }
    func testAWordThatTheKeyboardMendsIsTypedAnew() { XCTAssertEqual(typed(["t", "te", "teh", "the "]), "teh\u{7F}\u{7F}he ") }
}
