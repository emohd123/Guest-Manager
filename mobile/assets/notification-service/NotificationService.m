#import "NotificationService.h"

// iTicket: shows the picture sent with a push (Expo push "richContent.image") on iPhone.
// Looks for an image URL in the payload under _richContent / richContent / image,
// at the top level or inside "body" (Expo puts the data there), downloads it and attaches it.
@interface NotificationService ()
@property (nonatomic, strong) void (^contentHandler)(UNNotificationContent *contentToDeliver);
@property (nonatomic, strong) UNMutableNotificationContent *bestAttemptContent;
@end

@implementation NotificationService

static NSString *ITFindImageURL(id node, int depth) {
  if (depth > 4 || node == nil) return nil;
  if ([node isKindOfClass:[NSString class]]) {
    NSString *s = (NSString *)node;
    // "body" can arrive as a JSON string.
    if ([s hasPrefix:@"{"]) {
      NSData *data = [s dataUsingEncoding:NSUTF8StringEncoding];
      id parsed = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
      return ITFindImageURL(parsed, depth + 1);
    }
    return nil;
  }
  if (![node isKindOfClass:[NSDictionary class]]) return nil;
  NSDictionary *dict = (NSDictionary *)node;
  for (NSString *key in @[@"_richContent", @"richContent"]) {
    id rich = dict[key];
    if ([rich isKindOfClass:[NSDictionary class]] && [rich[@"image"] isKindOfClass:[NSString class]]) return rich[@"image"];
    if ([rich isKindOfClass:[NSString class]]) { NSString *found = ITFindImageURL(rich, depth + 1); if (found) return found; }
  }
  id image = dict[@"image"];
  if ([image isKindOfClass:[NSString class]] && [image hasPrefix:@"http"]) return image;
  for (NSString *key in @[@"body", @"data", @"experienceId"]) {
    NSString *found = ITFindImageURL(dict[key], depth + 1);
    if (found) return found;
  }
  return nil;
}

- (void)didReceiveNotificationRequest:(UNNotificationRequest *)request withContentHandler:(void (^)(UNNotificationContent * _Nonnull))contentHandler {
  self.contentHandler = contentHandler;
  self.bestAttemptContent = [request.content mutableCopy];

  NSString *urlString = ITFindImageURL(request.content.userInfo, 0);
  NSURL *url = urlString ? [NSURL URLWithString:urlString] : nil;
  if (!url) { contentHandler(self.bestAttemptContent); return; }

  NSURLSessionDownloadTask *task = [[NSURLSession sharedSession] downloadTaskWithURL:url completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
    if (location && !error) {
      NSString *ext = url.pathExtension.length ? url.pathExtension : @"jpg";
      NSURL *target = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:[[NSUUID UUID].UUIDString stringByAppendingPathExtension:ext]];
      [[NSFileManager defaultManager] moveItemAtURL:location toURL:target error:nil];
      UNNotificationAttachment *attachment = [UNNotificationAttachment attachmentWithIdentifier:@"image" URL:target options:nil error:nil];
      if (attachment) self.bestAttemptContent.attachments = @[attachment];
    }
    self.contentHandler(self.bestAttemptContent);
  }];
  [task resume];
}

- (void)serviceExtensionTimeWillExpire {
  self.contentHandler(self.bestAttemptContent);
}

@end
