@import AuthenticationServices;
#import <Foundation/Foundation.h>
#import <TargetConditionals.h>
#import <dispatch/dispatch.h>
#if TARGET_OS_OSX
#import <AppKit/AppKit.h>
#else
#import <UIKit/UIKit.h>
#endif
#include <stdint.h>

typedef void (*SynkiesAuthReply)(uint64_t, const char *, int);
@interface SynkiesAuthPresentation : NSObject <ASWebAuthenticationPresentationContextProviding>
@property(nonatomic, strong) ASPresentationAnchor anchor;
@end
@implementation SynkiesAuthPresentation
- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session {
    (void)session;
    return self.anchor;
}
@end
static ASWebAuthenticationSession *activeSession;
static SynkiesAuthPresentation *activePresentation;
static uint64_t activeGeneration;

// Rust schedules these entry points on the app's main thread.
void synkies_auth_browser_start(uint64_t generation, const char *rawURL, const char *rawScheme, SynkiesAuthReply reply) {
    @autoreleasepool {
        @try {
        if (![NSThread isMainThread] || activeSession != nil) { reply(generation, NULL, 1); return; }
        NSURL *url = [NSURL URLWithString:[NSString stringWithUTF8String:rawURL]];
        NSString *scheme = [NSString stringWithUTF8String:rawScheme];
        ASPresentationAnchor anchor = nil;
#if TARGET_OS_OSX
        anchor = NSApplication.sharedApplication.keyWindow ?: NSApplication.sharedApplication.mainWindow;
#else
        for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
            if (scene.activationState != UISceneActivationStateForegroundActive || ![scene isKindOfClass:UIWindowScene.class]) continue;
            for (UIWindow *window in ((UIWindowScene *)scene).windows) {
                if (window.isKeyWindow) { anchor = window; break; }
            }
            if (anchor != nil) break;
        }
#endif
        if (url == nil || scheme == nil || anchor == nil) { reply(generation, NULL, 1); return; }
        activeGeneration = generation;
        ASWebAuthenticationSessionCompletionHandler completion = ^(NSURL *callback, NSError *error) {
            void (^finish)(void) = ^{
                if (activeGeneration != generation) return;
                activeSession = nil;
                activePresentation = nil;
                activeGeneration = 0;
                NSString *text = callback.absoluteString;
                if (error != nil || text == nil || [text lengthOfBytesUsingEncoding:NSUTF8StringEncoding] > 8192) {
                    reply(generation, NULL, 1);
                } else {
                    reply(generation, text.UTF8String, 0);
                }
            };
            if (NSThread.isMainThread) finish();
            else dispatch_async(dispatch_get_main_queue(), finish);
        };
        if (@available(iOS 17.4, macOS 14.4, *)) {
            activeSession = [[ASWebAuthenticationSession alloc] initWithURL:url callback:[ASWebAuthenticationSessionCallback callbackWithCustomScheme:scheme] completionHandler:completion];
        } else {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
            activeSession = [[ASWebAuthenticationSession alloc] initWithURL:url callbackURLScheme:scheme completionHandler:completion];
#pragma clang diagnostic pop
        }
        activePresentation = [SynkiesAuthPresentation new];
        activePresentation.anchor = anchor;
        activeSession.presentationContextProvider = activePresentation;
        activeSession.prefersEphemeralWebBrowserSession = YES;
        if (![activeSession start]) {
            activeSession = nil;
            activePresentation = nil;
            activeGeneration = 0;
            reply(generation, NULL, 1);
        }
        } @catch (NSException *exception) {
            (void)exception;
            activeSession = nil;
            activePresentation = nil;
            activeGeneration = 0;
            reply(generation, NULL, 1);
        }
    }
}
void synkies_auth_browser_cancel(uint64_t generation) {
    if (![NSThread isMainThread] || activeGeneration != generation) return;
    ASWebAuthenticationSession *session = activeSession;
    activeSession = nil;
    activePresentation = nil;
    activeGeneration = 0;
    [session cancel];
}
