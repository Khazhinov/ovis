package sh.ovis.terminal;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BiConsumer;

/** libghostty-vt: bytes go in, and what a terminal shows comes out. It draws nothing. All of it is for one thread at a time. */
public final class Engine implements AutoCloseable {
    /** Cells beside each other that look the same. `widths`: the columns of each letter. */
    public record Run(int foreground, int background, int flags, int columns, String[] letters, byte[] widths) {}

    public record Look(boolean whole, int foreground, int background, int cursor, int x, int y) {}

    static final int BOLD = 1, ITALIC = 2, FAINT = 4, INVERSE = 16, HIDDEN = 32, STRIKE = 64, UNDERLINE = 0x700;

    /** Whether this build of the app has it (engine.sh). */
    public static final boolean HERE = here();

    private long handle;
    private int columns, rows;

    public Engine(int columns, int rows, long history) {
        handle = make(this.columns = columns, this.rows = rows);
        keep(handle, history);
    }

    public int columns() { return columns; }

    public int rows() { return rows; }

    public void write(byte[] bytes) { write(handle, bytes); }

    public void write(String text) { write(text.getBytes(StandardCharsets.UTF_8)); }

    public void reset() { reset(handle); }

    public void keep(long history) { keep(handle, history); }

    public void resize(int columns, int rows, int width, int height) { resize(handle, this.columns = columns, this.rows = rows, width, height); }

    public void colors(int[] nineteen) { colors(handle, nineteen); }

    /** All rows, the oldest kept one the first. */
    public int total() { return (int) (place(handle) >>> 32); }

    /** The first row that shows. */
    public int top() { return (int) place(handle); }

    public void show(int top) { show(handle, top); }

    public void showNewest() { show(handle, -1); }

    /** A program reads the mouse: a swipe is for it. */
    public boolean readsMouse() { return readsMouse(handle); }

    /** It draws a frame in several parts, and this one is not done. */
    public boolean draws() { return draws(handle); }

    /** Takes over what shows now, and tells each row that is another one since the last time, or each with `all`: -1 lies over the first. */
    public Look look(boolean all, BiConsumer<Integer, List<Run>> row) {
        byte[] raw = look(handle, all);
        ByteBuffer from = ByteBuffer.wrap(raw).order(ByteOrder.nativeOrder());
        Look look = new Look(from.getInt() != 0, from.getInt(), from.getInt(), from.getInt(), from.getInt(), from.getInt());
        while (from.hasRemaining()) {
            int y = from.getInt(), count = from.getInt();
            List<Run> runs = new ArrayList<>(count);
            for (int i = 0; i < count; i++) {
                int foreground = from.getInt(), background = from.getInt(), flags = from.getInt(), columns = from.getInt(), n = 0;
                String[] letters = new String[columns];
                byte[] widths = new byte[columns];
                for (int column = 0; column < columns; column += widths[n++]) {
                    widths[n] = from.get();
                    int length = from.get() & 0xFF, at = from.position();
                    letters[n] = length == 1 ? ASCII[raw[at] & 0x7F] : new String(raw, at, length, StandardCharsets.UTF_8);
                    from.position(at + length);
                }
                runs.add(new Run(foreground, background, flags, columns, java.util.Arrays.copyOf(letters, n), java.util.Arrays.copyOf(widths, n)));
            }
            row.accept(y, runs);
        }
        return look;
    }

    /** The rows that show, as text. */
    public String[] text() {
        String[] lines = new String[rows];
        look(true, (y, runs) -> { if (y >= 0 && y < rows) { StringBuilder line = new StringBuilder(); for (Run run : runs) for (String letter : run.letters) line.append(letter); lines[y] = line.toString(); } });
        return lines;
    }

    @Override
    public void close() { if (handle != 0) free(handle); handle = 0; }

    private static final String[] ASCII = new String[128];
    static { for (int i = 0; i < 128; i++) ASCII[i] = String.valueOf((char) i); }

    private static boolean here() { try { System.loadLibrary("ovis_terminal"); return true; } catch (UnsatisfiedLinkError none) { return false; } }

    private static native long make(int columns, int rows);
    private static native void free(long handle);
    private static native void write(long handle, byte[] bytes);
    private static native void reset(long handle);
    private static native void keep(long handle, long history);
    private static native void resize(long handle, int columns, int rows, int width, int height);
    private static native void colors(long handle, int[] nineteen);
    private static native long place(long handle);
    private static native void show(long handle, long top);
    private static native boolean readsMouse(long handle);
    private static native boolean draws(long handle);
    private static native byte[] look(long handle, boolean all);
}
