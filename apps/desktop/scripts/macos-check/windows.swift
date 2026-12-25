// The windows of an app that are on the screen, as "<width>x<height>" lines.
//
//   swift windows.swift Pairlens
import CoreGraphics
import Foundation

let owner = CommandLine.arguments[1]
let onScreen =
  CGWindowListCopyWindowInfo(
    [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
  as? [[String: Any]] ?? []
for window in onScreen
where window[kCGWindowOwnerName as String] as? String == owner {
  guard
    let bounds = window[kCGWindowBounds as String] as? NSDictionary,
    let rect = CGRect(dictionaryRepresentation: bounds)
  else { continue }
  print("\(Int(rect.width))x\(Int(rect.height))")
}
