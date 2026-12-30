#if canImport(UIKit)
import CoreText
import Metal
import QuartzCore
import UIKit

/// Letters, each drawn once by CoreText into a picture that the graphics card has: a cell is a part of it from then on.
final class Letters {
    struct Key: Hashable { let text: String, bold: Bool, italic: Bool, wide: Bool }
    struct Spot { var x: UInt16, y: UInt16, colored: Bool }
    private(set) var plain: MTLTexture, colored: MTLTexture
    let cell: (width: Int, height: Int)
    private let device: MTLDevice, fonts: [UIFont], ascent: CGFloat, side = 2048
    private var spots: [Key: Spot] = [:], next = [(x: 0, y: 0), (x: 0, y: 0)]

    init(device: MTLDevice, font: UIFont, bold: UIFont, scale: CGFloat, lineHeight: CGFloat) {
        self.device = device
        let slant = { (font: UIFont) in font.fontDescriptor.withSymbolicTraits(font.fontDescriptor.symbolicTraits.union(.traitItalic)).map { UIFont(descriptor: $0, size: font.pointSize) } ?? font }
        fonts = [font, bold, slant(font), slant(bold)].map { $0.withSize($0.pointSize * scale) }
        let high = fonts[0].ascender - fonts[0].descender, full = (high * lineHeight).rounded(.up)
        ascent = (fonts[0].ascender + (full - high) / 2).rounded()
        cell = (max(1, Int(NSAttributedString(string: "W", attributes: [.font: fonts[0]]).size().width.rounded())), max(1, Int(full)))
        (plain, colored) = (Self.picture(device, side, .r8Unorm), Self.picture(device, side, .bgra8Unorm))
    }

    private static func picture(_ device: MTLDevice, _ side: Int, _ format: MTLPixelFormat) -> MTLTexture {
        let how = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: side, height: side, mipmapped: false)
        how.storageMode = .shared
        return device.makeTexture(descriptor: how)!
    }

    /// Where the letter is. Nil once there is no room: all of it begins anew then.
    func spot(_ key: Key) -> Spot? {
        if let known = spots[key] { return known }
        let font = fonts[(key.bold ? 1 : 0) + (key.italic ? 2 : 0)], line = CTLineCreateWithAttributedString(NSAttributedString(string: key.text, attributes: [.font: font, .foregroundColor: UIColor.white]))
        let isColored = (CTLineGetGlyphRuns(line) as! [CTRun]).contains { run in ((CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont?).map { CTFontGetSymbolicTraits($0).contains(.traitColorGlyphs) } ?? false }
        let page = isColored ? 1 : 0, width = cell.width * (key.wide ? 2 : 1), height = cell.height
        if next[page].x + width > side { next[page] = (0, next[page].y + height) }
        guard next[page].y + height <= side else { return nil }
        let at = next[page]
        next[page].x += width
        let context = isColored
            ? CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
            : CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
        // one that is wider than its cells gets smaller, and a narrow one stands in their middle
        let natural = CTLineGetTypographicBounds(line, nil, nil, nil), fit = natural > Double(width) + 1 ? CGFloat(Double(width) / natural) : 1
        context.translateBy(x: key.wide || fit < 1 ? max(0, (CGFloat(width) - CGFloat(natural) * fit) / 2) : 0, y: CGFloat(height) - ascent)
        context.scaleBy(x: fit, y: fit)
        context.textPosition = .zero
        CTLineDraw(line, context)
        (isColored ? colored : plain).replace(region: MTLRegionMake2D(at.x, at.y, width, height), mipmapLevel: 0, withBytes: context.data!, bytesPerRow: context.bytesPerRow)
        let spot = Spot(x: UInt16(at.x), y: UInt16(at.y), colored: isColored)
        spots[key] = spot
        return spot
    }

    func empty() { spots.removeAll(); next = [(0, 0), (0, 0)] }
}

/// Draws the cells of a terminal by the graphics card. A row that is as it was costs nothing but its copy.
final class Surface: UIView {
    override class var layerClass: AnyClass { CAMetalLayer.self }
    private var metal: CAMetalLayer { layer as! CAMetalLayer }

    /// One part of a picture, or a box of one colour. As `Part` in the shader.
    private struct Part { var x: Float, y: Float, width: Float, height: Float, u: Float, v: Float, color: UInt32, kind: UInt32 }
    private static let shader = """
    #include <metal_stdlib>
    using namespace metal;
    struct Part { float x, y, width, height, u, v; uint color, kind; };
    struct Out { float4 at [[position]]; float2 uv; float4 color [[flat]]; uint kind [[flat]]; };
    vertex Out place(uint corner [[vertex_id]], uint i [[instance_id]], const device Part *parts [[buffer(0)]], constant float4 &room [[buffer(1)]]) {
      const device Part &p = parts[i]; float2 c = float2(corner & 1, corner >> 1), size = float2(p.width, p.height), at = float2(p.x, p.y + room.z) + c * size;
      return { float4(at / room.xy * float2(2, -2) + float2(-1, 1), 0, 1), float2(p.u, p.v) + c * size, unpack_unorm4x8_to_float(p.color), p.kind };
    }
    fragment float4 paint(Out in [[stage_in]], texture2d<float> plain [[texture(0)]], texture2d<float> colored [[texture(1)]]) {
      uint2 at = uint2(in.uv);
      if (in.kind == 1) { float a = plain.read(at).r * in.color.a; return float4(in.color.rgb * a, a); }
      if (in.kind == 2) return colored.read(at) * in.color.a;
      return float4(in.color.rgb * in.color.a, in.color.a);
    }
    """
    private let queue: MTLCommandQueue, pipeline: MTLRenderPipelineState, frames = DispatchSemaphore(value: 3)
    private var buffers: [MTLBuffer?] = [nil, nil, nil], turn = 0
    private(set) var letters: Letters
    private var rows: [Int: [Part]] = [:]
    private(set) var drawn = 0

    init?(font: UIFont, bold: UIFont, scale: CGFloat, lineHeight: CGFloat) {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(), let library = try? device.makeLibrary(source: Self.shader, options: nil) else { return nil }
        let how = MTLRenderPipelineDescriptor()
        (how.vertexFunction, how.fragmentFunction) = (library.makeFunction(name: "place"), library.makeFunction(name: "paint"))
        let target = how.colorAttachments[0]!
        (target.pixelFormat, target.isBlendingEnabled) = (.bgra8Unorm, true)
        (target.sourceRGBBlendFactor, target.sourceAlphaBlendFactor, target.destinationRGBBlendFactor, target.destinationAlphaBlendFactor) = (.one, .one, .oneMinusSourceAlpha, .oneMinusSourceAlpha)
        guard let pipeline = try? device.makeRenderPipelineState(descriptor: how) else { return nil }
        (self.queue, self.pipeline) = (queue, pipeline)
        letters = Letters(device: device, font: font, bold: bold, scale: scale, lineHeight: lineHeight)
        super.init(frame: .zero)
        (metal.device, metal.pixelFormat, metal.framebufferOnly, metal.isOpaque, metal.contentsScale) = (device, .bgra8Unorm, true, true, scale)
        isUserInteractionEnabled = false
    }
    required init?(coder: NSCoder) { nil }

    func look(font: UIFont, bold: UIFont, scale: CGFloat, lineHeight: CGFloat) { letters = Letters(device: metal.device!, font: font, bold: bold, scale: scale, lineHeight: lineHeight); rows.removeAll() }

    private static func packed(_ c: Color, _ alpha: UInt32 = 255) -> UInt32 { UInt32(c.r) | UInt32(c.g) << 8 | UInt32(c.b) << 16 | alpha << 24 }

    /// The parts of one row; nil where there is no more room for its letters.
    private func parts(_ row: [Cell], _ y: Int, _ look: Engine.Look) -> [Part]? {
        var under: [Part] = [], over: [Part] = []
        let (width, height) = (Float(letters.cell.width), Float(letters.cell.height)), top = Float(y) * height
        for (column, cell) in row.enumerated() where cell.width > 0 {
            var ink = cell.foreground ?? look.foreground, ground = cell.background
            if cell.inverse { (ink, ground) = (ground ?? look.background, ink) }
            let left = Float(column) * width, wide = width * Float(cell.width)
            if let ground {
                // neighbours of one colour are one box
                if let last = under.last, last.color == Self.packed(ground), last.x + last.width == left { under[under.count - 1].width += wide } else { under.append(Part(x: left, y: top, width: wide, height: height, u: 0, v: 0, color: Self.packed(ground), kind: 0)) }
            }
            let color = Self.packed(ink, cell.faint ? 140 : 255)
            if !cell.hidden, !cell.text.isEmpty, cell.text != " " {
                guard let spot = letters.spot(.init(text: cell.text, bold: cell.bold, italic: cell.italic, wide: cell.width == 2)) else { return nil }
                over.append(Part(x: left, y: top, width: wide, height: height, u: Float(spot.x), v: Float(spot.y), color: color, kind: spot.colored ? 2 : 1))
            }
            let line = max(1, (height / 16).rounded())
            if cell.underline { over.append(Part(x: left, y: top + height - 2 * line, width: wide, height: line, u: 0, v: 0, color: color, kind: 0)) }
            if cell.strike { over.append(Part(x: left, y: top + (height / 2).rounded(), width: wide, height: line, u: 0, v: 0, color: color, kind: 0)) }
        }
        return under + over
    }

    /// Draws what `engine` shows. `up`: so many pixels of a row lie over the first one. `held`: typed, and not in the terminal yet. `all`: whatever the engine says is as it was.
    func draw(_ engine: Engine, up: Int, held: String, focused: Bool, all: Bool) {
        guard bounds.width > 0, let (look, whole) = engine.look() else { return }
        let size = CGSize(width: (bounds.width * metal.contentsScale).rounded(), height: (bounds.height * metal.contentsScale).rounded())
        if metal.drawableSize != size { metal.drawableSize = size }
        for attempt in 0..<2 {
            var fits = true
            if whole || all || attempt > 0 { rows.removeAll(keepingCapacity: true) }
            engine.each(all: whole || all || attempt > 0) { y, row in if fits { if let made = parts(row, y, look) { rows[y] = made } else { fits = false } } }
            if fits { break }
            letters.empty()
        }
        var top: [Part] = []
        let (width, height) = (Float(letters.cell.width), Float(letters.cell.height))
        if let at = look.at {
            var column = at.x
            for letter in held {
                let wide = letter.unicodeScalars.first.map { $0.value >= 0x1100 } ?? false
                top.append(Part(x: Float(column) * width, y: Float(at.y) * height, width: width * (wide ? 2 : 1), height: height, u: 0, v: 0, color: Self.packed(look.background), kind: 0))
                if let spot = letters.spot(.init(text: String(letter), bold: false, italic: false, wide: wide)) { top.append(Part(x: Float(column) * width, y: Float(at.y) * height, width: width * (wide ? 2 : 1), height: height, u: Float(spot.x), v: Float(spot.y), color: Self.packed(look.foreground), kind: spot.colored ? 2 : 1)) }
                column += wide ? 2 : 1
            }
            top.append(Part(x: Float(column) * width, y: Float(at.y) * height, width: width * (look.wide && held.isEmpty ? 2 : 1), height: height, u: 0, v: 0, color: Self.packed(look.cursor ?? look.foreground, focused ? 150 : 70), kind: 0))
        }
        let shown = rows.filter { $0.key < engine.rows + 1 }.values, count = shown.reduce(top.count) { $0 + $1.count }
        frames.wait()
        guard let drawable = metal.nextDrawable(), let commands = queue.makeCommandBuffer() else { frames.signal(); return }
        turn = (turn + 1) % 3
        let bytes = max(1, count) * MemoryLayout<Part>.stride
        if (buffers[turn]?.length ?? 0) < bytes { buffers[turn] = metal.device!.makeBuffer(length: bytes * 2, options: .storageModeShared) }
        let buffer = buffers[turn]!
        var at = buffer.contents().assumingMemoryBound(to: Part.self)
        for row in shown { row.withUnsafeBufferPointer { if let from = $0.baseAddress { at.update(from: from, count: $0.count); at += $0.count } } }
        top.withUnsafeBufferPointer { if let from = $0.baseAddress { at.update(from: from, count: $0.count) } }
        let pass = MTLRenderPassDescriptor(), ground = look.background
        pass.colorAttachments[0].texture = drawable.texture
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: Double(ground.r) / 255, green: Double(ground.g) / 255, blue: Double(ground.b) / 255, alpha: 1)
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { frames.signal(); return }
        var room = SIMD4<Float>(Float(size.width), Float(size.height), Float(up), 0)
        encoder.setRenderPipelineState(pipeline)
        encoder.setVertexBuffer(buffer, offset: 0, index: 0)
        encoder.setVertexBytes(&room, length: 16, index: 1)
        encoder.setFragmentTexture(letters.plain, index: 0)
        encoder.setFragmentTexture(letters.colored, index: 1)
        if count > 0 { encoder.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: count) }
        encoder.endEncoding()
        commands.addCompletedHandler { [frames] _ in frames.signal() }
        commands.present(drawable)
        commands.commit()
        drawn += 1
    }
}
#endif
