// The keychain service belongs to a device. This keeps the app's items in its own test storage.
#import <Foundation/Foundation.h>
#import <Security/Security.h>

static NSString *const identity[] = {@"class", @"svce", @"acct", @"agrp"};

static NSString *path(void) {
  return [NSHomeDirectory() stringByAppendingPathComponent:@"Library/keychain.plist"];
}

static NSMutableArray<NSMutableDictionary *> *items(void) {
  NSData *data = [NSData dataWithContentsOfFile:path()];
  return data ? [NSPropertyListSerialization propertyListWithData:data
                                                          options:NSPropertyListMutableContainers
                                                           format:NULL
                                                            error:NULL]
              : [NSMutableArray new];
}

static void save(NSArray *all) {
  [[NSPropertyListSerialization dataWithPropertyList:all
                                              format:NSPropertyListBinaryFormat_v1_0
                                             options:0
                                               error:NULL] writeToFile:path() atomically:YES];
}

static NSData *bytes(id value) {
  return [value isKindOfClass:NSString.class] ? [value dataUsingEncoding:NSUTF8StringEncoding] : value;
}

static BOOL matches(NSDictionary *item, NSDictionary *query) {
  for (int i = 0; i < 4; i++) {
    id wanted = query[identity[i]];
    if (wanted && ![bytes(wanted) isEqual:bytes(item[identity[i]] ?: @"")]) return NO;
  }
  return YES;
}

static NSArray<NSMutableDictionary *> *found(NSArray *all, CFDictionaryRef query) {
  NSDictionary *wanted = (__bridge NSDictionary *)query;
  return [all filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^(id item, id bindings) {
                return matches(item, wanted);
              }]];
}

// Keep only what a property list can hold. Access control objects mean nothing here.
static void keep(NSMutableDictionary *item, NSDictionary *values) {
  for (NSString *key in values) {
    id value = values[key];
    if ([key hasPrefix:@"r_"] || [key hasPrefix:@"m_"] || [key isEqual:@"accc"]) continue;
    if ([NSPropertyListSerialization propertyList:value
                                 isValidForFormat:NSPropertyListBinaryFormat_v1_0])
      item[key] = value;
  }
}

static id answer(NSDictionary *item, NSDictionary *query) {
  BOOL data = [query[(id)kSecReturnData] boolValue];
  if (![query[(id)kSecReturnAttributes] boolValue]) return data ? item[(id)kSecValueData] : nil;
  NSMutableDictionary *copy = [item mutableCopy];
  if (!data) [copy removeObjectForKey:(id)kSecValueData];
  return copy;
}

static OSStatus copyMatching(CFDictionaryRef query, CFTypeRef *result) {
  NSDictionary *wanted = (__bridge NSDictionary *)query;
  NSArray *hits = found(items(), query);
  if (!hits.count) return errSecItemNotFound;
  if (!result) return errSecSuccess;
  id limit = wanted[(id)kSecMatchLimit];
  BOOL many = limit && ![limit isEqual:(id)kSecMatchLimitOne] && ![limit isEqual:@1];
  NSMutableArray *answers = [NSMutableArray new];
  for (NSDictionary *item in hits) {
    id value = answer(item, wanted);
    if (value) [answers addObject:value];
  }
  *result = CFBridgingRetain(many ? answers : answers.firstObject);
  return errSecSuccess;
}

static OSStatus add(CFDictionaryRef values, CFTypeRef *result) {
  NSMutableArray *all = items();
  if (found(all, values).count) return errSecDuplicateItem;
  NSMutableDictionary *item = [NSMutableDictionary new];
  keep(item, (__bridge NSDictionary *)values);
  [all addObject:item];
  save(all);
  if (result) *result = CFBridgingRetain(answer(item, (__bridge NSDictionary *)values));
  return errSecSuccess;
}

static OSStatus update(CFDictionaryRef query, CFDictionaryRef values) {
  NSMutableArray *all = items();
  NSArray *hits = found(all, query);
  for (NSMutableDictionary *item in hits) keep(item, (__bridge NSDictionary *)values);
  save(all);
  return hits.count ? errSecSuccess : errSecItemNotFound;
}

static OSStatus delete(CFDictionaryRef query) {
  NSMutableArray *all = items();
  NSArray *hits = found(all, query);
  for (id item in hits) [all removeObjectIdenticalTo:item];
  save(all);
  return hits.count ? errSecSuccess : errSecItemNotFound;
}

__attribute__((used, section("__DATA,__interpose"))) static const struct {
  const void *ours, *theirs;
} taken[] = {{copyMatching, SecItemCopyMatching},
             {add, SecItemAdd},
             {update, SecItemUpdate},
             {delete, SecItemDelete}};
