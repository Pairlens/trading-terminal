// A press of the mouse, at a place on the screen in points.
//
//   swift click.swift 640 360
import CoreGraphics
import Foundation

let place = CGPoint(
  x: Double(CommandLine.arguments[1])!, y: Double(CommandLine.arguments[2])!)
for (kind, wait) in [
  (CGEventType.mouseMoved, 0.2), (.leftMouseDown, 0.08), (.leftMouseUp, 0.1),
] {
  CGEvent(
    mouseEventSource: nil, mouseType: kind, mouseCursorPosition: place,
    mouseButton: .left)?.post(tap: .cghidEventTap)
  Thread.sleep(forTimeInterval: wait)
}
