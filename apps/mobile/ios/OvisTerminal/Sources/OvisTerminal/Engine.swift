import GhosttyVt

public struct Color: Hashable {
    public var r: UInt8, g: UInt8, b: UInt8
    public init(_ r: UInt8, _ g: UInt8, _ b: UInt8) { (self.r, self.g, self.b) = (r, g, b) }
    init(_ c: GhosttyColorRgb) { self.init(c.r, c.g, c.b) }
    var c: GhosttyColorRgb { GhosttyColorRgb(r: r, g: g, b: b) }
    /// `#rrggbb`, as the page writes them.
    public init?(_ text: String) {
        guard text.hasPrefix("#"), let all = UInt32(text.dropFirst().prefix(6), radix: 16), text.count >= 7 else { return nil }
        self.init(UInt8(all >> 16 & 0xFF), UInt8(all >> 8 & 0xFF), UInt8(all & 0xFF))
    }
}

public struct Cell {
    public var text = ""
    /// 2 for a letter of two columns, and 0 for the second one of them.
    public var width = 1
    public var foreground: Color?, background: Color?
    public var bold = false, italic = false, faint = false, inverse = false, underline = false, strike = false, hidden = false
}

/// libghostty-vt: bytes go in, and what a terminal shows comes out. It draws nothing. All of it is for one thread at a time.
public final class Engine {
    private var terminal: GhosttyTerminal?, state: GhosttyRenderState?, rowsNow: GhosttyRenderStateRowIterator?, cellsNow: GhosttyRenderStateRowCells?
    private var joins = Joins()
    public private(set) var columns: Int, rows: Int

    /// `history`: so many bytes of old lines are kept.
    public init(columns: Int, rows: Int, history: Int = 0) {
        (self.columns, self.rows) = (columns, rows)
        guard ghostty_terminal_new(nil, &terminal, UInt16(columns), UInt16(rows)) == GHOSTTY_SUCCESS, ghostty_render_state_new(nil, &state) == GHOSTTY_SUCCESS,
              ghostty_render_state_row_iterator_new(nil, &rowsNow) == GHOSTTY_SUCCESS, ghostty_render_state_row_cells_new(nil, &cellsNow) == GHOSTTY_SUCCESS
        else { fatalError("no memory for a terminal") }
        keep(history)
        // a row more at each end, for a view that rests between two
        var more = GhosttyRenderStateOverscan(above: 1, below: 1)
        ghostty_render_state_set(state, GHOSTTY_RENDER_STATE_OPT_OVERSCAN, &more)
    }

    deinit {
        ghostty_render_state_row_cells_free(cellsNow)
        ghostty_render_state_row_iterator_free(rowsNow)
        ghostty_render_state_free(state)
        ghostty_terminal_free(terminal)
    }

    public func keep(_ history: Int) { var bytes = history; ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_SCROLLBACK_MAX_BYTES, &bytes) }

    public func colors(foreground: Color, background: Color, cursor: Color, first16: [Color]) {
        var (text, ground, mark) = (foreground.c, background.c, cursor.c)
        ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_COLOR_FOREGROUND, &text)
        ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_COLOR_BACKGROUND, &ground)
        ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_COLOR_CURSOR, &mark)
        var now = palette()
        for (i, color) in first16.prefix(16).enumerated() { now[i] = color.c }
        ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_COLOR_PALETTE, &now)
    }

    private func palette() -> [GhosttyColorRgb] {
        var all = [GhosttyColorRgb](repeating: GhosttyColorRgb(), count: 256)
        ghostty_render_state_update(state, terminal)
        ghostty_render_state_get(state, GHOSTTY_RENDER_STATE_DATA_COLOR_PALETTE, &all)
        return all
    }

    private func set(_ mode: UInt16, _ on: Bool) { var config = GhosttyTerminalModeConfig(mode: ghostty_mode_new(mode, false), value: on); ghostty_terminal_set(terminal, GHOSTTY_TERMINAL_OPT_MODE, &config) }

    public func write(_ bytes: UnsafeBufferPointer<UInt8>) {
        guard let base = bytes.baseAddress else { return }
        joins.read(bytes) { part in
            switch part {
            case .bytes(let range): ghostty_terminal_vt_write(terminal, base + range.lowerBound, range.count)
            case .clusters(let on): set(2027, on)
            case .keepColumns: set(40, false)
            }
        }
    }
    public func write(_ text: String) { var text = text; text.withUTF8 { write($0) } }

    public func reset() { ghostty_terminal_reset(terminal); joins.reset() }

    public func resize(columns: Int, rows: Int, cell: (width: Int, height: Int) = (0, 0)) {
        (self.columns, self.rows) = (columns, rows)
        ghostty_terminal_resize(terminal, UInt16(columns), UInt16(rows), UInt32(cell.width), UInt32(cell.height))
    }

    /// Rows from the oldest kept one: how many there are, and the first that shows.
    public var place: (total: Int, top: Int) {
        var bar = GhosttyTerminalScrollbar()
        ghostty_terminal_get(terminal, GHOSTTY_TERMINAL_DATA_SCROLLBAR, &bar)
        return (Int(bar.total), Int(bar.offset))
    }
    public func show(top: Int) { ghostty_terminal_scroll_viewport(terminal, GhosttyTerminalScrollViewport(tag: GHOSTTY_TERMINAL_SCROLL_VIEWPORT_ROW, value: GhosttyTerminalScrollViewportValue(row: max(0, top)))) }
    public func showNewest() { ghostty_terminal_scroll_viewport(terminal, GhosttyTerminalScrollViewport(tag: GHOSTTY_TERMINAL_SCROLL_VIEWPORT_BOTTOM, value: GhosttyTerminalScrollViewportValue())) }

    /// A program reads the mouse: a swipe is for it.
    public var readsMouse: Bool { var on = false; ghostty_terminal_get(terminal, GHOSTTY_TERMINAL_DATA_MOUSE_TRACKING, &on); return on }
    /// It draws a frame in several parts, and this one is not done (mode 2026).
    public var draws: Bool { var config = GhosttyTerminalModeConfig(mode: ghostty_mode_new(2026, false), value: false); ghostty_terminal_get(terminal, GHOSTTY_TERMINAL_DATA_MODE, &config); return config.value }

    public struct Look { public var foreground: Color, background: Color, cursor: Color?, at: (x: Int, y: Int)?, wide: Bool }
    /// Takes over what the terminal shows now. Nil where nothing is another than before.
    public func look() -> (look: Look, whole: Bool)? {
        ghostty_render_state_update(state, terminal)
        var dirty = GHOSTTY_RENDER_STATE_DIRTY_FALSE
        ghostty_render_state_get(state, GHOSTTY_RENDER_STATE_DATA_DIRTY, &dirty)
        var all = GhosttyRenderStateColors(), cursor = GhosttyRenderStateCursor()
        all.size = MemoryLayout<GhosttyRenderStateColors>.size
        cursor.size = MemoryLayout<GhosttyRenderStateCursor>.size
        ghostty_render_state_get(state, GHOSTTY_RENDER_STATE_DATA_COLORS, &all)
        ghostty_render_state_get(state, GHOSTTY_RENDER_STATE_DATA_CURSOR, &cursor)
        let shows = cursor.visible && cursor.viewport_has_value
        return (Look(foreground: Color(all.foreground), background: Color(all.background), cursor: all.cursor_has_value ? Color(all.cursor) : nil,
                     at: shows ? (Int(cursor.viewport_x) - (cursor.wide_tail ? 1 : 0), Int(cursor.viewport_y)) : nil, wide: cursor.wide_tail), dirty == GHOSTTY_RENDER_STATE_DIRTY_FULL)
    }

    /// Each row of the last `look`, by its place in the view: -1 lies over the first one. `all`: also those that are as they were.
    public func each(all: Bool, _ does: (Int, [Cell]) -> Void) {
        ghostty_render_state_get(state, GHOSTTY_RENDER_STATE_DATA_ROW_ITERATOR, &rowsNow)
        var row: [Cell] = []
        row.reserveCapacity(columns)
        while ghostty_render_state_row_iterator_next(rowsNow) {
            var changed = false, y: Int32 = 0
            if !all { ghostty_render_state_row_get(rowsNow, GHOSTTY_RENDER_STATE_ROW_DATA_DIRTY, &changed); if !changed { continue } }
            ghostty_render_state_row_get(rowsNow, GHOSTTY_RENDER_STATE_ROW_DATA_VIEWPORT_Y, &y)
            ghostty_render_state_row_get(rowsNow, GHOSTTY_RENDER_STATE_ROW_DATA_CELLS, &cellsNow)
            row.removeAll(keepingCapacity: true)
            while ghostty_render_state_row_cells_next(cellsNow) { row.append(cell()) }
            does(Int(y), row)
        }
        ghostty_render_state_clean(state)
    }

    private func cell() -> Cell {
        var cell = Cell(), raw: GhosttyCell = 0, wide = GHOSTTY_CELL_WIDE_NARROW, point: UInt32 = 0, count: UInt32 = 0, styled = false, color = GhosttyColorRgb()
        ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_RAW, &raw)
        ghostty_cell_get(raw, GHOSTTY_CELL_DATA_WIDE, &wide)
        cell.width = wide == GHOSTTY_CELL_WIDE_WIDE ? 2 : wide == GHOSTTY_CELL_WIDE_SPACER_TAIL ? 0 : 1
        ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_GRAPHEMES_LEN, &count)
        if count == 1 {
            ghostty_cell_get(raw, GHOSTTY_CELL_DATA_CODEPOINT, &point)
            if let letter = Unicode.Scalar(point) { cell.text = String(Character(letter)) }
        } else if count > 1 {
            cell.text = withUnsafeTemporaryAllocation(of: UInt8.self, capacity: 256) { room in
                var into = GhosttyBuffer(ptr: room.baseAddress, cap: room.count, len: 0)
                return ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_GRAPHEMES_UTF8, &into) == GHOSTTY_SUCCESS ? String(decoding: room[0..<into.len], as: UTF8.self) : ""
            }
        }
        if ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_BG_COLOR, &color) == GHOSTTY_SUCCESS { cell.background = Color(color) }
        ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_HAS_STYLING, &styled)
        guard styled else { return cell }
        if ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_FG_COLOR, &color) == GHOSTTY_SUCCESS { cell.foreground = Color(color) }
        var style = GhosttyStyle()
        guard ghostty_render_state_row_cells_get(cellsNow, GHOSTTY_RENDER_STATE_ROW_CELLS_DATA_STYLE, &style) == GHOSTTY_SUCCESS else { return cell }
        let flags = UInt32(style.flags)
        (cell.bold, cell.italic, cell.faint, cell.inverse, cell.strike, cell.underline) = (flags & 1 != 0, flags & 2 != 0, flags & 4 != 0, flags & 16 != 0, flags & 64 != 0, flags >> 8 & 7 != 0)
        cell.hidden = flags & 32 != 0
        return cell
    }

    /// The rows that show, as text.
    public func text() -> [String] {
        var lines = [String](repeating: "", count: rows)
        _ = look()
        each(all: true) { y, row in if lines.indices.contains(y) { lines[y] = row.map { $0.width == 0 ? "" : $0.text.isEmpty ? " " : $0.text }.joined() } }
        return lines
    }
}
