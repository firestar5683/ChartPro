#import <WebKit/WebKit.h>

static NSString *recordingID(NSURL *url){
    if(![url.scheme isEqual:@"https"]||![@[@"www.youtube.com",@"m.youtube.com",@"youtube.com",@"music.youtube.com"] containsObject:url.host])return nil;
    NSString *video=nil;
    if([url.path isEqual:@"/watch"]){
        for(NSURLQueryItem *q in [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO].queryItems)
            if([q.name isEqual:@"v"])video=q.value;
    }else if([url.path hasPrefix:@"/shorts/"]||[url.path hasPrefix:@"/live/"])video=url.lastPathComponent;
    return video.length==11&&[video rangeOfString:@"^[a-zA-Z0-9_-]+$" options:NSRegularExpressionSearch].location==0?video:nil;
}

@interface ListenPanel:NSPanel<WKScriptMessageHandler,NSWindowDelegate,WKNavigationDelegate,WKUIDelegate>
@property WKWebView *web;
@property NSURL *results,*watch;
@property NSString *playerHTML;
@property NSButton *backButton,*dockButton,*externalButton;
@property (copy) void (^transport)(id);
@property CGFloat dockOffset;
@property (weak) NSWindow *chartWindow;
@property NSRect floatingFrame;
@end
@implementation ListenPanel
-(BOOL)canBecomeKey{return YES;}
-(instancetype)init{
    self=[super initWithContentRect:NSMakeRect(0,0,760,540) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
    if(self){
        self.delegate=self;self.releasedWhenClosed=NO;self.floatingPanel=YES;
        self.hidesOnDeactivate=NO;self.collectionBehavior=NSWindowCollectionBehaviorFullScreenAuxiliary;
        self.contentMinSize=NSMakeSize(300,320);
        _playerHTML=[NSString stringWithContentsOfURL:[NSBundle.mainBundle URLForResource:@"listen" withExtension:@"html"] encoding:NSUTF8StringEncoding error:nil];
        _backButton=[NSButton buttonWithTitle:@"‹ Results" target:self action:@selector(searchAgain:)];
        _externalButton=[NSButton buttonWithTitle:@"Open in browser ↗" target:self action:@selector(external:)];
        _dockButton=[NSButton buttonWithTitle:@"Dock" target:self action:@selector(toggleDock:)];
        _dockButton.toolTip=@"Attach to the bottom right of ChartPro";
        for(NSButton *button in @[_backButton,_dockButton,_externalButton])button.controlSize=NSControlSizeSmall;
        NSStackView *bar=[NSStackView stackViewWithViews:@[_backButton,_dockButton,_externalButton]];
        bar.distribution=NSStackViewDistributionEqualSpacing;
        bar.spacing=2;
        bar.translatesAutoresizingMaskIntoConstraints=NO;
        [self.contentView addSubview:bar];
        [NSLayoutConstraint activateConstraints:@[
            [bar.leadingAnchor constraintEqualToAnchor:self.contentView.leadingAnchor constant:10],
            [bar.trailingAnchor constraintEqualToAnchor:self.contentView.trailingAnchor constant:-10],
            [bar.topAnchor constraintEqualToAnchor:self.contentView.topAnchor constant:6]
        ]];
        [self center];
    }
    return self;
}
-(void)alignDock:(NSNotification *)note{
    NSWindow *parent=self.parentWindow;
    if(!parent)return;
    NSRect bounds=[parent convertRectToScreen:parent.contentLayoutRect];
    NSRect frame=[self frameRectForContentRect:NSMakeRect(0,0,240,228)];
    frame.origin=NSMakePoint(NSMaxX(bounds)-frame.size.width-12,NSMinY(bounds)+(_dockOffset?:140));
    [self setFrame:frame display:YES];
}
-(void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)m{
    if(self.parentWindow&&m.webView==_web&&m.frameInfo.mainFrame&&_transport&&[m.body isKindOfClass:NSDictionary.class])_transport(m.body);
}
-(void)control:(NSDictionary *)m{
    if(!self.parentWindow)return;
    if(m[@"offset"]){
        _dockOffset=[m[@"offset"] doubleValue];
        [self alignDock:nil];return;
    }
    [_web callAsyncJavaScript:@"dockControl(command,value)" arguments:@{@"command":m[@"command"],@"value":m[@"value"]?:@0} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:nil];
}
-(void)detachPlayer{
    NSWindow *parent=self.parentWindow;
    if(!parent)return;
    [NSNotificationCenter.defaultCenter removeObserver:self name:NSWindowDidResizeNotification object:parent];
    [parent removeChildWindow:self];
    [_web evaluateJavaScript:@"window.setDocked?.(false)" completionHandler:nil];
    if(_transport)_transport(@NO);
    _externalButton.title=@"Open in browser ↗";
    self.contentMinSize=NSMakeSize(300,320);
    self.movable=YES;
    self.styleMask|=NSWindowStyleMaskResizable;
    self.level=NSFloatingWindowLevel;
    _dockButton.title=@"Dock";
    _dockButton.toolTip=@"Attach to the bottom right of ChartPro";
}
-(void)toggleDock:(id)sender{
    if(self.parentWindow){
        [self detachPlayer];
        [self setFrame:[self constrainFrameRect:_floatingFrame toScreen:self.screen] display:YES];
    }else if(_chartWindow&&_watch){
        self.appearance=_chartWindow.appearance;
        _floatingFrame=self.frame;
        self.contentMinSize=NSMakeSize(240,228);
        _externalButton.title=@"Browser ↗";
        self.movable=NO;
        self.styleMask&=~NSWindowStyleMaskResizable;
        self.level=_chartWindow.level;
        [_chartWindow addChildWindow:self ordered:NSWindowAbove];
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(alignDock:) name:NSWindowDidResizeNotification object:_chartWindow];
        _dockButton.title=@"Pop Out";
        _dockButton.toolTip=@"Return to a floating player";
        [self alignDock:nil];
        [_web evaluateJavaScript:@"window.setDocked?.(true)" completionHandler:nil];
    }
}
-(void)clearWeb{
    [self detachPlayer];
    if(!_web)return;
    if(_watch)[_web.configuration.userContentController removeScriptMessageHandlerForName:@"transport"];
    if(!_watch)[_web removeObserver:self forKeyPath:@"URL"];
    _web.navigationDelegate=nil;_web.UIDelegate=nil;
    [_web stopLoading];[_web removeFromSuperview];_web=nil;
}
-(void)displayVideo:(NSString *)video{
    [self clearWeb];
    _watch=video?[NSURL URLWithString:[@"https://www.youtube.com/watch?v=" stringByAppendingString:video]]:nil;
    self.title=video?@"ChartPro · Listen":@"Choose a recording on YouTube";
    _backButton.hidden=_dockButton.hidden=!video;
    NSRect screen=(self.screen?:NSScreen.mainScreen).visibleFrame;
    NSRect frame=[self frameRectForContentRect:NSMakeRect(0,0,video?356:MIN(780,screen.size.width-20),video?326:MIN(580,screen.size.height-50))];
    frame.origin.x=video?NSMaxX(screen)-frame.size.width-12:NSMidX(screen)-frame.size.width/2;
    frame.origin.y=video?NSMinY(screen)+12:NSMidY(screen)-frame.size.height/2;
    [self setFrame:frame display:YES];
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    cfg.mediaTypesRequiringUserActionForPlayback=video?WKAudiovisualMediaTypeNone:WKAudiovisualMediaTypeAll;
    NSRect bounds=self.contentView.bounds;bounds.size.height-=28;
    if(video)[cfg.userContentController addScriptMessageHandler:self name:@"transport"];
    _web=[[WKWebView alloc]initWithFrame:bounds configuration:cfg];
    _web.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    _web.navigationDelegate=self;_web.UIDelegate=self;
    [self.contentView addSubview:_web];
    if(video){
        NSString *origin=[@"https://" stringByAppendingString:NSBundle.mainBundle.bundleIdentifier.lowercaseString];
        NSString *html=[[_playerHTML stringByReplacingOccurrencesOfString:@"VIDEO_ID" withString:video] stringByReplacingOccurrencesOfString:@"APP_ORIGIN" withString:origin];
        [self toggleDock:nil];
        [_web loadHTMLString:html baseURL:[NSURL URLWithString:origin]];
    }else{
        [_web addObserver:self forKeyPath:@"URL" options:NSKeyValueObservingOptionNew context:NULL];
        [_web loadRequest:[NSURLRequest requestWithURL:_results]];
    }
}
-(void)webView:(WKWebView *)web didFinishNavigation:(WKNavigation *)navigation{
    if(web==_web&&_watch&&self.parentWindow)[web evaluateJavaScript:@"window.setDocked?.(true)" completionHandler:nil];
}
-(void)search:(NSURL *)url{
    if(!_web||![_results isEqual:url]){_results=url;[self displayVideo:nil];}
    [self makeKeyAndOrderFront:nil];
}
-(void)searchAgain:(id)sender{[self displayVideo:nil];}
-(void)external:(id)sender{[self close];[NSWorkspace.sharedWorkspace openURL:_watch?:_results];}
-(void)selectVideo:(NSString *)video from:(WKWebView *)web{
    dispatch_async(dispatch_get_main_queue(),^{if(web==self.web&&!self.watch)[self displayVideo:video];});
}
-(void)observeValueForKeyPath:(NSString *)path ofObject:(id)obj change:(NSDictionary *)change context:(void *)ctx{
    if(obj!=_web){[super observeValueForKeyPath:path ofObject:obj change:change context:ctx];return;}
    NSString *video=recordingID(_web.URL);
    if(video)[self selectVideo:video from:_web];
}
-(void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))done{
    NSURL *url=a.request.URL;
    if(!a.targetFrame||a.targetFrame.mainFrame){
        NSString *video=_watch?nil:recordingID(url);
        if(video){done(WKNavigationActionPolicyCancel);[self selectVideo:video from:web];return;}
        if(!a.targetFrame||(_watch&&a.navigationType==WKNavigationTypeLinkActivated)){
            done(WKNavigationActionPolicyCancel);
            if([url.scheme isEqual:@"https"]&&a.navigationType==WKNavigationTypeLinkActivated)[NSWorkspace.sharedWorkspace openURL:url];
            return;
        }
    }
    done(WKNavigationActionPolicyAllow);
}
-(void)windowDidChangeOcclusionState:(NSNotification *)n{
    if(_watch&&!(self.occlusionState&NSWindowOcclusionStateVisible))[_web evaluateJavaScript:@"window.pausePlayer?.()" completionHandler:nil];
}
-(void)windowWillClose:(NSNotification *)n{[self clearWeb];}
@end
