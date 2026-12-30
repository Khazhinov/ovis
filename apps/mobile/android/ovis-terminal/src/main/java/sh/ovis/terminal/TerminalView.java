package sh.ovis.terminal;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RenderNode;
import android.graphics.Typeface;
import android.text.InputType;
import android.util.SparseArray;
import android.view.GestureDetector;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.BaseInputConnection;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.widget.OverScroller;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

/** A terminal on an Android phone: libghostty-vt has the screen, each row of it is a drawing the graphics card keeps, and Android scrolls and types. */
public final class TerminalView extends View {
    public Consumer<String> typed = (text) -> {};
    /** A swipe is for the program: so many steps of the wheel, up with a minus. */
    public IntConsumer wheel = (steps) -> {};

    private final Engine engine;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG), box = new Paint();
    private final Typeface plain, bold;
    private final OverScroller fling;
    private final GestureDetector fingers;
    private final SparseArray<RenderNode> rows = new SparseArray<>();
    private final float[] advances = new float[1];
    private float cellWidth, ascent;
    private int cellHeight, drawn;
    private long history;
    private Engine.Look look;
    private boolean anew = true, follows = true;
    /** How far the first row that shows is from the oldest one, in pixels. */
    private float place, rest;
    private Field field;

    public TerminalView(Context context, int columns, int rows, float size, float lineHeight, Typeface plain, Typeface bold) {
        super(context);
        engine = new Engine(columns, rows, 0);
        this.plain = plain;
        this.bold = bold;
        fling = new OverScroller(context);
        fingers = new GestureDetector(context, new Finger());
        setFocusable(true);
        setFocusableInTouchMode(true);
        letters(size, lineHeight);
    }

    /** `size` in pixels. */
    public void letters(float size, float lineHeight) {
        paint.setTypeface(plain);
        paint.setTextSize(size);
        Paint.FontMetrics of = paint.getFontMetrics();
        cellWidth = paint.measureText("W");
        cellHeight = (int) Math.ceil((of.descent - of.ascent) * lineHeight);
        ascent = -of.ascent + (cellHeight - (of.descent - of.ascent)) / 2;
        again();
    }

    public float cellWidth() { return cellWidth; }

    public int cellHeight() { return cellHeight; }

    public int drawn() { return drawn; }

    public String[] text() { return engine.text(); }

    // ── What the PC says ──
    /** A whole screen in place of what is there. */
    public void show(int columns, int rows, long history, boolean kept, byte[] bytes) {
        this.history = history;
        if (!kept) { engine.reset(); follows = true; }
        engine.keep(history);
        engine.resize(columns, rows, Math.round(cellWidth), cellHeight);
        anew = true;
        write(bytes);
    }

    public void write(byte[] bytes) { engine.write(bytes); if (!engine.draws()) postInvalidateOnAnimation(); }

    public void colors(int[] nineteen) { engine.colors(nineteen); setBackgroundColor(nineteen[1]); again(); }

    private void again() { anew = true; postInvalidateOnAnimation(); }

    public void close() { engine.close(); }

    // ── Drawing ──
    private float newest() { return Math.max(0, engine.total() - engine.rows()) * (float) cellHeight; }

    @Override
    public void computeScroll() {
        if (!fling.computeScrollOffset()) return;
        place = fling.getCurrY();
        follows = place >= newest() - 1;
        postInvalidateOnAnimation();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float newest = newest();
        place = follows ? newest : Math.max(0, Math.min(newest, place));
        int first = (int) (place / cellHeight);
        if (follows) engine.showNewest(); else engine.show(first);
        look = engine.look(anew, (y, runs) -> { RenderNode node = rows.get(y); if (node == null) rows.put(y, node = new RenderNode("row")); record(node, runs); });
        anew = false;
        drawn++;
        float up = follows ? 0 : first * (float) cellHeight - place;
        for (int y = -1; y <= engine.rows(); y++) {
            RenderNode node = rows.get(y);
            if (node == null || (y == engine.rows() && up == 0) || y < 0) continue;
            canvas.save();
            canvas.translate(0, y * cellHeight + up);
            canvas.drawRenderNode(node);
            canvas.restore();
        }
        if (look.y() < 0) return;
        String held = field == null ? "" : field.typing.held();
        float x = look.x() * cellWidth, y = look.y() * cellHeight + up;
        if (!held.isEmpty()) {
            box.setColor(look.background());
            canvas.drawRect(x, y, x + 2 * cellWidth, y + cellHeight, box);
            letter(canvas, held, 2, x, y, look.foreground());
            x += 2 * cellWidth;
        }
        box.setColor(look.cursor());
        box.setAlpha(isFocused() ? 150 : 70);
        canvas.drawRect(x, y, x + cellWidth, y + cellHeight, box);
        box.setAlpha(255);
    }

    private void record(RenderNode node, List<Engine.Run> runs) {
        node.setPosition(0, 0, (int) Math.ceil(engine.columns() * cellWidth), cellHeight);
        Canvas canvas = node.beginRecording();
        try {
            float x = 0;
            for (Engine.Run run : runs) {
                int ink = run.foreground() == 0 ? ground(false) : run.foreground(), under = run.background(), flags = run.flags();
                if ((flags & Engine.INVERSE) != 0) { int was = ink; ink = under == 0 ? ground(true) : under; under = was; }
                float width = run.columns() * cellWidth;
                if (under != 0) { box.setColor(under); canvas.drawRect(x, 0, x + width, cellHeight, box); }
                if ((flags & Engine.HIDDEN) == 0) {
                    paint.setTypeface((flags & Engine.BOLD) != 0 ? bold : plain);
                    paint.setTextSkewX((flags & Engine.ITALIC) != 0 ? -0.2f : 0);
                    if ((flags & Engine.FAINT) != 0) ink = (ink & 0xFFFFFF) | 0x8C000000;
                    StringBuilder same = new StringBuilder();
                    float from = x, at = x;
                    for (int i = 0; i < run.letters().length; i++) {
                        String letter = run.letters()[i];
                        // letters as wide as their cells go out together
                        if (letter.length() == 1 && letter.charAt(0) < 0x7F) { same.append(letter); at += cellWidth; continue; }
                        text(canvas, same, from, ink);
                        letter(canvas, letter, run.widths()[i], at, 0, ink);
                        from = at += run.widths()[i] * cellWidth;
                    }
                    text(canvas, same, from, ink);
                    box.setColor(ink);
                    float line = Math.max(1, cellHeight / 16f);
                    if ((flags & Engine.UNDERLINE) != 0) canvas.drawRect(x, cellHeight - 2 * line, x + width, cellHeight - line, box);
                    if ((flags & Engine.STRIKE) != 0) canvas.drawRect(x, cellHeight / 2f, x + width, cellHeight / 2f + line, box);
                }
                x += width;
            }
        } finally { node.endRecording(); }
    }

    private int ground(boolean back) { return look == null ? (back ? 0xFF000000 : 0xFFFFFFFF) : back ? look.background() : look.foreground(); }

    private void text(Canvas canvas, StringBuilder same, float x, int ink) {
        if (same.length() > 0) { paint.setColor(ink); canvas.drawText(same, 0, same.length(), x, ascent, paint); }
        same.setLength(0);
    }

    /** One letter in the middle of its cells, and smaller where it is wider than they are. */
    private void letter(Canvas canvas, String letter, int columns, float x, float y, int ink) {
        if (letter.equals(" ")) return;
        paint.setColor(ink);
        float room = columns * cellWidth, natural = paint.measureText(letter), fit = natural > room + 1 ? room / natural : 1;
        paint.setTextScaleX(fit);
        canvas.drawText(letter, x + Math.max(0, (room - natural * fit) / 2), y + ascent, paint);
        paint.setTextScaleX(1);
    }

    // ── A finger ──
    @Override
    public boolean onTouchEvent(MotionEvent event) { return fingers.onTouchEvent(event) || super.onTouchEvent(event); }

    private final class Finger extends GestureDetector.SimpleOnGestureListener {
        private boolean caught;

        private boolean turns() { return history == 0 || engine.readsMouse(); }

        @Override public boolean onDown(MotionEvent event) { caught = !fling.isFinished(); fling.forceFinished(true); rest = 0; return true; }

        @Override public boolean onSingleTapUp(MotionEvent event) { if (!caught) focus(true); return true; }

        @Override
        public boolean onScroll(MotionEvent from, MotionEvent to, float across, float down) {
            if (turns()) {
                rest += down;
                int step = cellHeight * 3, steps = (int) (rest / step);
                if (steps != 0) { rest -= steps * step; wheel.accept(steps); }
                return true;
            }
            place = Math.max(0, Math.min(newest(), place + down));
            follows = place >= newest() - 1;
            postInvalidateOnAnimation();
            return true;
        }

        @Override
        public boolean onFling(MotionEvent from, MotionEvent to, float across, float down) {
            if (turns()) return true;
            fling.fling(0, (int) place, 0, (int) -down, 0, 0, 0, (int) newest());
            postInvalidateOnAnimation();
            return true;
        }
    }

    // ── A keyboard ──
    public void focus(boolean on) {
        InputMethodManager keyboard = getContext().getSystemService(InputMethodManager.class);
        if (on) { requestFocus(); keyboard.showSoftInput(this, 0); } else { keyboard.hideSoftInputFromWindow(getWindowToken(), 0); clearFocus(); }
    }

    /** What is composed is done with, before something else changes what it would mean. */
    public void commit() { if (field != null) field.done(); }

    private void say(String text) { if (!text.isEmpty()) { follows = true; typed.accept(text); } postInvalidateOnAnimation(); }

    @Override public boolean onCheckIsTextEditor() { return true; }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo info) {
        info.inputType = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;
        info.imeOptions = EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN | EditorInfo.IME_ACTION_NONE;
        return field = new Field();
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (field == null) return super.onKeyDown(code, event);
        if (code == KeyEvent.KEYCODE_ENTER) { field.done(); say("\r"); return true; }
        if (code == KeyEvent.KEYCODE_DEL) { field.deleteSurroundingText(1, 0); return true; }
        int letter = event.getUnicodeChar();
        if (letter == 0) return super.onKeyDown(code, event);
        field.commitText(new String(Character.toChars(letter)), 1);
        return true;
    }

    private final class Field extends BaseInputConnection {
        final Typing typing = new Typing();

        Field() { super(TerminalView.this, true); }

        private boolean told(boolean done) {
            String text = getEditable().toString();
            int from = getComposingSpanStart(getEditable());
            say(typing.field(text, from < 0 ? text.length() : from));
            // nothing of it is needed any more; the keyboard may still ask for a few letters before the cursor
            if (from < 0 && text.length() > 200) { getEditable().clear(); typing.begin(); }
            return done;
        }

        void done() { finishComposingText(); getEditable().clear(); typing.begin(); TerminalView.this.getContext().getSystemService(InputMethodManager.class).restartInput(TerminalView.this); }

        @Override public boolean setComposingText(CharSequence text, int at) { return told(super.setComposingText(text, at)); }

        @Override public boolean setComposingRegion(int from, int to) { return told(super.setComposingRegion(from, to)); }

        @Override public boolean finishComposingText() { return told(super.finishComposingText()); }

        @Override
        public boolean commitText(CharSequence text, int at) {
            if (!text.toString().equals("\n")) return told(super.commitText(text, at));
            done();
            say("\r");
            return true;
        }

        @Override
        public boolean deleteSurroundingText(int before, int after) {
            if (getEditable().length() == 0) { say("\u007f".repeat(before)); return true; }
            return told(super.deleteSurroundingText(before, after));
        }

        @Override
        public boolean sendKeyEvent(KeyEvent event) {
            if (event.getAction() != KeyEvent.ACTION_DOWN) return true;
            return onKeyDown(event.getKeyCode(), event);
        }

        @Override public boolean performEditorAction(int action) { done(); say("\r"); return true; }
    }
}
