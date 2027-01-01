// Keeps the Claude key in the person's keychain.
// For a program without a certificate of Apple, macOS remembers by its exact build who may read an entry of the keychain. A new version of Slipstream is a new build, so after every update it would ask for the Mac password.
// That is why this small program keeps the entry. It never changes: the finished, signed file native/mac/keeper goes as it is into every version. Whoever builds it anew makes macOS ask everybody once more.
// It answers only to Slipstream itself: the program that started it has to be ours, with our signature.
// Usage: keeper get|put|del <name of the entry>. The key comes and goes through a pipe, never as a word of a command. Ends with 0 = done, 44 = no such entry, 77 = not for the one who asks, 50 = macOS said no (why: on stderr).
#import <Foundation/Foundation.h>
#import <Security/Security.h>
#include <string>
#include <unistd.h>

static bool ours(pid_t who) {
  SecCodeRef code = nullptr; SecRequirementRef want = nullptr; bool ok = false;
  if (who > 1 && SecCodeCopyGuestWithAttributes(nullptr, (__bridge CFDictionaryRef)@{(__bridge id)kSecGuestAttributePid: @(who)}, kSecCSDefaultFlags, &code) == errSecSuccess && SecRequirementCreateWithString(CFSTR("identifier \"site.sideways.slipstream\" and certificate leaf = H\"3f7c9457ceafa9a89e4619179152f593ab32718c\""), kSecCSDefaultFlags, &want) == errSecSuccess) ok = SecCodeCheckValidity(code, kSecCSDefaultFlags, want) == errSecSuccess;
  if (code) CFRelease(code); if (want) CFRelease(want); return ok && getppid() == who;
}
static int said(OSStatus o) { if (o == errSecSuccess) return 0; if (o == errSecItemNotFound) return 44; fprintf(stderr, "%d", (int)o); return 50; }

int main(int c, char** v) {
  @autoreleasepool {
    if (c != 3) return 64; if (!ours(getppid())) return 77; const std::string what = v[1]; NSString* name = @(v[2]); if (!name.length) return 64;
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
