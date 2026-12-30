package sh.ovis.terminal;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The fields are what Gboard on Android 16 wrote, letter by letter; TypingTests.swift holds the iPhone's to the same words. */
public class TypingTest {
    private static String typed(boolean done, String... fields) {
        Typing typing = new Typing();
        StringBuilder all = new StringBuilder();
        for (String field : fields) all.append(typing.field(field, 0));
        if (done) all.append(typing.field(fields[fields.length - 1], fields[fields.length - 1].length()));
        return all.toString();
    }

    @Test public void aSyllableGoesOnceItIsWhole() {
        assertEquals("한글", typed(true, "ㅎ", "하", "한", "한ㄱ", "한그", "한글"));
        assertEquals("한", typed(false, "ㅎ", "하", "한", "한ㄱ", "한그", "한글"));
    }

    @Test public void aConsonantMovesOnToTheNextSyllable() {
        assertEquals("값이가가", typed(true, "ㄱ", "가", "갑", "값", "값ㅇ", "값이", "값익", "값이가", "값이각", "값이가가"));
        assertEquals("갑시", typed(true, "ㄱ", "가", "갑", "값", "갑시"));
    }

    @Test public void aBackspaceInASyllableIsNoneForTheProgram() {
        assertEquals("한그", typed(true, "ㅎ", "하", "한", "한ㄱ", "한그", "한글", "한그"));
        assertEquals("한\u007f", typed(true, "한", "한글", "한", ""));
    }

    @Test public void aWordThatTheKeyboardMendsIsTypedAnew() { assertEquals("teh\u007f\u007fhe ", typed(true, "t", "te", "teh", "the ")); }

    @Test public void anEmojiGoesWithOneBackspace() { assertEquals("a😀\u007f", typed(true, "a", "a😀", "a")); }
}
