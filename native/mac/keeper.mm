// Keeps the Claude key in the person's keychain.
// For a program without a certificate of Apple, macOS remembers by its exact build who may read an entry of the keychain. A new version of Slipstream is a new build, so after every update it would ask for the Mac password.
// That is why this small program keeps the entry. It never changes: the finished, signed file native/mac/keeper goes as it is into every version. Whoever builds it anew makes macOS ask everybody once more.
// It answers only to Slipstream itself: the program that started it has to be ours, with our signature, and no older than the first version without doors for others.
// What counts is what that program was at the moment when it started this one. A process can turn into another program and stay the same process: somebody else could start the keeper, hold on to the pipe and then turn into Slipstream. macOS counts these changes, and every process remembers the count of the one that started it. Where macOS does not say (older ones), nobody gets anything, and the app keeps the key the way the system offers it to everybody.
// Usage: keeper get|put|del <name of the entry>. The key comes and goes through a pipe, never as a word of a command. Ends with 0 = done, 44 = no such entry, 77 = not for the one who asks, 50 = macOS said no (why: on stderr).
#import <Foundation/Foundation.h>
#import <Security/Security.h>
#include <bsm/libbsm.h>
#include <libproc.h>
#include <string>
#include <unistd.h>

struct Life { uint8_t image[16]; uint64_t id, parent; int32_t version, parentVersion; uint64_t rest[2]; };  // what the kernel says about a process, flavour 17
static bool ours() {
  Life me{}; const pid_t who = getppid(); if (who <= 1 || proc_pidinfo(getpid(), 17, 0, &me, sizeof me) != (int)sizeof me || me.parentVersion <= 0) return false; audit_token_t t{}; t.val[5] = (unsigned)who; t.val[7] = (unsigned)me.parentVersion;
  SecCodeRef code = nullptr; SecRequirementRef want = nullptr; bool ok = false; NSData* d = [NSData dataWithBytes:&t length:sizeof t];
  if (SecCodeCopyGuestWithAttributes(nullptr, (__bridge CFDictionaryRef)@{(__bridge id)kSecGuestAttributeAudit: d}, kSecCSDefaultFlags, &code) == errSecSuccess && SecRequirementCreateWithString(CFSTR("identifier \"site.sideways.slipstream\" and certificate leaf = H\"3f7c9457ceafa9a89e4619179152f593ab32718c\" and info[CFBundleShortVersionString] >= \"1.1.1\""), kSecCSDefaultFlags, &want) == errSecSuccess) ok = SecCodeCheckValidity(code, kSecCSDefaultFlags, want) == errSecSuccess;
  if (code) CFRelease(code); if (want) CFRelease(want); return ok && getppid() == who;
}
static int said(OSStatus o) { if (o == errSecSuccess) return 0; if (o == errSecItemNotFound) return 44; fprintf(stderr, "%d", (int)o); return 50; }

int main(int c, char** v) {
  @autoreleasepool {
    if (c != 3) return 64; if (!ours()) return 77; const std::string what = v[1]; NSString* name = @(v[2]); if (!name.length) return 64;
    NSDictionary* entry = @{(__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword, (__bridge id)kSecAttrService: @"Slipstream", (__bridge id)kSecAttrAccount: name};
    if (what == "get") {
      NSMutableDictionary* q = [entry mutableCopy]; q[(__bridge id)kSecReturnData] = @YES; CFTypeRef d = nullptr; const OSStatus o = SecItemCopyMatching((__bridge CFDictionaryRef)q, &d); if (o != errSecSuccess) return said(o);
      NSData* b = CFBridgingRelease(d); size_t at = 0; while (at < b.length) { const ssize_t n = write(1, (const char*)b.bytes + at, b.length - at); if (n <= 0) return 74; at += (size_t)n; } return 0;
    }
    if (what == "put") {
      NSMutableData* b = [NSMutableData data]; char x[4096]; ssize_t n; while ((n = read(0, x, sizeof x)) > 0) { [b appendBytes:x length:(size_t)n]; if (b.length > 65536) return 64; } if (!b.length) return 64;
      OSStatus o = SecItemUpdate((__bridge CFDictionaryRef)entry, (__bridge CFDictionaryRef)@{(__bridge id)kSecValueData: b}); if (o == errSecSuccess) return 0;
      if (o != errSecItemNotFound) SecItemDelete((__bridge CFDictionaryRef)entry);  /* an entry that somebody else has made */
      NSMutableDictionary* a = [entry mutableCopy]; a[(__bridge id)kSecValueData] = b; a[(__bridge id)kSecAttrLabel] = @"Slipstream: Claude key"; return said(SecItemAdd((__bridge CFDictionaryRef)a, nullptr));
    }
    if (what == "del") return said(SecItemDelete((__bridge CFDictionaryRef)entry));
    return 64;
  }
}
