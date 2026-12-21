// The keychain service belongs to a device. This keeps the app's items in its own test storage.
import Foundation
import Security

private typealias Item = [String: Any]
private let identity = ["class", "svce", "acct", "agrp"]
private let path = NSHomeDirectory() + "/Library/keychain.plist"

private func items() -> [Item] {
  guard let data = FileManager.default.contents(atPath: path) else { return [] }
  return (try? PropertyListSerialization.propertyList(from: data, format: nil)) as? [Item] ?? []
}

private func save(_ all: [Item]) {
  let data = try? PropertyListSerialization.data(fromPropertyList: all, format: .binary, options: 0)
  try? data?.write(to: URL(fileURLWithPath: path), options: .atomic)
}

private func bytes(_ value: Any?) -> Data? {
  (value as? String).map { Data($0.utf8) } ?? value as? Data
}

private func matches(_ item: Item, _ query: Item) -> Bool {
  identity.allSatisfy { key in
    guard let wanted = query[key] else { return true }
    if let data = bytes(wanted) { return data == bytes(item[key] ?? "") }
    return (wanted as AnyObject).isEqual(item[key])
  }
}

// Keep only what a property list can hold. Access control objects mean nothing here.
private func keep(_ item: inout Item, _ values: Item) {
  for (key, value) in values where !key.hasPrefix("r_") && !key.hasPrefix("m_") && key != "accc" {
    if PropertyListSerialization.propertyList(value, isValidFor: .binary) { item[key] = value }
  }
}

private func flag(_ query: Item, _ key: CFString) -> Bool { (query[key as String] as? Bool) ?? false }

private func answer(_ item: Item, _ query: Item) -> Any? {
  let data = flag(query, kSecReturnData)
  if !flag(query, kSecReturnAttributes) { return data ? item[kSecValueData as String] : nil }
  var copy = item
  if !data { copy[kSecValueData as String] = nil }
  return copy
}

// C hands dictionaries over as plain pointers, and takes an answer that it then owns.
typealias Result = UnsafeMutablePointer<Pointer?>?

private func item(_ dictionary: Pointer) -> Item {
  Unmanaged<NSDictionary>.fromOpaque(dictionary).takeUnretainedValue() as? Item ?? [:]
}

private func give(_ result: Result, _ value: Any?) {
  result?.pointee = value.map { Unmanaged.passRetained($0 as AnyObject).toOpaque() }
}

typealias Find = @convention(c) (Pointer, Result) -> OSStatus
typealias Change = @convention(c) (Pointer, Pointer) -> OSStatus
typealias Remove = @convention(c) (Pointer) -> OSStatus

@_cdecl("phone_keychain_find")
func keychainFind(_ query: Pointer, _ result: Result) -> OSStatus {
  let wanted = item(query)
  let hits = items().filter { matches($0, wanted) }
  if hits.isEmpty { return errSecItemNotFound }
  let limit = wanted[kSecMatchLimit as String]
  let one = limit == nil || limit as? String == kSecMatchLimitOne as String || limit as? Int == 1
  let answers = hits.compactMap { answer($0, wanted) }
  give(result, one ? answers.first : answers)
  return errSecSuccess
}

@_cdecl("phone_keychain_add")
func keychainAdd(_ values: Pointer, _ result: Result) -> OSStatus {
  let wanted = item(values)
  var all = items()
  if all.contains(where: { matches($0, wanted) }) { return errSecDuplicateItem }
  var item = Item()
  keep(&item, wanted)
  all.append(item)
  save(all)
  give(result, answer(item, wanted))
  return errSecSuccess
}

@_cdecl("phone_keychain_update")
func keychainUpdate(_ query: Pointer, _ values: Pointer) -> OSStatus {
  let wanted = item(query)
  var all = items(), found = false
  for index in all.indices where matches(all[index], wanted) {
    keep(&all[index], item(values))
    found = true
  }
  save(all)
  return found ? errSecSuccess : errSecItemNotFound
}

@_cdecl("phone_keychain_delete")
func keychainDelete(_ query: Pointer) -> OSStatus {
  let wanted = item(query)
  let all = items()
  let left = all.filter { !matches($0, wanted) }
  save(left)
  return left.count < all.count ? errSecSuccess : errSecItemNotFound
}

@_extern(c, "SecItemCopyMatching")
func secFind(_ query: Pointer, _ result: Result) -> OSStatus
@_extern(c, "SecItemAdd")
func secAdd(_ values: Pointer, _ result: Result) -> OSStatus
@_extern(c, "SecItemUpdate")
func secUpdate(_ query: Pointer, _ values: Pointer) -> OSStatus
@_extern(c, "SecItemDelete")
func secDelete(_ query: Pointer) -> OSStatus

// dyld reads these pairs when it loads the library: ours, then the one it stands in for.
@section("__DATA,__interpose") @used
let findTaken: (Find, Find) = (keychainFind, secFind)
@section("__DATA,__interpose") @used
let addTaken: (Find, Find) = (keychainAdd, secAdd)
@section("__DATA,__interpose") @used
let updateTaken: (Change, Change) = (keychainUpdate, secUpdate)
@section("__DATA,__interpose") @used
let deleteTaken: (Remove, Remove) = (keychainDelete, secDelete)
