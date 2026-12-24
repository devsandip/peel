#import <Foundation/Foundation.h>
#import <dispatch/dispatch.h>
#import <CommonCrypto/CommonDigest.h>
#include <stdint.h>
#include <string.h>
// Public configuration namespace only. No credential or note material is accepted here.
int32_t synkies_public_profile(const uint8_t *input, size_t length, char *output, size_t capacity) {
    if (input == NULL || output == NULL || length == 0 || length > 16384 || capacity < 44) return 0;
    @autoreleasepool {
        @try {
            unsigned char digest[CC_SHA256_DIGEST_LENGTH];
            if (CC_SHA256(input, (CC_LONG)length, digest) == NULL) return 0;
            NSString *encoded = [[NSData dataWithBytes:digest length:sizeof(digest)] base64EncodedStringWithOptions:0];
            encoded = [[[encoded stringByReplacingOccurrencesOfString:@"+" withString:@"-"] stringByReplacingOccurrencesOfString:@"/" withString:@"_"] stringByReplacingOccurrencesOfString:@"=" withString:@""];
            const char *text = encoded.UTF8String;
            if (text == NULL || strlen(text) != 43) return 0;
            memcpy(output, text, 44);
            return 1;
        } @catch (__unused NSException *exception) { return 0; }
    }
}
typedef void (*SynkiesHttpReply)(uint64_t, const char *);
static const NSUInteger bodyLimit = 640 * 1024;
@interface SynkiesHttpTask : NSObject <NSURLSessionDataDelegate, NSURLSessionTaskDelegate>
@property(nonatomic) uint64_t generation;
@property(nonatomic) SynkiesHttpReply reply;
@property(atomic, strong) NSURLSession *session;
@property(atomic, strong) NSURLSessionDataTask *task;
@property(nonatomic, strong) NSMutableData *data;
@property(nonatomic, strong) NSString *target;
@property(nonatomic, strong) NSHTTPURLResponse *response;
@property(nonatomic) BOOL finished;
- (void)finish:(BOOL)success;
@end
static NSMutableDictionary<NSNumber *, SynkiesHttpTask *> *active;
@implementation SynkiesHttpTask
- (void)finish:(BOOL)success {
    if (self.finished) return;
    self.finished = YES;
    NSString *encoded = nil;
    if (success && self.response != nil) {
        NSString *contentType = nil;
        NSString *contentLength = nil;
        for (id key in self.response.allHeaderFields) {
            NSString *name = [[key description] lowercaseString];
            NSString *value = [self.response.allHeaderFields[key] description];
            if ([name isEqualToString:@"content-type"]) contentType = value;
            if ([name isEqualToString:@"content-length"]) contentLength = value;
        }
        if (contentType.length <= 256 && contentLength.length <= 20) {
            NSDictionary *result = @{@"url":self.target, @"status":@(self.response.statusCode), @"contentType":contentType ?: NSNull.null, @"contentLength":contentLength ?: NSNull.null, @"bodyBase64":[self.data base64EncodedStringWithOptions:0]};
            NSData *json = [NSJSONSerialization dataWithJSONObject:result options:0 error:NULL];
            if (json.length <= 900 * 1024) encoded = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        }
    }
    [self.session invalidateAndCancel];
    dispatch_async(dispatch_get_main_queue(), ^{
        BOOL current = active[@(self.generation)] == self;
        if (current) [active removeObjectForKey:@(self.generation)];
        self.session = nil;
        self.task = nil;
        if (current) self.reply(self.generation, encoded == nil ? NULL : encoded.UTF8String);
    });
}
- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveResponse:(NSURLResponse *)response completionHandler:(void (^)(NSURLSessionResponseDisposition))completionHandler {
    (void)session; (void)task;
    if (![response isKindOfClass:NSHTTPURLResponse.class] || response.expectedContentLength > (int64_t)bodyLimit || ![response.URL.absoluteString isEqualToString:self.target]) { completionHandler(NSURLSessionResponseCancel); [self finish:NO]; return; }
    NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
    if (http.statusCode < 200 || http.statusCode >= 600 || (http.statusCode >= 300 && http.statusCode < 400)) { completionHandler(NSURLSessionResponseCancel); [self finish:NO]; return; }
    self.response = http;
    completionHandler(NSURLSessionResponseAllow);
}
- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveData:(NSData *)data {
    (void)session; (void)task;
    if (self.finished) return;
    if (data.length > bodyLimit - self.data.length) { [self finish:NO]; return; }
    [self.data appendData:data];
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))completionHandler {
    (void)session; (void)task; (void)response; (void)request;
    completionHandler(nil); [self finish:NO];
}
- (void)URLSession:(NSURLSession *)session didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))completionHandler {
    (void)session;
    if ([challenge.protectionSpace.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust]) completionHandler(NSURLSessionAuthChallengePerformDefaultHandling, nil);
    else completionHandler(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition, NSURLCredential *))completionHandler {
    (void)session; (void)task;
    if ([challenge.protectionSpace.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust]) completionHandler(NSURLSessionAuthChallengePerformDefaultHandling, nil);
    else completionHandler(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    (void)session; (void)task;
    [self finish:error == nil];
}
@end
void synkies_http_start(uint64_t generation, const char *rawRequest, SynkiesHttpReply reply) {
    @autoreleasepool {
        @try {
            if (!NSThread.isMainThread) { reply(generation,NULL); return; }
            if (active == nil) active = [NSMutableDictionary new];
            if (active.count >= 8 || active[@(generation)] != nil) { reply(generation,NULL); return; }
            NSData *json = [[NSString stringWithUTF8String:rawRequest] dataUsingEncoding:NSUTF8StringEncoding];
            NSDictionary *input = [NSJSONSerialization JSONObjectWithData:json options:0 error:NULL];
            NSURL *url = [NSURL URLWithString:input[@"url"]];
            if (url == nil) { reply(generation,NULL); return; }
            NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10];
            request.HTTPMethod = input[@"method"];
            request.HTTPShouldHandleCookies = NO;
            request.allHTTPHeaderFields = input[@"headers"];
            id body = input[@"body"];
            if ([body isKindOfClass:NSString.class]) request.HTTPBody = [body dataUsingEncoding:NSUTF8StringEncoding];
            NSURLSessionConfiguration *configuration = NSURLSessionConfiguration.ephemeralSessionConfiguration;
            configuration.HTTPCookieStorage = nil;
            configuration.HTTPShouldSetCookies = NO;
            configuration.URLCredentialStorage = nil;
            configuration.URLCache = nil;
            configuration.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
            configuration.timeoutIntervalForRequest = 10;
            configuration.timeoutIntervalForResource = 10;
            NSOperationQueue *queue = [NSOperationQueue new]; queue.maxConcurrentOperationCount = 1;
            SynkiesHttpTask *handler = [SynkiesHttpTask new];
            handler.generation = generation; handler.reply = reply; handler.data = [NSMutableData new]; handler.target = input[@"url"];
            handler.session = [NSURLSession sessionWithConfiguration:configuration delegate:handler delegateQueue:queue];
            handler.task = [handler.session dataTaskWithRequest:request];
            active[@(generation)] = handler;
            [handler.task resume];
        } @catch (NSException *exception) {
            (void)exception;
            SynkiesHttpTask *handler = active[@(generation)];
            [active removeObjectForKey:@(generation)];
            [handler.session invalidateAndCancel];
            handler.session = nil; handler.task = nil;
            reply(generation,NULL);
        }
    }
}
void synkies_http_cancel(uint64_t generation) {
    if (!NSThread.isMainThread) return;
    SynkiesHttpTask *handler = active[@(generation)];
    [active removeObjectForKey:@(generation)];
    [handler.session invalidateAndCancel];
}
