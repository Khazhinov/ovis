// libghostty-vt for sh.ovis.terminal.Engine: bytes go in, and the rows that changed come out.
#include <jni.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <ghostty/vt.h>

typedef struct {
  GhosttyTerminal terminal; GhosttyRenderState state; GhosttyRenderStateRowIterator rows; GhosttyRenderStateRowCells cells;
  // how wide an emoji is (Joins.swift, vt.ts): where in a sequence the output is, and what was before
  enum { GROUND, ESCAPE, BRACKET, PRIVATE, OTHER, STRING } in;
  int param; bool clusters, columns, joiner, broken;
  uint8_t *out; size_t room, used;
} Terminal;

static void mode(Terminal *t, uint16_t number, bool on) { GhosttyTerminalModeConfig config = { ghostty_mode_new(number, false), on }; ghostty_terminal_set(t->terminal, GHOSTTY_TERMINAL_OPT_MODE, &config); }

static bool joins(uint32_t c) { return c == 0x200D || c == 0xFE0E || c == 0xFE0F || c == 0x20E3 || (c >= 0x1F3FB && c <= 0x1F3FF) || (c >= 0xE0020 && c <= 0xE007F) || (c >= 0x1F1E6 && c <= 0x1F1FF); }
/** What stands behind a joiner in an emoji: a sign from the old blocks of them, or from the planes made for them. */
static bool pictures(uint32_t c) { return (c >= 0x1F000 && c <= 0x1FAFF) || (c >= 0x2190 && c <= 0x2BFF) || c == 0x3030 || c == 0x303D || c == 0x3297 || c == 0x3299; }

static void put(Terminal *t, const uint8_t *bytes, size_t count) {
  size_t start = 0;
#define FLUSH(end) do { size_t e_ = (end); if (e_ > start) ghostty_terminal_vt_write(t->terminal, bytes + start, e_ - start); start = e_; } while (0)
  for (size_t at = 0; at < count; at++) {
    uint8_t b = bytes[at];
    if (b == 0x1B) { t->in = ESCAPE; t->broken = true; continue; }
    if (t->in == GROUND) {
      if (b < 0x20) continue;
      if (b < 0x80) { t->joiner = t->broken = false; continue; }
      if (b < 0xC0) continue;
      if (b < 0xE0 || b >= 0xF8) { t->joiner = t->broken = false; continue; }
      size_t length = b >= 0xF0 ? 4 : 3;
      if (at + length > count) continue;
      uint32_t c = b & (length == 3 ? 0x0F : 0x07);
      for (size_t i = 1; i < length; i++) c = c << 6 | (bytes[at + i] & 0x3F);
      if (!t->broken && (joins(c) || (t->joiner && pictures(c)))) { FLUSH(at); mode(t, 2027, true); FLUSH(at + length); mode(t, 2027, false); }
      t->joiner = c == 0x200D && !t->broken;
      t->broken = false;
      at += length - 1;
      continue;
    }
    if (t->in == STRING) { if (b == 0x07 || b == 0x18 || b == 0x1A) t->in = GROUND; continue; }
    if ((b < 0x20 && b != 0x18 && b != 0x1A) || b == 0x7F) continue;
    switch (t->in) {
      case ESCAPE: t->in = b == '[' ? BRACKET : b == ']' || b == 'P' || b == '_' || b == '^' || b == 'X' ? STRING : GROUND; continue;
      case BRACKET: t->in = b == '?' ? PRIVATE : b >= 0x40 && b <= 0x7E ? GROUND : OTHER; t->param = 0; t->clusters = t->columns = false; continue;
      case OTHER: if (b >= 0x40 && b <= 0x7E) t->in = GROUND; continue;
      default: break;
    }
    if (b >= '0' && b <= '9') { t->param = t->param * 10 + b - '0'; if (t->param > 1000000) t->param = 1000000; continue; }
    t->clusters |= t->param == 2027;
    t->columns |= t->param == 40;
    if (b == ';' || b == ':') { t->param = 0; continue; }
    if (b == 'h' || b == 'r') { if (t->clusters) { FLUSH(at + 1); mode(t, 2027, false); } if (t->columns) { FLUSH(at + 1); mode(t, 40, false); } }
    t->in = GROUND;
  }
  FLUSH(count);
#undef FLUSH
}

#define NATIVE(type, name) JNIEXPORT type JNICALL Java_sh_ovis_terminal_Engine_##name
#define T ((Terminal *)handle)

NATIVE(jlong, make)(JNIEnv *env, jclass type, jint columns, jint rows) {
  Terminal *t = calloc(1, sizeof *t);
  GhosttyRenderStateOverscan more = { 1, 1 };
  if (!t || ghostty_terminal_new(NULL, &t->terminal, (uint16_t)columns, (uint16_t)rows) || ghostty_render_state_new(NULL, &t->state) || ghostty_render_state_row_iterator_new(NULL, &t->rows) || ghostty_render_state_row_cells_new(NULL, &t->cells)) abort();
  t->broken = true;
  ghostty_render_state_set(t->state, GHOSTTY_RENDER_STATE_OPT_OVERSCAN, &more);
  return (jlong)t;
}
NATIVE(void, free)(JNIEnv *env, jclass type, jlong handle) {
  ghostty_render_state_row_cells_free(T->cells); ghostty_render_state_row_iterator_free(T->rows); ghostty_render_state_free(T->state); ghostty_terminal_free(T->terminal);
  free(T->out); free(T);
}
NATIVE(void, write)(JNIEnv *env, jclass type, jlong handle, jbyteArray data) {
  jsize count = (*env)->GetArrayLength(env, data);
  jbyte *bytes = (*env)->GetPrimitiveArrayCritical(env, data, NULL);
  if (!bytes) return;
  put(T, (const uint8_t *)bytes, (size_t)count);
  (*env)->ReleasePrimitiveArrayCritical(env, data, bytes, JNI_ABORT);
}
NATIVE(void, reset)(JNIEnv *env, jclass type, jlong handle) { ghostty_terminal_reset(T->terminal); T->joiner = false; T->broken = true; }
NATIVE(void, keep)(JNIEnv *env, jclass type, jlong handle, jlong history) { size_t bytes = (size_t)history; ghostty_terminal_set(T->terminal, GHOSTTY_TERMINAL_OPT_SCROLLBACK_MAX_BYTES, &bytes); }
NATIVE(void, resize)(JNIEnv *env, jclass type, jlong handle, jint columns, jint rows, jint width, jint height) { ghostty_terminal_resize(T->terminal, (uint16_t)columns, (uint16_t)rows, (uint32_t)width, (uint32_t)height); }
NATIVE(jlong, place)(JNIEnv *env, jclass type, jlong handle) { GhosttyTerminalScrollbar bar = {0}; ghostty_terminal_get(T->terminal, GHOSTTY_TERMINAL_DATA_SCROLLBAR, &bar); return (jlong)(bar.total << 32 | (bar.offset & 0xFFFFFFFF)); }
/** `top`: the first row to show, from the oldest one; -1 for the newest ones. */
NATIVE(void, show)(JNIEnv *env, jclass type, jlong handle, jlong top) {
  GhosttyTerminalScrollViewport to = { .tag = top < 0 ? GHOSTTY_TERMINAL_SCROLL_VIEWPORT_BOTTOM : GHOSTTY_TERMINAL_SCROLL_VIEWPORT_ROW };
  if (top >= 0) to.value.row = (size_t)top;
  ghostty_terminal_scroll_viewport(T->terminal, to);
}
NATIVE(jboolean, readsMouse)(JNIEnv *env, jclass type, jlong handle) { bool on = false; ghostty_terminal_get(T->terminal, GHOSTTY_TERMINAL_DATA_MOUSE_TRACKING, &on); return on; }
NATIVE(jboolean, draws)(JNIEnv *env, jclass type, jlong handle) { GhosttyTerminalModeConfig config = { ghostty_mode_new(2026, false), false }; ghostty_terminal_get(T->terminal, GHOSTTY_TERMINAL_DATA_MODE, &config); return config.value; }
static GhosttyColorRgb of(jint c) { return (GhosttyColorRgb){ (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c }; }
/** The foreground, the background, the cursor and the first sixteen. */
NATIVE(void, colors)(JNIEnv *env, jclass type, jlong handle, jintArray given) {
  jint c[19]; GhosttyColorRgb one, palette[256];
  (*env)->GetIntArrayRegion(env, given, 0, 19, c);
  one = of(c[0]); ghostty_terminal_set(T->terminal, GHOSTTY_TERMINAL_OPT_COLOR_FOREGROUND, &one);
  one = of(c[1]); ghostty_terminal_set(T->terminal, GHOSTTY_TERMINAL_OPT_COLOR_BACKGROUND, &one);
  one = of(c[2]); ghostty_terminal_set(T->terminal, GHOSTTY_TERMINAL_OPT_COLOR_CURSOR, &one);
  ghostty_render_state_update(T->state, T->terminal); ghostty_render_state_get(T->state, GHOSTTY_RENDER_STATE_DATA_COLOR_PALETTE, palette);
  for (int i = 0; i < 16; i++) palette[i] = of(c[3 + i]);
  ghostty_terminal_set(T->terminal, GHOSTTY_TERMINAL_OPT_COLOR_PALETTE, palette);
}

static uint8_t *need(Terminal *t, size_t more) { if (t->used + more > t->room) { t->room = (t->used + more) * 2; t->out = realloc(t->out, t->room); if (!t->out) abort(); } return t->out + t->used; }
static void word(Terminal *t, int32_t value) { memcpy(need(t, 4), &value, 4); t->used += 4; }
static int32_t rgb(GhosttyColorRgb c) { return (int32_t)(0xFF000000u | (uint32_t)c.r << 16 | (uint32_t)c.g << 8 | c.b); }
/**
 * What shows now: whether all of it is new, the foreground, the background, the cursor's colour and place (-1 with none). Then each row that
 * changed, or each with `all`: its place, and for each run of cells of one look the foreground and the background (0: none), its flags, how
 * many columns it has, and its text, a byte for the columns of each letter and one for its length before it.
 */
NATIVE(jbyteArray, look)(JNIEnv *env, jclass type, jlong handle, jboolean all) {
  Terminal *t = T;
  GhosttyRenderStateDirty dirty = GHOSTTY_RENDER_STATE_DIRTY_FALSE;
  GhosttyRenderStateColors colors = GHOSTTY_INIT_SIZED(GhosttyRenderStateColors);
  GhosttyRenderStateCursor cursor = GHOSTTY_INIT_SIZED(GhosttyRenderStateCursor);
  ghostty_render_state_update(t->state, t->terminal);
  ghostty_render_state_get(t->state, GHOSTTY_RENDER_STATE_DATA_DIRTY, &dirty);
  ghostty_render_state_get(t->state, GHOSTTY_RENDER_STATE_DATA_COLORS, &colors);
  ghostty_render_state_get(t->state, GHOSTTY_RENDER_STATE_DATA_CURSOR, &cursor);
  bool whole = all || dirty == GHOSTTY_RENDER_STATE_DIRTY_FULL, seen = cursor.visible && cursor.viewport_has_value;
  t->used = 0;
  word(t, whole); word(t, rgb(colors.foreground)); word(t, rgb(colors.background)); word(t, rgb(colors.cursor_has_value ? colors.cursor : colors.foreground)); word(t, seen ? cursor.viewport_x : -1); word(t, seen ? cursor.viewport_y : -1);
  ghostty_render_state_get(t->state, GHOSTTY_RENDER_STATE_DATA_ROW_ITERATOR, &t->rows);
  while (dirty != GHOSTTY_RENDER_STATE_DIRTY_FALSE || whole ? ghostty_render_state_row_iterator_next(t->rows) : false) {
    bool changed = whole; int32_t y = 0;
    if (!changed) ghostty_render_state_row_get(t->rows, GHOSTTY_RENDER_STATE_ROW_DATA_DIRTY, &changed);
    if (!changed) continue;
    ghostty_render_state_row_get(t->rows, GHOSTTY_RENDER_STATE_ROW_DATA_VIEWPORT_Y, &y);
    ghostty_render_state_row_get(t->rows, GHOSTTY_RENDER_STATE_ROW_DATA_CELLS, &t->cells);
    word(t, y);
    size_t runs = t->used; int32_t count = 0; word(t, 0);
    int32_t fg = 0, bg = 0, flags = -1, columns = 0; size_t head = 0;
    while (ghostty_render_state_row_cells_next(t->cells)) {
      GhosttyCell raw = 0; GhosttyCellWide wide = GHOSTTY_CELL_WIDE_NARROW; GhosttyColorRgb c; GhosttyStyle style = {0}; bool styled = false;
      ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_RAW, &raw);
      ghostty_cell_get(raw, GHOSTTY_CELL_DATA_WIDE, &wide);
      if (wide == GHOSTTY_CELL_WIDE_SPACER_TAIL) continue;
      int32_t f = 0, b = ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_BG_COLOR, &c) == GHOSTTY_SUCCESS ? rgb(c) : 0;
      ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_HAS_STYLING, &styled);
      if (styled) { if (ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_FG_COLOR, &c) == GHOSTTY_SUCCESS) f = rgb(c); ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_STYLE, &style); }
      if (f != fg || b != bg || style.flags != flags) {
        if (head) memcpy(t->out + head, &columns, 4);
        fg = f; bg = b; flags = style.flags; columns = 0; count++;
        word(t, fg); word(t, bg); word(t, flags); head = t->used; word(t, 0);
      }
      uint8_t *at = need(t, 130); GhosttyBuffer text = { at + 2, 126, 0 };
      if (ghostty_render_state_row_cells_get(t->cells, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_GRAPHEMES_UTF8, &text) != GHOSTTY_SUCCESS || text.len == 0) { at[2] = ' '; text.len = 1; }
      at[0] = wide == GHOSTTY_CELL_WIDE_WIDE ? 2 : 1; at[1] = (uint8_t)text.len; t->used += 2 + text.len; columns += at[0];
    }
    if (head) memcpy(t->out + head, &columns, 4);
    memcpy(t->out + runs, &count, 4);
  }
  ghostty_render_state_clean(t->state);
  jbyteArray told = (*env)->NewByteArray(env, (jsize)t->used);
  if (told) (*env)->SetByteArrayRegion(env, told, 0, (jsize)t->used, (const jbyte *)t->out);
  return told;
}
