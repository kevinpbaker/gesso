import AppKit
func say(_ o: Any) { let d = try! JSONSerialization.data(withJSONObject: o, options: [.fragmentsAllowed]); print(String(data: d, encoding: .utf8)!); fflush(stdout) }
let a = CommandLine.arguments.dropFirst().map { Double($0)! }
class Target: NSView {
  let queue = OperationQueue()
  override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation { let m = s.draggingSourceOperationMask; return m.contains(.copy) ? .copy : m }
  override func draggingUpdated(_ s: NSDraggingInfo) -> NSDragOperation { draggingEntered(s) }
  override func prepareForDragOperation(_ s: NSDraggingInfo) -> Bool { true }
  override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
    let pb = s.draggingPasteboard
    var got: [String: String] = [:]
    for t in pb.types ?? [] {
      let d = pb.data(forType: t)
      got[t.rawValue] = "\(d?.count ?? -1): " + String((d.flatMap { String(data: $0, encoding: .utf8) } ?? pb.string(forType: t) ?? "").prefix(160))
    }
    let promises = (pb.readObjects(forClasses: [NSFilePromiseReceiver.self], options: nil) as? [NSFilePromiseReceiver]) ?? []
    if promises.isEmpty { say(["dropped": got]); return true }
    let dir = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent(UUID().uuidString)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    for p in promises { p.receivePromisedFiles(atDestination: dir, options: [:], operationQueue: queue) { url, err in
      let n = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size]) ?? "absent"
      got["promised"] = "\(url.lastPathComponent) (\(n)) \(err?.localizedDescription ?? "")"
      say(["dropped": got]) } }
    return true
  }
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let screen = NSScreen.main!.frame
let win = NSWindow(contentRect: NSRect(x: a[0], y: Double(screen.height) - a[1] - a[3], width: a[2], height: a[3]), styleMask: .borderless, backing: .buffered, defer: false)
win.level = .floating
let v = Target(frame: win.contentView!.bounds)
v.wantsLayer = true; v.layer!.backgroundColor = NSColor.orange.cgColor
v.registerForDraggedTypes([.string, .html, .URL, .fileURL, .png, .tiff, .rtf, .init("public.data"), .init("public.item"), .init("com.apple.webkit.custom-pasteboard-data")] + NSFilePromiseReceiver.readableDraggedTypes.map { NSPasteboard.PasteboardType($0) })
win.contentView = v
win.orderFrontRegardless()
say("ready")
app.run()
