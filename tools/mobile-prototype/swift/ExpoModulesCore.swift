@_exported import UIKit

public protocol Record {}
public protocol Enumerable {}
@propertyWrapper public struct Field<T> {
  public var wrappedValue: T
  public init(wrappedValue: T) { self.wrappedValue = wrappedValue }
}
public class AppContext {}
open class ExpoView: UIView {
  public required init(appContext: AppContext? = nil) { super.init() }
  open func mountChildComponentView(_ childComponentView: UIView, index: Int) {}
  open func unmountChildComponentView(_ childComponentView: UIView, index: Int) {}
}
