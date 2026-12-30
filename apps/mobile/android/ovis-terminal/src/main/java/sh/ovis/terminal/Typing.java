package sh.ovis.terminal;

/**
 * What a keyboard writes into a field, as a program reads it: letters, and a backspace for each that goes. What it composes still is held
 * back until it is done with, as Typing.swift does with the last syllable: an Android keyboard says which part that is.
 */
public final class Typing {
    /** What the program has of the field. */
    private String sent = "";
    private String held = "";

    public String held() { return held; }

    /** The field has `text` now, of which the part from `from` on is composed; `from` is its length with none. */
    public String field(String text, int from) {
        // a word of Latin letters is typed as it comes, as programs that complete it ask for: only a syllable waits
        int waits = from < text.length() && composes(text.charAt(text.length() - 1)) ? text.length() - 1 : text.length();
        String now = text.substring(0, waits);
        held = text.substring(waits);
        int same = 0;
        while (same < sent.length() && same < now.length() && sent.charAt(same) == now.charAt(same)) same++;
        if (same > 0 && Character.isHighSurrogate(now.charAt(same - 1))) same--;
        String typed = "\u007f".repeat(sent.codePointCount(same, sent.length())) + now.substring(same);
        sent = now;
        return typed;
    }

    /** A new line: the field is empty. */
    public void begin() { sent = held = ""; }

    private static boolean composes(char letter) { return (letter >= 0x1100 && letter <= 0x11FF) || (letter >= 0x3131 && letter <= 0x318E) || (letter >= 0xAC00 && letter <= 0xD7A3); }
}
