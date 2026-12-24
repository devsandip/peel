@import Foundation;
@import Security;
#import <TargetConditionals.h>
#include <stdlib.h>
#include <string.h>

static NSMutableDictionary *query(const char *service, const char *profile, const char *revision) {
    NSMutableDictionary *q = [@{(__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService: [NSString stringWithUTF8String:service],
        (__bridge id)kSecAttrAccount: [NSString stringWithUTF8String:profile],
        (__bridge id)kSecAttrSynchronizable: @NO} mutableCopy];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    q[(__bridge id)kSecUseAuthenticationUI] = (__bridge id)kSecUseAuthenticationUIFail;
#pragma clang diagnostic pop
    if (revision != NULL) q[(__bridge id)kSecAttrGeneric] = [[NSString stringWithUTF8String:revision] dataUsingEncoding:NSUTF8StringEncoding];
    return q;
}
int synkies_keychain_read(const char *service, const char *profile, char **value, char **revision) {
    *value = NULL; *revision = NULL;
    @autoreleasepool { @try {
        NSMutableDictionary *q = query(service, profile, NULL);
        q[(__bridge id)kSecReturnData] = @YES;
        q[(__bridge id)kSecReturnAttributes] = @YES;
        q[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
        CFTypeRef found = NULL;
        OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)q, &found);
        id object = CFBridgingRelease(found);
        if (status == errSecItemNotFound) return 1;
        if (status != errSecSuccess || ![object isKindOfClass:NSDictionary.class]) return -1;
        NSData *data = object[(__bridge id)kSecValueData], *marker = object[(__bridge id)kSecAttrGeneric];
        if (![data isKindOfClass:NSData.class] || data.length > 32768 || ![marker isKindOfClass:NSData.class] || marker.length != 36) return -1;
        if (memchr(data.bytes, 0, data.length) != NULL || memchr(marker.bytes, 0, marker.length) != NULL) return -1;
        NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        NSString *tag = [[NSString alloc] initWithData:marker encoding:NSUTF8StringEncoding];
        if (text == nil || tag == nil) return -1;
        *value = strdup(text.UTF8String); *revision = strdup(tag.UTF8String);
        return (*value != NULL && *revision != NULL) ? 0 : -1;
    } @catch (NSException *exception) { (void)exception; return -1; }}
}
int synkies_keychain_write(const char *service, const char *profile, const char *expected, const char *value, const char *revision) {
    @autoreleasepool { @try {
        NSData *data = [[NSString stringWithUTF8String:value] dataUsingEncoding:NSUTF8StringEncoding];
        NSData *tag = [[NSString stringWithUTF8String:revision] dataUsingEncoding:NSUTF8StringEncoding];
        if (data == nil || data.length > 32768 || tag.length != 36) return -1;
        OSStatus status;
        if (expected == NULL) {
            NSMutableDictionary *q = query(service, profile, NULL);
            q[(__bridge id)kSecValueData] = data;
            q[(__bridge id)kSecAttrGeneric] = tag;
#if !TARGET_OS_OSX
            q[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
#endif
            status = SecItemAdd((__bridge CFDictionaryRef)q, NULL);
        } else {
            NSDictionary *attributes = @{(__bridge id)kSecValueData: data, (__bridge id)kSecAttrGeneric: tag};
            status = SecItemUpdate((__bridge CFDictionaryRef)query(service, profile, expected), (__bridge CFDictionaryRef)attributes);
        }
        if (status == errSecDuplicateItem || status == errSecItemNotFound) return 1;
        return status == errSecSuccess ? 0 : -1;
    } @catch (NSException *exception) { (void)exception; return -1; }}
}
int synkies_keychain_delete(const char *service, const char *profile, const char *expected) {
    @autoreleasepool { @try {
        if (expected == NULL) return -1;
        OSStatus status = SecItemDelete((__bridge CFDictionaryRef)query(service, profile, expected));
        if (status == errSecItemNotFound) return 1;
        return status == errSecSuccess ? 0 : -1;
    } @catch (NSException *exception) { (void)exception; return -1; }}
}
void synkies_keychain_free(char *value) { free(value); }
