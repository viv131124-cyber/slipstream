// Says where a file is, in the two ways in which the Finder remembers the picture behind a window: as an alias and as a bookmark. Used only while the disk image is made. Prints both as base64, one per line.
#import <CoreServices/CoreServices.h>
#import <Foundation/Foundation.h>
#include <dlfcn.h>
#include <iostream>
int main(int argc, char** argv) {
  @autoreleasepool {
    if (argc < 2) return 2; NSURL* u = [NSURL fileURLWithFileSystemRepresentation:argv[1] isDirectory:NO relativeToURL:nil]; FSRef r; if (!CFURLGetFSRef((__bridge CFURLRef)u, &r)) return 3;
    typedef OSErr (*NewAlias)(const FSRef*, const FSRef*, AliasHandle*); NewAlias f = (NewAlias)dlsym(RTLD_DEFAULT, "FSNewAlias"); typedef Size (*AliasSize)(AliasHandle); AliasSize g = (AliasSize)dlsym(RTLD_DEFAULT, "GetAliasSize"); AliasHandle a = nullptr; if (!f || !g || f(nullptr, &r, &a) != noErr || !a) return 4;
    NSData* one = [NSData dataWithBytes:*a length:(NSUInteger)g(a)]; NSError* e = nil; NSData* two = [u bookmarkDataWithOptions:NSURLBookmarkCreationSuitableForBookmarkFile includingResourceValuesForKeys:nil relativeToURL:nil error:&e]; if (!two) { std::cerr << e.localizedDescription.UTF8String << std::endl; return 5; }
    std::cout << [one base64EncodedStringWithOptions:0].UTF8String << "\n" << [two base64EncodedStringWithOptions:0].UTF8String << std::endl; return 0;
  }
}
