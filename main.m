#import <Cocoa/Cocoa.h>
#import <PDFKit/PDFKit.h>
#import <CoreImage/CoreImage.h>
#import "Catalog.h"
#import <Sparkle/Sparkle.h>

static NSFileManager *fm;
static NSURL *root,*projects,*exports;
static BOOL testing;
static NSURL *child(NSURL *dir,NSString *name){return [dir URLByAppendingPathComponent:name];}
static BOOL mkdirp(NSURL *dir,NSError **err){return [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:err];}
static NSData *makePDF(NSArray *pages){
    NSMutableData *data=[NSMutableData data];
    CGDataConsumerRef dst=CGDataConsumerCreateWithCFData((__bridge CFMutableDataRef)data);
    CGRect box=CGRectMake(0,0,612,792);
    CGContextRef c=CGPDFContextCreate(dst,&box,NULL);
    CGDataConsumerRelease(dst);
    for(NSArray *rows in pages){
        CGPDFContextBeginPage(c,NULL);
        CGContextTranslateCTM(c,0,792);
        CGContextScaleCTM(c,1,-1);
        [NSGraphicsContext saveGraphicsState];
        [NSGraphicsContext setCurrentContext:[NSGraphicsContext graphicsContextWithCGContext:c flipped:YES]];
        for(NSDictionary *r in rows){
            for(NSDictionary *v in r[@"runs"]){
                BOOL b=[v[@"b"] boolValue],i=[v[@"i"] boolValue];
                NSString *name=b?(i?@"Arial-BoldItalicMT":@"Arial-BoldMT"):(i?@"Arial-ItalicMT":@"ArialMT");
                NSFont *font=[NSFont fontWithName:name size:[v[@"z"] doubleValue]]?:[NSFont systemFontOfSize:12];
                NSDictionary *style=@{NSFontAttributeName:font,NSForegroundColorAttributeName:NSColor.blackColor,NSUnderlineStyleAttributeName:@([v[@"u"] boolValue])};
                [v[@"t"] drawAtPoint:NSMakePoint(72+[v[@"x"] doubleValue],[r[@"y"] doubleValue]) withAttributes:style];
            }
        }
        [NSGraphicsContext restoreGraphicsState];
        CGPDFContextEndPage(c);
    }
    CGPDFContextClose(c);CGContextRelease(c);
    return data;
}
static NSData *makeWord(NSString *xml,NSString *footer,NSError **error){
    NSURL *tmp=child(root,NSUUID.UUID.UUIDString);
    if(!mkdirp(tmp,error))return nil;
    @try {
        NSString *types=@"<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>";
        NSString *rels=@"<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>";
        NSMutableDictionary *files=[@{@"_rels/.rels":rels,@"word/document.xml":xml} mutableCopy];
        if(footer.length){
            types=[types stringByReplacingOccurrencesOfString:@"</Types>" withString:@"<Override PartName=\"/word/footer1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml\"/></Types>"];
            files[@"word/_rels/document.xml.rels"]=@"<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rFooter\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer\" Target=\"footer1.xml\"/></Relationships>";
            files[@"word/footer1.xml"]=footer;
        }
        files[@"[Content_Types].xml"]=types;
        for(NSString *n in files){
            NSURL *u=child(tmp,n);
            if(!mkdirp(u.URLByDeletingLastPathComponent,error)||![files[n] writeToURL:u atomically:YES encoding:NSUTF8StringEncoding error:error])return nil;
        }
        NSTask *zip=[NSTask new];
        zip.executableURL=[NSURL fileURLWithPath:@"/usr/bin/zip"];
        zip.currentDirectoryURL=tmp;
        zip.arguments=[@[@"-q",@"-X",@"chart.zip"] arrayByAddingObjectsFromArray:files.allKeys];
        if(![zip launchAndReturnError:error])return nil;
        [zip waitUntilExit];
        return [NSData dataWithContentsOfURL:child(tmp,@"chart.zip") options:0 error:error];
    } @finally {[fm removeItemAtURL:tmp error:nil];}
}

#import "Library.h"
#import "Planning.h"

@interface Master:NSObject<NSApplicationDelegate,WKScriptMessageHandlerWithReply,WKScriptMessageHandler,WKNavigationDelegate,WKUIDelegate>
@property NSWindow *window;
@property WKWebView *view;
@property Catalog *catalog;
@property Planning *planning;
@property NSPanel *markings;
@property SPUStandardUpdaterController *updates;
@property NSArray<NSURL *> *libraryFiles;
@property NSUInteger scan;
@end
@implementation Master
-(void)updateMarkingsAppearance {
    if(!_markings)return;
    _markings.appearance=_window.appearance;
    PDFView *pdf=(PDFView *)_markings.contentView;
    BOOL invert=[[NSUserDefaults.standardUserDefaults stringForKey:@"ChartAppearance"] isEqual:@"full"];
    pdf.documentView.wantsLayer=YES;
    pdf.documentView.contentFilters=invert?@[[CIFilter filterWithName:@"CIColorInvert"]]:@[];
}
-(void)send:(NSString *)action data:(id)obj{
    [_view callAsyncJavaScript:@"return window.receive(action,data)" arguments:@{@"action":action,@"data":obj?:@""} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id x,NSError *e){if(e)NSLog(@"%@",e.localizedDescription);}];
}
-(void)fail:(NSString *)message{[self send:@"error" data:message];}
-(void)applicationDidFinishLaunching:(NSNotification *)note{
    fm=NSFileManager.defaultManager;
    testing=[NSProcessInfo.processInfo.arguments containsObject:@"--verify"];
    root=testing?[NSURL fileURLWithPath:fm.currentDirectoryPath]:child([fm URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject,@"ChartPro");
    projects=child(root,@"Songs");exports=child(root,@"Exports");
    NSError *err=nil;
    if(!mkdirp(projects,&err)||!mkdirp(exports,&err)){[NSApp presentError:err];[NSApp terminate:nil];return;}
    if(!testing)_updates=[[SPUStandardUpdaterController alloc] initWithStartingUpdater:YES updaterDelegate:nil userDriverDelegate:nil];
    NSMenu *menu=[NSMenu new];
    for(NSString *title in @[@"ChartPro",@"File",@"Edit",@"Window"]){
        NSMenu *sub=[[NSMenu alloc]initWithTitle:title];
        [menu addItemWithTitle:title action:nil keyEquivalent:@""].submenu=sub;
        if([title isEqual:@"File"]){
            [sub addItemWithTitle:@"New Song…" action:@selector(newSong:) keyEquivalent:@"n"].target=self;
            [sub addItemWithTitle:@"Open…" action:@selector(openChart:) keyEquivalent:@"o"].target=self;
            [sub addItemWithTitle:@"Accounts…" action:@selector(accounts:) keyEquivalent:@""].target=self;
            [sub addItemWithTitle:@"Build Presentation…" action:@selector(buildPro:) keyEquivalent:@""].target=self;
            [sub addItemWithTitle:@"Build Folders…" action:@selector(buildFolders:) keyEquivalent:@""].target=self;
            [sub addItemWithTitle:@"Close Chart" action:@selector(closeChart:) keyEquivalent:@""].target=self;
        }else if([title isEqual:@"Edit"]){
            for(NSString *name in @[@"Undo",@"Redo",@"Cut",@"Copy",@"Paste",@"Select All"]){
                NSString *cmd=[name isEqual:@"Select All"]?@"selectAll":name.lowercaseString;
                NSMenuItem *item=[sub addItemWithTitle:name action:NSSelectorFromString([cmd stringByAppendingString:@":"]) keyEquivalent:@{@"Undo":@"z",@"Redo":@"Z",@"Cut":@"x",@"Copy":@"c",@"Paste":@"v",@"Select All":@"a"}[name]];
                item.target=nil;
            }
        }else if([title isEqual:@"Window"]){
            [sub addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
            [sub addItemWithTitle:@"Close" action:@selector(performClose:) keyEquivalent:@"w"];
        }else{
            [sub addItemWithTitle:@"About ChartPro" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
            [sub addItemWithTitle:@"Check for Updates…" action:@selector(checkForUpdates:) keyEquivalent:@""].target=_updates;
            [sub addItem:NSMenuItem.separatorItem];
            [sub addItemWithTitle:@"Hide ChartPro" action:@selector(hide:) keyEquivalent:@"h"];
            [sub addItemWithTitle:@"Quit ChartPro" action:@selector(terminate:) keyEquivalent:@"q"];
        }
    }
    NSApp.mainMenu=menu;
    NSRect screen=NSScreen.mainScreen.visibleFrame;
    _window=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,MIN(1250,screen.size.width-30),MIN(880,screen.size.height-60)) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskResizable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
    _window.title=@"ChartPro";_window.minSize=NSMakeSize(870,615);
    _window.releasedWhenClosed=NO;
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    [config.userContentController addScriptMessageHandler:self name:@"master"];
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"storage"];
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"planning"];
    _view=[[WKWebView alloc]initWithFrame:_window.contentView.bounds configuration:config];
    _view.navigationDelegate=self;_view.UIDelegate=self;
    _window.contentView=_view;
    _catalog=[Catalog new];_catalog.window=_window;
    __weak Master *owner=self;
    _catalog.result=^(NSString *event,id data){[owner send:event data:data];};
    NSURL *url=[NSBundle.mainBundle URLForResource:@"index" withExtension:@"html"];
    [_view loadFileURL:url allowingReadAccessToURL:url.URLByDeletingLastPathComponent];
    [_window center];if(!testing){[_window makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];}
}
-(NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if(!_view||_view.loading||testing)return NSTerminateNow;
    if(!_window.visible)[_window makeKeyAndOrderFront:nil];
    [_view callAsyncJavaScript:@"return await window.prepareToQuit()" arguments:@{} inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(NSNumber *ok,NSError *error){
        if(error)[self fail:@"Couldn’t check unsaved changes. Save the chart before quitting."];
        [sender replyToApplicationShouldTerminate:!error&&ok.boolValue];
    }];
    return NSTerminateLater;
}
-(BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible{
    if(!visible)[_window makeKeyAndOrderFront:nil];
    return YES;
}
-(void)webView:(WKWebView *)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))done{
    done(a.request.URL.isFileURL&&[a.request.URL.lastPathComponent isEqual:@"index.html"]?WKNavigationActionPolicyAllow:WKNavigationActionPolicyCancel);
}
-(void)newSong:(id)sender {[self send:@"newSong" data:nil];}
-(void)closeChart:(id)sender {[self send:@"closeChart" data:nil];}
-(void)accounts:(id)sender {[self send:@"accounts" data:nil];}
-(void)buildPro:(id)sender {[self send:@"presenter" data:nil];}
-(void)buildFolders:(id)sender {[self send:@"folders" data:nil];}
-(void)openChart:(id)sender {[self send:@"openChart" data:nil];}
-(void)webView:(WKWebView *)v runOpenPanelWithParameters:(WKOpenPanelParameters *)params initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))done{
    [self chooseChartFiles:done];
}
-(void)chooseChartFiles:(void (^)(NSArray<NSURL *> *))done {
    NSOpenPanel *panel=NSOpenPanel.openPanel;panel.allowsMultipleSelection=YES;
    panel.message=@"Choose a Word chart, PDF, ChordPro or ChartPro file. You can select a lead sheet and a matching chord chart together.";
    panel.directoryURL=[fm URLsForDirectory:NSDownloadsDirectory inDomains:NSUserDomainMask].firstObject;
    [panel beginSheetModalForWindow:_window completionHandler:^(NSModalResponse r){done(r==NSModalResponseOK?panel.URLs:nil);}];
}
-(void)incoming:(NSArray<NSURL *> *)urls{
    NSMutableArray *files=[NSMutableArray array];
    for(NSURL *u in urls){
        NSNumber *size;[u getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
        if(!size||size.longValue>16000000)continue;
        NSData *d=[NSData dataWithContentsOfURL:u];if(d)[files addObject:@{@"name":u.lastPathComponent,@"bytes":[d base64EncodedStringWithOptions:0]}];
    }
    if(files.count!=urls.count){[self fail:@"Couldn’t read the file. Check access and the 16 MB size limit."];return;}
    [self send:@"incoming" data:files];
}
-(void)scanFolder{
    NSURL *folder=[NSUserDefaults.standardUserDefaults URLForKey:@"ChartsFolder"];
    NSUInteger scan=++_scan;
    _libraryFiles=@[];
    if(!folder){[self send:@"sources" data:@{@"folder":@"",@"names":@[]}];return;}
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        BOOL unavailable=NO;
        NSArray *files=chartFiles(folder,&unavailable);
        NSMutableArray *names=[NSMutableArray array];
        for(NSURL *u in files)[names addObject:[u.path substringFromIndex:folder.path.length+(![folder.path hasSuffix:@"/"])]];
        dispatch_async(dispatch_get_main_queue(),^{
            if(self.scan!=scan)return;
            self.libraryFiles=files;
            [self send:@"sources" data:@{@"folder":folder.path.stringByAbbreviatingWithTildeInPath,@"names":names,@"unavailable":@(unavailable)}];
        });
    });
}
-(void)chooseFolder{
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.canChooseFiles=NO;panel.canChooseDirectories=YES;panel.prompt=@"Use folder";
    panel.message=@"Show charts in this folder and its subfolders. Edits are saved separately in Documents/ChartPro.";
    [panel beginSheetModalForWindow:_window completionHandler:^(NSModalResponse r){
        if(r!=NSModalResponseOK)return;
        [NSUserDefaults.standardUserDefaults setURL:panel.URL forKey:@"ChartsFolder"];
        [self send:@"folderChosen" data:nil];
    }];
}
-(void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)msg replyHandler:(void (^)(id,NSString *))reply {
    if(!msg.frameInfo.mainFrame||![msg.frameInfo.request.URL isFileURL]){reply(nil,@"Invalid save request.");return;}
    if([msg.name isEqual:@"planning"]){
        if(testing){reply(nil,@"Offline test.");return;}
        if(!_planning){_planning=[Planning new];_planning.window=_window;}
        [_planning handle:msg.body reply:reply];return;
    }
    if(msg.body[@"trash"]){
        NSString *identifier=msg.body[@"trash"];
        NSUUID *uid=[identifier isKindOfClass:NSString.class]?[[NSUUID alloc]initWithUUIDString:identifier]:nil;
        if(!uid){reply(nil,@"Invalid chart identifier.");return;}
        NSError *error=nil;
        if(!trashChart(uid,&error)){reply(nil,error.localizedDescription?:@"Could not move this chart to the Trash.");return;}
        reply(@YES,nil);return;
    }
    NSDictionary *s=msg.body[@"song"];
    NSUUID *uid=[[NSUUID alloc]initWithUUIDString:s[@"id"]];
    if(!uid){reply(nil,@"Invalid chart identifier.");return;}
    NSError *error=nil;
    NSData *chart=[NSJSONSerialization dataWithJSONObject:s options:NSJSONWritingPrettyPrinted error:&error];
    if(!chart){reply(nil,error.localizedDescription);return;}
    NSString *pdf=msg.body[@"pdf"];
    NSURL *source=child(projects,[uid.UUIDString stringByAppendingString:@".pdf"]);
    if(pdf.length){
        NSData *data=[[NSData alloc]initWithBase64EncodedString:pdf options:0];
        if(data.length<5||data.length>16000000||memcmp(data.bytes,"%PDF-",5)||![data writeToURL:source options:NSDataWritingWithoutOverwriting error:&error]){
            reply(nil,@"Couldn’t save the original lead sheet.");return;
        }
    }
    NSString *vocal=msg.body[@"vocal"];
    NSURL *arrangement=child(projects,[uid.UUIDString stringByAppendingString:@".vocal.pdf"]);
    if(vocal.length){
        NSData *data=[[NSData alloc]initWithBase64EncodedString:vocal options:0];
        if(data.length<5||data.length>16000000||memcmp(data.bytes,"%PDF-",5)||![data writeToURL:arrangement options:NSDataWritingWithoutOverwriting error:&error]){
            if(pdf.length)[fm removeItemAtURL:source error:nil];
            reply(nil,@"Couldn’t save the vocal sheet.");return;
        }
    }
    if(![chart writeToURL:child(projects,[uid.UUIDString stringByAppendingString:@".chart"]) options:NSDataWritingAtomic error:&error]){
        if(pdf.length)[fm removeItemAtURL:source error:nil];
        if(vocal.length)[fm removeItemAtURL:arrangement error:nil];
        reply(nil,error.localizedDescription);return;
    }
    reply(@YES,nil);
}
-(void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)msg{
    if(!msg.frameInfo.mainFrame||![msg.frameInfo.request.URL isFileURL])return;
    NSDictionary *m=msg.body;NSString *op=m[@"op"];
    NSError *e=nil;
    if([op isEqual:@"serviceType"]){
        [NSUserDefaults.standardUserDefaults setObject:m[@"id"] forKey:@"LastServiceType"];return;
    }
    if([op isEqual:@"ready"])[self send:@"serviceType" data:[NSUserDefaults.standardUserDefaults stringForKey:@"LastServiceType"]?:@""];
    if([op isEqual:@"appearance"]||[op isEqual:@"ready"]){
        NSUserDefaults *prefs=NSUserDefaults.standardUserDefaults;
        if([op isEqual:@"appearance"]){
            if(![@[@"light",@"moon",@"full"] containsObject:m[@"mode"]])return;
            [prefs setObject:m[@"mode"] forKey:@"ChartAppearance"];
        }
        NSString *mode=[prefs stringForKey:@"ChartAppearance"]?:@"light";
        _window.appearance=[NSAppearance appearanceNamed:[mode isEqual:@"light"]?NSAppearanceNameAqua:NSAppearanceNameDarkAqua];
        _catalog.listener.appearance=_window.appearance;
        [self updateMarkingsAppearance];
        [self send:@"appearance" data:mode];
        if([op isEqual:@"appearance"])return;
    }
    if([op isEqual:@"ready"]||[op isEqual:@"library"]){
        if(testing){NSMutableArray *a=[NSMutableArray new];for(NSString *path in [NSProcessInfo.processInfo.arguments subarrayWithRange:NSMakeRange(2,NSProcessInfo.processInfo.arguments.count-2)])[a addObject:[NSURL fileURLWithPath:path]];[self send:@"test" data:@YES];[self incoming:a];return;}
        NSMutableArray *list=[NSMutableArray array];
        for(NSURL *u in [fm contentsOfDirectoryAtURL:projects includingPropertiesForKeys:nil options:0 error:&e]){
            if(![u.pathExtension isEqual:@"chart"])continue;
            NSData *d=[NSData dataWithContentsOfURL:u];
            NSDictionary *s=d?[NSJSONSerialization JSONObjectWithData:d options:0 error:nil]:nil;
            if([s isKindOfClass:NSDictionary.class]&&s[@"title"]){
                NSMutableDictionary *entry=[s mutableCopy];
                entry[@"hasLead"]=@([fm fileExistsAtPath:[[u.URLByDeletingPathExtension URLByAppendingPathExtension:@"pdf"] path]]);
                entry[@"hasVocal"]=@([fm fileExistsAtPath:[[u.URLByDeletingPathExtension URLByAppendingPathExtension:@"vocal.pdf"] path]]);
                [list addObject:entry];
            }
        }
        [self send:op data:list];
        if([op isEqual:@"library"])[self scanFolder];
        else if(![NSUserDefaults.standardUserDefaults boolForKey:@"Welcomed"]&&![NSUserDefaults.standardUserDefaults URLForKey:@"ChartsFolder"])[self send:@"welcome" data:nil];
    }else if([op isEqual:@"welcomed"]){
        [NSUserDefaults.standardUserDefaults setBool:YES forKey:@"Welcomed"];
    }else if([op isEqual:@"openChart"]){
        [self chooseChartFiles:^(NSArray<NSURL *> *urls){
            if(urls.count)[self incoming:urls];
        }];
    }else if([op isEqual:@"chooseFolder"])[self chooseFolder];
    else if([op isEqual:@"forgetFolder"]){
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"ChartsFolder"];
        [self scanFolder];
    }else if([op isEqual:@"sourceFile"]){
        NSUInteger i=[m[@"index"] unsignedIntegerValue];
        if(i>=_libraryFiles.count||![_libraryFiles[i].lastPathComponent isEqual:m[@"name"]]){[self fail:@"Reopen the library to refresh the file list."];return;}
        [self incoming:@[_libraryFiles[i]]];
    }else if([op isEqual:@"wordFile"]){
        NSData *data=[[NSData alloc]initWithBase64EncodedString:m[@"bytes"] options:0];
        if(!data.length||data.length>16000000){[self fail:@"Choose a Word chart under 16 MB."];return;}
        NSArray *lines=wordLines(data,[m[@"name"] pathExtension].lowercaseString,&e);
        if(lines)[self send:@"wordRows" data:@{@"name":m[@"name"],@"rows":lines}];
        else [self fail:@"Couldn’t open this Word document. Try saving it as an unprotected DOCX."];
        return;
    }else if([op isEqual:@"readLead"]||[op isEqual:@"readVocal"]){
        BOOL vocal=[op isEqual:@"readVocal"];
        NSUUID *uid=[[NSUUID alloc]initWithUUIDString:m[@"id"]];
        if(!uid)return;
        NSURL *url=child(projects,[uid.UUIDString stringByAppendingString:vocal?@".vocal.pdf":@".pdf"]);
        NSData *data=[NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:&e];
        [self send:vocal?@"vocalPDF":@"original" data:@{@"id":m[@"id"],@"bytes":data.length<=16000000?[data base64EncodedStringWithOptions:0]?:@"":@""}];
    }else if([op isEqual:@"folder"]){[NSWorkspace.sharedWorkspace openURL:root];}
    else if([op isEqual:@"stop"]){[_catalog cancel];}
    else if([op isEqual:@"markings"]){
        if(!_markings){
            NSURL *url=[NSBundle.mainBundle URLForResource:@"Rhythmic Markings" withExtension:@"pdf"];
            PDFDocument *doc=url?[[PDFDocument alloc]initWithURL:url]:nil;
            if(!doc){[self fail:@"Could not open the rhythmic markings reference."];return;}
            CGFloat h=MIN(800,(_window.screen?:NSScreen.mainScreen).visibleFrame.size.height-60);
            _markings=[[NSPanel alloc]initWithContentRect:NSMakeRect(0,0,h*612/792,h) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
            _markings.title=@"Rhythmic Markings Key Chart";
            _markings.releasedWhenClosed=NO;
            PDFView *pdf=[[PDFView alloc]initWithFrame:_markings.contentView.bounds];
            _markings.contentView=pdf;pdf.document=doc;pdf.autoScales=YES;
            [self updateMarkingsAppearance];
            [_markings center];
        }
        [_markings makeKeyAndOrderFront:nil];
    }
    else if([op isEqual:@"closePlayer"]){[_catalog.listener close];}
    else if([op isEqual:@"transport"]){[_catalog.listener control:m];}
    else if([op isEqual:@"search"]||[op isEqual:@"listen"]){[_catalog query:m[@"query"] listen:[op isEqual:@"listen"]];}
    else if([op isEqual:@"checkCCLI"]){[_catalog cancel];[_catalog begin:@"probe" url:[NSURL URLWithString:@"https://songselect.ccli.com/"]];}
    else if([op isEqual:@"unlinkCCLI"])[_catalog unlink];
    else if([op isEqual:@"signin"]){[_catalog signIn];}
    else if([op isEqual:@"checkVocal"])[_catalog checkVocal:m[@"number"]];
    else if([op isEqual:@"openVocal"])[_catalog openVocal:m[@"path"]];
    else if([op isEqual:@"choose"]){[_catalog select:[m[@"index"] unsignedIntegerValue] song:m[@"id"]];}
    else if([op isEqual:@"export"]){
        NSString *name=[m[@"title"] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        name=[[name componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/:\n\r"]] componentsJoinedByString:@"-"];
        if(name.length==0||[name hasPrefix:@"."]||[name lengthOfBytesUsingEncoding:NSUTF8StringEncoding]>210){[self fail:@"Use a shorter title without a leading dot."];return;}
        NSMutableArray *out=[NSMutableArray new];
        for(NSDictionary *f in m[@"files"]){
            NSString *ext=f[@"word"]?@"docx":@"pdf";
            NSString *stem=[NSString stringWithFormat:@"%@ (%@)",name,[f[@"acoustic"] boolValue]?@"ACOUSTIC":@"BAND"];
            NSURL *url=child(exports,[stem stringByAppendingPathExtension:ext]);
            for(int i=2;[fm fileExistsAtPath:url.path];i++)url=child(exports,[NSString stringWithFormat:@"%@ %d.%@",stem,i,ext]);
            NSData *d=f[@"word"]?makeWord(f[@"word"],f[@"footer"],&e):makePDF(f[@"pages"]);
            if(!d||![d writeToURL:url options:NSDataWritingWithoutOverwriting error:&e])break;
            [out addObject:url];
        }
        if(!e&&out.count){
            [self send:@"done" data:@{@"files":[out valueForKey:@"lastPathComponent"],@"word":m[@"open"],@"id":m[@"id"]}];
            if(testing)return;
            NSWorkspace *ws=NSWorkspace.sharedWorkspace;
            NSURL *word=[ws URLForApplicationWithBundleIdentifier:@"com.microsoft.Word"];
            if([m[@"open"] boolValue]&&word)[ws openURLs:out withApplicationAtURL:word configuration:NSWorkspaceOpenConfiguration.configuration completionHandler:^(NSRunningApplication *app,NSError *error){if(error)[self fail:error.localizedDescription];}];
            else [ws activateFileViewerSelectingURLs:out];
        }
    }else if(testing&&[op isEqual:@"verified"]){printf("Export OK\n");exit(0);}
    else if([op isEqual:@"error"]){NSLog(@"%@",m[@"text"]);if(testing)exit(1);}
    if(e)[self fail:e.localizedDescription];
}
@end
int main(int argc,char **argv){@autoreleasepool{
    NSApplication *app=NSApplication.sharedApplication;Master *delegate=[Master new];
    app.delegate=delegate;[app setActivationPolicy:NSApplicationActivationPolicyRegular];[app run];
}return 0;}
