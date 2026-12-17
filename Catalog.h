#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import "Listen.h"

@interface Catalog : NSObject<WKNavigationDelegate,WKUIDelegate,WKDownloadDelegate>
@property (weak) NSWindow *window;
@property (copy) void (^result)(NSString *,id);
@property WKWebView *web;
@property NSWindow *panel;
@property ListenPanel *listener;
@property NSString *mode,*script,*expected,*kind,*suggestion;
@property NSArray *items;
@property NSDictionary *pendingLead;
@property NSString *guidePath,*lookup;
@property NSTimer *timer;
@property WKDownload *download;
@property NSURL *destination;
@property BOOL evaluating,opened,resumed,committed,retriedSearch;
@property NSInteger ticks,authTicks;
@end

@implementation Catalog
-(void)closePanel {
    if(_panel.sheetParent)[_window endSheet:_panel];
    [_panel orderOut:nil];
    [_web removeFromSuperview];
    _panel=nil;
}
-(void)cancel {
    [_timer invalidate];_timer=nil;
    [_download cancel:nil];_download=nil;
    [self closePanel];
    [_web stopLoading];
    if(_mode)[_web loadHTMLString:@"" baseURL:nil];
    if(_destination)[NSFileManager.defaultManager removeItemAtURL:_destination error:nil];
    _lookup=nil;_destination=nil;_pendingLead=nil;_guidePath=nil;_suggestion=nil;_mode=nil;_resumed=NO;_expected=nil;_opened=NO;_evaluating=NO;
}
-(void)unlink {
    [self cancel];_web=nil;_items=nil;
    WKWebsiteDataStore *store=WKWebsiteDataStore.defaultDataStore;
    NSSet *types=WKWebsiteDataStore.allWebsiteDataTypes;
    [store fetchDataRecordsOfTypes:types completionHandler:^(NSArray<WKWebsiteDataRecord *> *records){
        NSMutableArray *ccli=[NSMutableArray new];
        for(WKWebsiteDataRecord *r in records)if([r.displayName isEqual:@"ccli.com"]||[r.displayName hasSuffix:@".ccli.com"])[ccli addObject:r];
        [store removeDataOfTypes:types forDataRecords:ccli completionHandler:^{self.result(@"accountCCLI",@NO);}];
    }];
}
-(void)stop:(id)sender {
    [self cancel];
    self.result(@"sessionError",@"Sign in to CCLI to search SongSelect.");
}
-(BOOL)checkingSession {return [_mode isEqual:@"login"]||[_mode isEqual:@"account"];}
-(void)resetSessionCheck {
    NSString *path=_expected,*guide=_guidePath;
    [self cancel];_expected=path;_guidePath=guide;
}
-(void)error:(NSString *)text {
    if(_lookup){[self cancel];return;}
    if([_mode isEqual:@"probe"]){[self cancel];self.result(@"sessionError",text);return;}
    if(self.checkingSession){
        [self resetSessionCheck];
        self.result(@"sessionError",text);
        return;
    }
    NSDictionary *lead=_pendingLead;
    [self cancel];
    if(lead){self.result(@"incoming",@[lead]);return;}
    self.result([_kind isEqual:@"vocal"]?@"vocalError":@"catalogStatus",text);
}
-(void)show:(NSString *)title {
    if(_panel)return;
    NSRect box=NSMakeRect(0,0,MIN(1000,_window.contentView.bounds.size.width-36),MIN(750,_window.contentView.bounds.size.height-48));
    _panel=[[NSWindow alloc]initWithContentRect:box styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    _panel.title=title;_panel.releasedWhenClosed=NO;
    [_web removeFromSuperview];_web.frame=NSMakeRect(0,0,box.size.width,box.size.height-46);
    [_panel.contentView addSubview:_web];
    NSButton *close=[NSButton buttonWithTitle:@"Cancel" target:self action:@selector(stop:)];
    close.frame=NSMakeRect(box.size.width-92,box.size.height-38,80,28);
    close.keyEquivalent=@"\033";[_panel.contentView addSubview:close];
    NSButton *retry=[NSButton buttonWithTitle:@"Retry" target:self action:@selector(retrySignIn:)];
    retry.frame=NSMakeRect(box.size.width-178,box.size.height-38,80,28);
    [_panel.contentView addSubview:retry];
    self.result(@"catalogStatus",@"Finish signing in to CCLI in the sign-in window.");
    NSTextField *text=[NSTextField labelWithString:title];
    text.frame=NSMakeRect(17,box.size.height-33,box.size.width-198,22);
    [_panel.contentView addSubview:text];
    [_window beginSheet:_panel completionHandler:nil];
}
-(void)begin:(NSString *)mode url:(NSURL *)url {
    _retriedSearch=NO;_committed=NO;_mode=mode;_ticks=0;_authTicks=0;_evaluating=NO;_opened=NO;
    if(!_web){
        WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
        cfg.websiteDataStore=WKWebsiteDataStore.defaultDataStore;
        _web=[[WKWebView alloc]initWithFrame:NSMakeRect(0,0,960,700) configuration:cfg];
        _web.navigationDelegate=self;_web.UIDelegate=self;
    }
    if([mode isEqual:@"login"])self.result(@"checkingSession",@"Checking your CCLI session before search…");
    if(!_script)_script=[NSString stringWithContentsOfURL:[NSBundle.mainBundle URLForResource:@"songselect" withExtension:@"js"] encoding:NSUTF8StringEncoding error:nil];
    if(!_script){[self error:@"The SongSelect component is missing."];return;}
    _timer=[NSTimer scheduledTimerWithTimeInterval:([mode isEqual:@"download"]?0.1:0.35) target:self selector:@selector(poll:) userInfo:nil repeats:YES];
    [_web loadRequest:[NSURLRequest requestWithURL:url]];
}
-(void)query:(NSString *)query listen:(BOOL)listen {
    if(!query.length||query.length>500)return;
    NSURLComponents *u=[NSURLComponents componentsWithString:listen?@"https://www.youtube.com/results":@"https://songselect.ccli.com/search/results"];
    NSURLQueryItem *q=[NSURLQueryItem queryItemWithName:listen?@"search_query":@"search" value:query];
    u.queryItems=listen?@[q]:@[q,[NSURLQueryItem queryItemWithName:@"cat" value:@"all"]];
    u.percentEncodedQuery=[u.percentEncodedQuery stringByReplacingOccurrencesOfString:@"+" withString:@"%2B"];
    if(listen){
        if(!_listener)_listener=[ListenPanel new];
        _listener.chartWindow=_window;
        __weak Catalog *owner=self;
        _listener.transport=^(id data){Catalog *catalog=owner;if(catalog)catalog.result(@"transport",data);};
        [_listener search:u.URL];
        return;
    }
    [self cancel];_items=nil;_kind=nil;
    [self begin:@"search" url:u.URL];
}
-(void)signIn {
    if(_pendingLead){[self error:@""];return;}
    [self resetSessionCheck];
    [self begin:@"login" url:[NSURL URLWithString:@"https://songselect.ccli.com/"]];
}
-(void)retrySignIn:(id)sender { [self signIn]; }
-(void)select:(NSUInteger)index song:(NSString *)song {
    if(index>=_items.count)return;
    NSDictionary *entry=_items[index];
    if(![entry[@"id"] isEqual:song])return;
    NSString *path=entry[@"path"];
    if(![path hasPrefix:[NSString stringWithFormat:@"/songs/%@/",song]]||[path containsString:@".."])return;
    [self cancel];_kind=entry[@"type"];
    if([entry[@"hasGuide"] boolValue])_guidePath=[path stringByAppendingString:@"/viewchordsheet"];
    _expected=[path stringByAppendingString:[_kind isEqual:@"lead"]?@"/viewleadsheet":@"/viewchordsheet"];
    [self loadChart];
}
-(void)checkVocal:(NSString *)number {
    if(_mode||!number.length||number.length>12||[number rangeOfCharacterFromSet:NSCharacterSet.decimalDigitCharacterSet.invertedSet].location!=NSNotFound)return;
    [self query:number listen:NO];_lookup=number;
}
-(void)openVocal:(NSString *)path {
    if(![path isKindOfClass:NSString.class]||[path rangeOfString:@"^/songs/[0-9]+/[A-Za-z0-9_-]+$" options:NSRegularExpressionSearch].location==NSNotFound){
        self.result(@"vocalError",@"Look up this song in SongSelect to refresh its vocal sheet.");return;
    }
    [self cancel];_kind=@"vocal";
    _expected=[path stringByAppendingString:@"/viewvocalsheet"];
    [self loadChart];
}
-(void)loadChart {
    self.result(@"catalogStatus",[_kind isEqual:@"vocal"]?@"Opening the vocal sheet…":@"Opening your SongSelect chart…");
    [self begin:@"download" url:[NSURL URLWithString:[@"https://songselect.ccli.com" stringByAppendingString:_expected]]];
}
-(void)webView:(WKWebView *)v didCommitNavigation:(WKNavigation *)navigation {
    if(v==_web&&[v.URL.host isEqual:@"songselect.ccli.com"]&&(!self.downloading||[v.URL.path isEqual:_expected]))_committed=YES;
}
-(void)poll:(NSTimer *)timer {
    if(timer!=_timer)return;
    if(_pendingLead&&++_ticks*timer.timeInterval>10.5){[self error:@""];return;}
    if(_download){
        if([_kind isEqual:@"vocal"]&&++_ticks*timer.timeInterval>35)[self error:@"Vocal sheet download timed out."];
        return;
    }
    BOOL login=self.checkingSession;
    if(login&&_panel&&!_web.loading&&[_web.URL.host isEqual:@"profile.ccli.com"]){
        _ticks=0;
        return;
    }
    if(!_pendingLead&&++_ticks*timer.timeInterval>21){
        if(!login&&[_kind isEqual:@"vocal"]){[self error:@"SongSelect didn’t return the vocal sheet."];return;}
        if(login){[self error:@"CCLI didn’t finish checking your session. Retry sign-in to continue."];return;}
        [self error:[_mode isEqual:@"search"]?@"SongSelect took too long to return results. Try searching again.":@"SongSelect did not supply the chart. Check sign-in and your sheet access, then retry."];
        return;
    }
    if(_evaluating||([_mode isEqual:@"waiting"]&&_ticks%10))return;
    if(_web.loading&&!(_committed&&([_web.title isEqual:@"Error"]||(self.downloading&&![_kind isEqual:@"vocal"])))){_authTicks=0;return;}
    if(login&&!_panel&&++_authTicks*timer.timeInterval>=1.4){
        if([_web.URL.host isEqual:@"profile.ccli.com"]){
            _evaluating=YES;
            [_web callAsyncJavaScript:_script arguments:@{@"mode":@"remember"} inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld completionHandler:^(id data,NSError *err){
                if(self.timer!=timer)return;
                self.evaluating=NO;
                if(!self.web.loading&&[self.web.URL.host isEqual:@"profile.ccli.com"])[self show:@"Sign in to CCLI · Your session stays on this Mac"];
            }];
            return;
        }
        if(![_web.URL.host isEqual:@"songselect.ccli.com"])[self show:@"Sign in to CCLI · Your session stays on this Mac"];
    }
    if([_mode isEqual:@"probe"]&&[_web.URL.host isEqual:@"profile.ccli.com"]){[self cancel];self.result(@"accountCCLI",@NO);return;}
    if(![_web.URL.host isEqual:@"songselect.ccli.com"])return;
    _evaluating=YES;
    [_web callAsyncJavaScript:_script arguments:@{@"mode":_mode,@"expected":_expected?:@"",@"opened":@(_opened)} inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld completionHandler:^(NSDictionary *data,NSError *err){
        if(self.timer!=timer)return;
        self.evaluating=NO;
        if(err||![data isKindOfClass:NSDictionary.class])return;
        NSString *state=data[@"state"];
        if([state isEqual:@"probe"]){[self cancel];self.result(@"accountCCLI",data[@"signedIn"]);return;}
        if([state isEqual:@"serviceError"]){
            if([self.mode isEqual:@"search"]&&!self.retriedSearch&&!self.lookup){
                self.retriedSearch=YES;
                self.evaluating=YES;
                self.result(@"catalogStatus",@"SongSelect returned an error. Retrying once…");
                dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{
                    if(self.timer!=timer)return;
                    self.committed=NO;
                    [self.web reloadFromOrigin];
                    self.evaluating=NO;
                });
            }else [self error:@"SongSelect returned an error. Please try again in a moment."];
            return;
        }
        if(self.downloading&&![state isEqual:@"account"])self.authTicks=0;
        if([state isEqual:@"results"]){
            if(self.lookup){
                NSString *number=self.lookup;[self cancel];
                for(NSDictionary *entry in data[@"results"]){
                    if([entry[@"id"] isEqual:number]&&[entry[@"hasVocal"] boolValue]&&[data[@"signedIn"] boolValue])
                        self.result(@"vocalAvailable",entry);
                }
                return;
            }
            if(![data[@"signedIn"] boolValue]){[self signIn];return;}
            self.items=data[@"results"];[self cancel];self.result(@"matches",data);
        }else if([state isEqual:@"account"]){
            if(++self.authTicks*timer.timeInterval<1.4)return;
            if(self.resumed)[self error:@"CCLI could not confirm chart access. Check your SongSelect account and try again."];
            else [self signIn];
        }else if([state isEqual:@"signingIn"]){
            self.mode=@"account";self.authTicks=0;
            self.result(@"checkingSession",@"Opening CCLI sign-in…");
        }else if([state isEqual:@"connected"]){
            NSString *path=self.expected,*guide=self.guidePath;
            [self cancel];self.result(@"connected",@YES);
            if(path){self.resumed=YES;self.expected=path;self.guidePath=guide;[self loadChart];}
        }else if([state isEqual:@"menu"])self.opened=YES;
        else if([state isEqual:@"requested"]){
            self.mode=@"waiting";self.ticks=0;
            self.suggestion=[NSString stringWithFormat:@"Song-%@-%@.pdf",self.kind,data[@"key"]?:@""];
            self.result(@"catalogStatus",[self.kind isEqual:@"vocal"]?@"Downloading harmonies…":@"Downloading your chart…");
        }
    }];
}
-(BOOL)permits:(NSURL *)u {
    if(![u.scheme isEqual:@"https"]||u.user||u.password)return NO;
    NSString *h=u.host.lowercaseString;
    return [h isEqual:@"ccli.com"]||[h hasSuffix:@".ccli.com"];
}
-(BOOL)downloading {return [_mode isEqual:@"download"]||[_mode isEqual:@"waiting"];}
-(void)webView:(WKWebView *)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))done {
    NSURL *url=a.request.URL;
    if(v==_web&&[url.absoluteString isEqual:@"about:blank"]){done(WKNavigationActionPolicyAllow);return;}
    if(v!=_web||!_mode){done(WKNavigationActionPolicyCancel);return;}
    if(self.downloading&&[url.scheme isEqual:@"data"]&&[v.URL.host isEqual:@"songselect.ccli.com"]&&[v.URL.path isEqual:_expected]){
        done(WKNavigationActionPolicyCancel);
        NSString *src=url.absoluteString;
        if(src.length>24000000){[self error:@"Chart exceeds the 16 MB limit."];return;}
        NSRange split=[src rangeOfString:@","];
        if(split.location==NSNotFound||split.location>2048)return;
        NSString *meta=[src substringToIndex:split.location].lowercaseString;
        if(![meta containsString:@"base64"])return;
        NSString *encoded=[[src substringFromIndex:NSMaxRange(split)] stringByRemovingPercentEncoding];
        if(![encoded hasPrefix:@"JVBERi"]){if([meta containsString:@"pdf"])[self error:@"SongSelect returned an invalid PDF. Please retry."];return;}
        NSData *pdf=[[NSData alloc]initWithBase64EncodedString:encoded options:NSDataBase64DecodingIgnoreUnknownCharacters];
        [self receivePDF:pdf];
        return;
    }
    BOOL blob=[url.absoluteString hasPrefix:@"blob:https://songselect.ccli.com/"];
    if(self.downloading&&(blob||a.shouldPerformDownload)&&[v.URL.host isEqual:@"songselect.ccli.com"]&&(blob||[url.scheme isEqual:@"https"])){
        done(WKNavigationActionPolicyDownload);return;
    }
    if(a.targetFrame&&!a.targetFrame.mainFrame){done(WKNavigationActionPolicyAllow);return;}
    if(![self permits:url]){done(WKNavigationActionPolicyCancel);return;}
    if(self.downloading&&![url.host isEqual:@"songselect.ccli.com"]){
        if(_pendingLead){done(WKNavigationActionPolicyCancel);[self error:@""];return;}
        if(_resumed){done(WKNavigationActionPolicyCancel);[self error:@"CCLI could not confirm chart access. Check your SongSelect account and try again."];return;}
        _mode=@"account";_authTicks=0;_ticks=0;
        self.result(@"checkingSession",@"Sign in to CCLI to continue downloading.");
    }
    if(!a.targetFrame){done(WKNavigationActionPolicyCancel);[v loadRequest:a.request];return;}
    done(WKNavigationActionPolicyAllow);
}
-(void)webView:(WKWebView *)v decidePolicyForNavigationResponse:(WKNavigationResponse *)r decisionHandler:(void (^)(WKNavigationResponsePolicy))done {
    if(v==_web&&self.downloading&&[r.response.MIMEType isEqual:@"application/pdf"])done(WKNavigationResponsePolicyDownload);
    else done(WKNavigationResponsePolicyAllow);
}
-(void)webView:(WKWebView *)v navigationAction:(WKNavigationAction *)a didBecomeDownload:(WKDownload *)d { [self take:d web:v]; }
-(void)webView:(WKWebView *)v navigationResponse:(WKNavigationResponse *)r didBecomeDownload:(WKDownload *)d { [self take:d web:v]; }
-(void)take:(WKDownload *)d web:(WKWebView *)v {
    if(v!=_web||_download||!self.downloading){[d cancel:nil];return;}
    _download=d;d.delegate=self;
}
-(void)download:(WKDownload *)d decideDestinationUsingResponse:(NSURLResponse *)r suggestedFilename:(NSString *)name completionHandler:(void (^)(NSURL *))done {
    if(d!=_download||r.expectedContentLength>16000000){done(nil);if(d==_download)[self error:@"Chart exceeds the 16 MB limit."];return;}
    NSString *last=name.lastPathComponent;
    if(![last.pathExtension.lowercaseString isEqual:@"pdf"])last=[NSString stringWithFormat:@"Song-%@-chart.pdf",_kind];
    _destination=[NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:@"pdf"]]];
    _suggestion=last;
    done(_destination);
}
-(void)downloadDidFinish:(WKDownload *)d {
    if(d!=_download)return;
    NSNumber *size=nil;[_destination getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
    NSData *pdf=(size&&size.longValue<=16000000)?[NSData dataWithContentsOfURL:_destination]:nil;
    [self receivePDF:pdf];
}
-(void)receivePDF:(NSData *)pdf {
    if(pdf.length>16000000){[self error:@"Chart exceeds the 16 MB limit."];return;}
    if(pdf.length<5||memcmp(pdf.bytes,"%PDF-",5)!=0){[self error:@"SongSelect did not return a PDF. Check your subscription and try again."];return;}
    NSString *name=_suggestion?:[NSString stringWithFormat:@"Song-%@-chart.pdf",_kind];
    NSMutableDictionary *file=[@{@"name":name,@"bytes":[pdf base64EncodedStringWithOptions:0]} mutableCopy];
    if([_kind isEqual:@"vocal"]){
        file[@"path"]=_expected.stringByDeletingLastPathComponent;
        _download=nil;[self cancel];self.result(@"vocalPDF",file);return;
    }
    for(NSDictionary *entry in _items){
        if([entry[@"hasVocal"] boolValue]&&[entry[@"path"] isEqual:_expected.stringByDeletingLastPathComponent])
            file[@"vocalPath"]=entry[@"path"];
    }
    NSDictionary *lead=_pendingLead;
    NSString *guide=_guidePath;
    _download=nil;[self cancel];
    if(guide){
        _pendingLead=file;_expected=guide;_kind=@"chords";
        self.result(@"catalogStatus",@"Matching lyric lines to the lead sheet…");
        [self begin:@"download" url:[NSURL URLWithString:[@"https://songselect.ccli.com" stringByAppendingString:guide]]];
        return;
    }
    self.result(@"incoming",lead?@[lead,file]:@[file]);
}
-(void)download:(WKDownload *)d didFailWithError:(NSError *)error resumeData:(NSData *)data {
    if(d==_download)[self error:@"Download failed. Check your connection and try again."];
}
-(void)webViewWebContentProcessDidTerminate:(WKWebView *)v {
    if(v!=_web)return;
    if(_mode&&!_download)[self error:@"SongSelect stopped responding. Please retry."];
    _web=nil;
}
-(void)webView:(WKWebView *)v didFailNavigation:(WKNavigation *)n withError:(NSError *)error {
    [self webView:v didFailProvisionalNavigation:n withError:error];
}
-(void)webView:(WKWebView *)v didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)error {
    if(v==_web&&_mode&&error.code!=NSURLErrorCancelled&&![error.domain isEqual:WKErrorDomain]&&!_download)[self error:@"Couldn’t connect. Check your internet connection and retry."];
}
@end
