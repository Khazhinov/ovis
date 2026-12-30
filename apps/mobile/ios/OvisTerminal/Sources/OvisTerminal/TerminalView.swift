#if canImport(UIKit)
import UIKit

/// A terminal on an iPhone: libghostty-vt has the screen, the graphics card draws it, UIKit scrolls and types.
public final class TerminalView: UIView, UIScrollViewDelegate, UITextViewDelegate {
    public var typed: (String) -> Void = { _ in }
    /// A swipe is for the program: so many steps of the wheel, up with a minus.
    public var wheel: (Int) -> Void = { _ in }
    private var engine: Engine, history = 0, size: CGFloat, lineHeight: CGFloat
    private let surface: Surface, scroller = UIScrollView(), field = Field()
    private var typing = Typing(), frames: CADisplayLink!, dirty = true, anew = true, follows = true, places = false, rest: CGFloat = 0

    public init?(columns: Int, rows: Int, size: CGFloat, lineHeight: CGFloat) {
        (self.size, self.lineHeight) = (size, lineHeight)
        engine = Engine(columns: columns, rows: rows)
        guard let surface = Surface(font: Self.font(size, false), bold: Self.font(size, true), scale: UIScreen.main.scale, lineHeight: lineHeight) else { return nil }
        self.surface = surface
        super.init(frame: .zero)
        (scroller.delegate, scroller.alwaysBounceVertical, scroller.showsHorizontalScrollIndicator, scroller.contentInsetAdjustmentBehavior, scroller.scrollsToTop) = (self, false, false, .never, false)
        (field.delegate, field.alpha, field.autocorrectionType, field.autocapitalizationType, field.spellCheckingType, field.smartQuotesType, field.smartDashesType) = (self, 0.011, .no, .none, .no, .no, .no)
        if #available(iOS 17.0, *) { field.inlinePredictionType = .no }
        field.onBackspace = { [weak self] in self?.typed("\u{7F}") }
        for view in [surface, scroller, field] as [UIView] { addSubview(view) }
        scroller.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
        let swipe = UIPanGestureRecognizer(target: self, action: #selector(swiped))
        scroller.addGestureRecognizer(swipe)
        scroller.panGestureRecognizer.require(toFail: swipe)
        swipe.delegate = self
        accessibilityIdentifier = "native-terminal"
        frames = CADisplayLink(target: Weak(self), selector: #selector(Weak.frame))
        frames.add(to: .main, forMode: .common)
    }
    required init?(coder: NSCoder) { nil }
    /// The display link holds what it calls.
    private final class Weak: NSObject { weak var view: TerminalView?; init(_ view: TerminalView) { self.view = view }; @objc func frame() { view?.frame() } }
    /// A backspace in an empty field is one for the program.
    private final class Field: UITextView { var onBackspace = {}; override func deleteBackward() { if text.isEmpty { onBackspace() } else { super.deleteBackward() } } }

    private static func font(_ size: CGFloat, _ bold: Bool) -> UIFont { UIFont(name: bold ? "JetBrainsMono-Bold" : "JetBrainsMono-Regular", size: size) ?? UIFont.monospacedSystemFont(ofSize: size, weight: bold ? .bold : .regular) }
    /// A cell, in points.
    public var cell: CGSize { CGSize(width: CGFloat(surface.letters.cell.width) / surface.layer.contentsScale, height: CGFloat(surface.letters.cell.height) / surface.layer.contentsScale) }

    // ── What the PC says ──
    /// A whole screen in place of what is there. Whoever reads further up reads on there where `kept`.
    public func show(columns: Int, rows: Int, history: Int, kept: Bool, _ text: String) {
        self.history = history
        if !kept { engine.reset(); follows = true }
        engine.keep(history)
        engine.resize(columns: columns, rows: rows, cell: surface.letters.cell)
        write(text)
        anew = true
    }
    public func write(_ text: String) { engine.write(text); (dirty, places) = (true, true); frames.isPaused = false }
    public func colors(foreground: Color, background: Color, cursor: Color, first16: [Color]) { engine.colors(foreground: foreground, background: background, cursor: cursor, first16: first16); backgroundColor = UIColor(red: CGFloat(background.r) / 255, green: CGFloat(background.g) / 255, blue: CGFloat(background.b) / 255, alpha: 1); again() }
    public func look(size: CGFloat, lineHeight: CGFloat) { (self.size, self.lineHeight) = (size, lineHeight); surface.look(font: Self.font(size, false), bold: Self.font(size, true), scale: UIScreen.main.scale, lineHeight: lineHeight); again() }
    private func again() { (dirty, anew, places) = (true, true, true); frames.isPaused = false }
    public var text: [String] { engine.text() }
    public var drawn: Int { surface.drawn }
    public func close() { frames.invalidate(); removeFromSuperview() }

    // ── Drawing ──
    public override func layoutSubviews() {
        super.layoutSubviews()
        (surface.frame, scroller.frame, field.frame) = (bounds, bounds, CGRect(x: 0, y: 0, width: 1, height: 1))
        again()
    }
    private func frame() {
        guard dirty, window != nil, !engine.draws else { frames.isPaused = !dirty; return }
        dirty = false
        let (total, _) = engine.place, high = cell.height
        if places {
            // the oldest rows go as new ones come: who reads stays at the words
            places = false
            let content = CGSize(width: bounds.width, height: max(bounds.height, CGFloat(total) * high)), newest = max(0, content.height - bounds.height)
            if scroller.contentSize != content { scroller.contentSize = content }
            if follows, abs(scroller.contentOffset.y - newest) > 0.5 { scroller.contentOffset.y = newest }
        }
        let first = follows ? CGFloat(total - engine.rows) : max(0, min(CGFloat(total - engine.rows), scroller.contentOffset.y / high)), row = first.rounded(.down)
        if follows { engine.showNewest() } else { engine.show(top: Int(row)) }
        surface.draw(engine, up: -Int(((first - row) * high * surface.layer.contentsScale).rounded()), held: typing.held, focused: field.isFirstResponder, all: anew)
        anew = false
    }
    public func scrollViewDidScroll(_ scroller: UIScrollView) {
        guard scroller.isTracking || scroller.isDecelerating || scroller.isDragging else { return }
        follows = scroller.contentOffset.y >= scroller.contentSize.height - scroller.bounds.height - 1
        dirty = true
        frames.isPaused = false
    }

    // ── A finger ──
    @objc private func tapped() { if field.isFirstResponder, !scroller.isDecelerating { return }; field.becomeFirstResponder() }
    @objc private func swiped(_ swipe: UIPanGestureRecognizer) {
        if swipe.state == .began { rest = 0 }
        rest += swipe.translation(in: self).y
        swipe.setTranslation(.zero, in: self)
        let step = cell.height * 3, steps = Int(rest / step)
        if steps != 0 { rest -= CGFloat(steps) * step; wheel(-steps) }
    }

    // ── A keyboard ──
    public func focus(_ on: Bool) { _ = on ? field.becomeFirstResponder() : field.resignFirstResponder() }
    /// What is composed is done with, before something else changes what it would mean.
    public func commit() { say(typing.field(field.text, done: true)); empty() }
    private func empty() { field.text = ""; typing.begin(); dirty = true; frames.isPaused = false }
    private func say(_ text: String) { if !text.isEmpty { follows = true; places = true; typed(text) } }
    public func textView(_ view: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
        guard text == "\n" else { return true }
        commit()
        say("\r")
        return false
    }
    public func textViewDidChange(_ view: UITextView) {
        say(typing.field(view.text, done: view.markedTextRange == nil && view.text.count > 200))
        if view.text.count > 200 { empty() }
        dirty = true
        frames.isPaused = false
    }
    public func textViewDidBeginEditing(_ view: UITextView) { again() }
    public func textViewDidEndEditing(_ view: UITextView) { commit(); again() }
}

extension TerminalView: UIGestureRecognizerDelegate {
    /// The wheel is the program's where it reads the mouse, or where the runtime keeps the old lines.
    public override func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool { !(gesture is UIPanGestureRecognizer) || gesture === scroller.panGestureRecognizer || engine.readsMouse || history == 0 }
}
#endif
