import OvisTerminal
import UIKit
import WebKit

/// The terminal of a pane, drawn by the app in the place the page has for it (packages/terminal/native.ts). What a program prints
/// comes as text by a message of its own: Capacitor's calls each wait for an answer. Only the main frame is heard.
final class OvisTerminalHost: NSObject, WKScriptMessageHandler {
    static let name = "ovisTerminal"
    private weak var web: WKWebView?
    private var view: TerminalView?

    static func install(on web: WKWebView) {
        let host = OvisTerminalHost()
        host.web = web
        web.configuration.userContentController.add(host, name: name)
    }

    /// `[act, ...]`, as native.ts writes them.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let all = message.body as? [Any], let act = all.first as? String else { return }
        let number = { (i: Int) in (all[i] as? NSNumber)?.doubleValue ?? 0 }
        switch act {
        case "write": view?.write(all[1] as? String ?? "")
        case "open": open(columns: Int(number(1)), rows: Int(number(2)), size: number(3), lineHeight: number(4))
        case "place": view?.frame = CGRect(x: number(1), y: number(2), width: number(3), height: number(4))
        case "show": view?.show(columns: Int(number(1)), rows: Int(number(2)), history: Int(number(3)), kept: all[4] as? Bool ?? false, all[5] as? String ?? "")
        case "look": view?.look(size: number(1), lineHeight: number(2)); tellCell()
        case "colors":
            let colors = (all[1] as? [String] ?? []).compactMap { Color($0) }
            if colors.count == 19 { view?.colors(foreground: colors[0], background: colors[1], cursor: colors[2], first16: Array(colors[3...])) }
        case "focus": view?.focus(all[1] as? Bool ?? false)
        case "commit": view?.commit()
        case "seen": tell("seen", ["text": view?.text ?? [], "drawn": view?.drawn ?? 0])
        case "close": view?.close(); view = nil
        default: break
        }
    }

    private func open(columns: Int, rows: Int, size: Double, lineHeight: Double) {
        view?.close()
        guard let web, let made = TerminalView(columns: columns, rows: rows, size: size, lineHeight: lineHeight) else { return }
        view = made
        made.typed = { [weak self] in self?.tell("typed", $0) }
        made.wheel = { [weak self] in self?.tell("wheel", $0) }
        web.scrollView.addSubview(made)
        tellCell()
    }
    private func tellCell() { if let cell = view?.cell { tell("cell", [cell.width, cell.height]) } }
    private func tell(_ what: String, _ value: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: [what, value]), let text = String(data: data, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.__ovisTerminal?.(\(text))")
    }
}
