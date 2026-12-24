#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <Security/Security.h>

typedef void (^PCReply)(id,NSString *);
static NSString *const pcCallback=@"io.github.firestar5683.chartpro://oauth/callback";
static NSString *const pcHost=@"https://api.planningcenteronline.com";
static NSString *pcEncode(NSData *data){
    return [[[[data base64EncodedStringWithOptions:0] stringByReplacingOccurrencesOfString:@"+" withString:@"-"] stringByReplacingOccurrencesOfString:@"/" withString:@"_"] stringByReplacingOccurrencesOfString:@"=" withString:@""];
}
static NSString *pcRandom(void){
    unsigned char bytes[32];
    return SecRandomCopyBytes(kSecRandomDefault,sizeof(bytes),bytes)==errSecSuccess?pcEncode([NSData dataWithBytes:bytes length:sizeof(bytes)]):nil;
}
static NSString *pcQuery(NSDictionary *params){
    NSMutableArray *items=[NSMutableArray array];
    for(NSString *k in params)[items addObject:[NSURLQueryItem queryItemWithName:k value:[params[k] description]]];
    NSURLComponents *c=[NSURLComponents new];c.queryItems=items;
    return [c.percentEncodedQuery stringByReplacingOccurrencesOfString:@"+" withString:@"%2B"];
}
static NSDictionary *pcItem(void){
    return @{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,(__bridge id)kSecAttrService:@"io.github.firestar5683.ChartPro.Services",(__bridge id)kSecAttrAccount:@"Planning Center"};
}
// The file-based login keychain uses the legacy interaction switch.
// Limit it to this synchronous lookup and preserve the caller's setting.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
static OSStatus pcReadSession(CFDictionaryRef query,CFTypeRef *saved,BOOL interactive){
    if(interactive)return SecItemCopyMatching(query,saved);
    Boolean allowed=false;
    if(SecKeychainGetUserInteractionAllowed(&allowed)!=errSecSuccess)return errSecInteractionNotAllowed;
    if(allowed&&SecKeychainSetUserInteractionAllowed(false)!=errSecSuccess)return errSecInteractionNotAllowed;
    @try {return SecItemCopyMatching(query,saved);}
    @finally {if(allowed)SecKeychainSetUserInteractionAllowed(true);}
}
#pragma clang diagnostic pop
@interface Planning : NSObject<ASWebAuthenticationPresentationContextProviding,NSURLSessionTaskDelegate>
@property (weak) NSWindow *window;
@property ASWebAuthenticationSession *auth;
@property NSURLSession *session;
@property NSDictionary *tokens;
@end
@implementation Planning
-(ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session{return self.window;}
-(void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))completionHandler{completionHandler(nil);}
-(NSString *)client{return [NSUserDefaults.standardUserDefaults stringForKey:@"ServicesClientID"]?:[NSBundle.mainBundle objectForInfoDictionaryKey:@"ServicesClientID"]?:@"";}
-(void)request:(NSMutableURLRequest *)r reply:(PCReply)reply {
    if(!_session)_session=[NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration delegate:self delegateQueue:NSOperationQueue.mainQueue];
    [r setValue:@"ChartPro (https://github.com/firestar5683/ChartPro)" forHTTPHeaderField:@"User-Agent"];
    r.timeoutInterval=40;
    [[_session dataTaskWithRequest:r completionHandler:^(NSData *d,NSURLResponse *res,NSError *err){
        NSInteger code=[(NSHTTPURLResponse *)res statusCode];
        if(err){reply(nil,err.localizedDescription);return;}
        id obj=d.length?[NSJSONSerialization JSONObjectWithData:d options:0 error:nil]:nil;
        if(code<200||code>=300||![obj isKindOfClass:NSDictionary.class]){
            NSString *detail=code==401?@"Sign in again.":code==403?@"Check Services song permissions.":code==429?@"Try again in a minute.":@"Check the selected song, arrangement and key.";
            if([r.URL.path isEqual:@"/oauth/token"])detail=@"Disconnect this Mac and sign in again.";
            reply(nil,[NSString stringWithFormat:@"Planning Center (%ld). %@",(long)code,detail]);return;
        }
        reply(obj,nil);
    }] resume];
}
-(void)exchange:(NSDictionary *)payload reply:(PCReply)reply {
    NSMutableURLRequest *r=[NSMutableURLRequest requestWithURL:[NSURL URLWithString:[pcHost stringByAppendingString:@"/oauth/token"]]];
    r.HTTPMethod=@"POST";r.HTTPBody=[NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    [r setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    [self request:r reply:^(NSDictionary *obj,NSString *error){
        if(error||![obj[@"access_token"] isKindOfClass:NSString.class]){reply(nil,error?:@"Sign in again.");return;}
        self.tokens=@{@"access":obj[@"access_token"],@"refresh":obj[@"refresh_token"]?:self.tokens[@"refresh"]?:@"",@"expires":@(NSDate.date.timeIntervalSince1970+([obj[@"expires_in"] doubleValue]?:3600))};
        NSData *data=[NSJSONSerialization dataWithJSONObject:self.tokens options:0 error:nil];
        NSDictionary *value=@{(__bridge id)kSecValueData:data};
        OSStatus s=SecItemUpdate((__bridge CFDictionaryRef)pcItem(),(__bridge CFDictionaryRef)value);
        if(s==errSecItemNotFound){
            NSMutableDictionary *q=[pcItem() mutableCopy];[q addEntriesFromDictionary:value];
            s=SecItemAdd((__bridge CFDictionaryRef)q,NULL);
        }
        if(s!=errSecSuccess){self.tokens=nil;reply(nil,@"Could not save the Planning Center sign-in in Keychain.");return;}
        reply(@YES,nil);
    }];
}
-(void)login:(PCReply)reply {
    NSString *verifier=pcRandom(),*state=pcRandom(),*client=self.client;
    if(!verifier||!state||!client.length||_auth){reply(nil,@"Check Planning Center setup.");return;}
    unsigned char hash[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(verifier.UTF8String,(CC_LONG)verifier.length,hash);
    NSString *challenge=pcEncode([NSData dataWithBytes:hash length:sizeof(hash)]);
    NSString *query=pcQuery(@{@"client_id":client,@"response_type":@"code",@"scope":@"services",@"redirect_uri":pcCallback,@"state":state,@"code_challenge":challenge,@"code_challenge_method":@"S256"});
    NSURL *url=[NSURL URLWithString:[NSString stringWithFormat:@"%@/oauth/authorize?%@",pcHost,query]];
    _auth=[[ASWebAuthenticationSession alloc]initWithURL:url callbackURLScheme:[NSURL URLWithString:pcCallback].scheme completionHandler:^(NSURL *callback,NSError *error){
        dispatch_async(dispatch_get_main_queue(),^{
            self.auth=nil;
            NSURLComponents *parts=[NSURLComponents componentsWithString:callback.absoluteString?:@""];
            NSMutableDictionary *args=[NSMutableDictionary dictionary];
            for(NSURLQueryItem *i in parts.queryItems)args[i.name]=i.value;
            parts.query=nil;
            if(error||![parts.string isEqual:pcCallback]||![state isEqual:args[@"state"]]||![args[@"code"] length]){reply(nil,@"Sign-in cancelled or declined.");return;}
            [self exchange:@{@"client_id":client,@"redirect_uri":pcCallback,@"code":args[@"code"],@"code_verifier":verifier,@"grant_type":@"authorization_code"} reply:reply];
        });
    }];
    _auth.presentationContextProvider=self;
    if(![_auth start]){_auth=nil;reply(nil,@"Unable to open Planning Center sign-in.");}
}
-(void)handle:(NSDictionary *)m reply:(PCReply)reply {
    NSString *op=m[@"op"];
    if([op isEqual:@"proOutput"]){
        NSData *bytes=[[NSData alloc]initWithBase64EncodedString:m[@"bytes"] options:0];
        BOOL pptx=[m[@"powerPoint"] boolValue];
        NSString *ext=pptx?@"pptx":@"pro";
        if(bytes.length<32||bytes.length>12000000||(pptx?memcmp(bytes.bytes,"PK\003\004",4)!=0:((const unsigned char*)bytes.bytes)[0]!=10)){reply(nil,@"Invalid presentation.");return;}
        NSString *stem=[[m[@"name"] componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/:\r\n"]] componentsJoinedByString:@"-"];
        if(!stem.length||[stem hasPrefix:@"."])stem=@"Presentation";
        if(stem.length>100)stem=[stem substringToIndex:100];
        NSURL *file=child(exports,[stem stringByAppendingPathExtension:ext]);
        for(int i=2;[fm fileExistsAtPath:file.path];i++)file=child(exports,[NSString stringWithFormat:@"%@ (%d).%@",stem,i,ext]);
        NSError *error=nil;
        if(![bytes writeToURL:file options:NSDataWritingWithoutOverwriting error:&error]){reply(nil,error.localizedDescription);return;}
        if(pptx||![m[@"open"] boolValue]){reply(@YES,nil);return;}
        NSWorkspace *ws=NSWorkspace.sharedWorkspace;
        NSURL *app=[ws URLForApplicationWithBundleIdentifier:@"com.renewedvision.propresenter"];
        if(!app){reply(@NO,nil);return;}
        [ws openURLs:@[file] withApplicationAtURL:app configuration:NSWorkspaceOpenConfiguration.configuration completionHandler:^(NSRunningApplication *running,NSError *err){
            dispatch_async(dispatch_get_main_queue(),^{reply(@(err==nil),nil);});
        }];
        return;
    }
    if([op isEqual:@"disconnect"]){
        OSStatus s=SecItemDelete((__bridge CFDictionaryRef)pcItem());
        if(s!=errSecSuccess&&s!=errSecItemNotFound){reply(nil,@"Unable to remove the Keychain entry.");return;}
        _tokens=nil;reply(@YES,nil);return;
    }
    BOOL restore=[op isEqual:@"restore"];
    if(restore||[op isEqual:@"status"]){
        if(!_tokens&&self.client.length){
            NSMutableDictionary *q=[pcItem() mutableCopy];q[(__bridge id)kSecReturnData]=@YES;
            CFTypeRef saved=NULL;
            OSStatus status=pcReadSession((__bridge CFDictionaryRef)q,&saved,restore);
            if(!restore&&(status==errSecInteractionNotAllowed||status==errSecAuthFailed||status==errSecUserCanceled)){
                reply(@{@"signedIn":@NO,@"locked":@YES},nil);return;
            }
            if(status==errSecSuccess)_tokens=[NSJSONSerialization JSONObjectWithData:CFBridgingRelease(saved) options:0 error:nil];
            else if(status!=errSecItemNotFound){reply(nil,@"Allow Keychain access to restore Planning Center.");return;}
        }
        reply(@{@"signedIn":@(_tokens!=nil)},nil);return;
    }
    if([op isEqual:@"login"]&&!_tokens){
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"ServicesClientID"];
        [self login:reply];return;
    }
    if(!_tokens){reply(nil,@"Sign in to Planning Center.");return;}
    if([_tokens[@"expires"] doubleValue]<NSDate.date.timeIntervalSince1970+60){
        [self exchange:@{@"client_id":self.client,@"grant_type":@"refresh_token",@"refresh_token":_tokens[@"refresh"]} reply:^(id ok,NSString *error){
            if(error)reply(nil,error);else [self handle:m reply:reply];
        }];return;
    }
    NSString *path=m[@"path"]?:@"";
    BOOL upload=[op isEqual:@"upload"],write=[op isEqual:@"create"];
    NSString *pattern=@"^/songs(/[0-9]+/arrangements(/[0-9]+/keys(/[0-9]+/attachments)?)?)?$";
    BOOL word=[op isEqual:@"folderWord"];
    if(word||[op isEqual:@"folderPDF"]){
        if([path rangeOfString:@"^/(service_types/[0-9]+/plans/[0-9]+/all_attachments|songs/[0-9]+(/arrangements/[0-9]+(/keys/[0-9]+)?)?/attachments)/[0-9]+/open$" options:NSRegularExpressionSearch].location==NSNotFound){reply(nil,@"Invalid plan attachment.");return;}
        NSURL *endpoint=[NSURL URLWithString:[pcHost stringByAppendingFormat:@"/services/v2%@",path]];
        NSMutableURLRequest *request=[NSMutableURLRequest requestWithURL:endpoint];
        request.HTTPMethod=@"POST";
        [request setValue:[@"Bearer " stringByAppendingString:_tokens[@"access"]] forHTTPHeaderField:@"Authorization"];
        [self request:request reply:^(id result,NSString *failure){
            if(failure){reply(nil,failure);return;}
            id link=result[@"data"][@"attributes"][@"attachment_url"];
            NSURL *url=[link isKindOfClass:NSString.class]?[NSURL URLWithString:link]:nil;
            if(![url.scheme isEqual:@"https"]){reply(nil,@"Missing download link.");return;}
            NSURLSessionConfiguration *cfg=NSURLSessionConfiguration.ephemeralSessionConfiguration;
            cfg.timeoutIntervalForRequest=45;
            NSURLSession *download=[NSURLSession sessionWithConfiguration:cfg];
            [[download dataTaskWithURL:url completionHandler:^(NSData *bytes,NSURLResponse *r,NSError *error){
                dispatch_async(dispatch_get_main_queue(),^{
                    if(word){
                        if(error||bytes.length<4||bytes.length>16000000||memcmp(bytes.bytes,"PK",2)!=0){reply(nil,@"Choose a DOCX under 16 MB.");return;}
                        NSError *err=nil;
                        NSArray *lines=wordLines(bytes,@"docx",&err);
                        if(!lines)reply(nil,@"Could not read the Word chart.");
                        else reply(lines,nil);
                    }else if(error||bytes.length>32000000||bytes.length<5||memcmp(bytes.bytes,"%PDF-",5)!=0)
                        reply(nil,@"Could not download the PDF. Choose another file.");
                    else reply([bytes base64EncodedStringWithOptions:0],nil);
                });
            }] resume];
            [download finishTasksAndInvalidate];
        }];return;
    }
    if([op isEqual:@"folderOutput"]){
        NSData *bytes=[[NSData alloc]initWithBase64EncodedString:m[@"bytes"] options:0];
        if(bytes.length<5||memcmp(bytes.bytes,"%PDF-",5)!=0){reply(nil,@"Invalid folder PDF.");return;}
        NSString *stem=[[m[@"name"] componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/:\r\n"]] componentsJoinedByString:@"-"];
        if(stem.length>100)stem=[stem substringToIndex:100];
        NSURL *file=child(exports,[NSString stringWithFormat:@"Folder - %@.pdf",stem]);
        for(int i=2;[fm fileExistsAtPath:file.path];i++)file=child(exports,[NSString stringWithFormat:@"Folder - %@ (%d).pdf",stem,i]);
        NSError *err=nil;
        if(![bytes writeToURL:file options:NSDataWritingWithoutOverwriting error:&err]){reply(nil,err.localizedDescription);return;}
        if(![NSWorkspace.sharedWorkspace openURL:file]){reply(nil,@"Saved in Exports. Open the PDF there to print.");return;}
        reply(@YES,nil);return;
    }
    BOOL plans=[op isEqual:@"list"]&&[path rangeOfString:@"^/service_types(/[0-9]+/plans(/[0-9]+/(items|all_attachments|plan_times))?)?$" options:NSRegularExpressionSearch].location!=NSNotFound;
    BOOL root=[op isEqual:@"list"]&&([path isEqual:@""]||[path rangeOfString:@"^/songs/[0-9]+(/arrangements/[0-9]+)?/attachments$" options:NSRegularExpressionSearch].location!=NSNotFound);
    if(!upload&&!root&&!plans&&((!write&&![op isEqual:@"list"])||[path rangeOfString:pattern options:NSRegularExpressionSearch].location==NSNotFound)){reply(nil,@"Invalid Services destination.");return;}
    NSString *url=upload?@"https://upload.planningcenteronline.com/v2/files":[NSString stringWithFormat:@"%@/services/v2%@?%@",pcHost,path,pcQuery(m[@"query"]?:@{})];
    NSMutableURLRequest *r=[NSMutableURLRequest requestWithURL:[NSURL URLWithString:url]];
    [r setValue:[@"Bearer " stringByAppendingString:_tokens[@"access"]] forHTTPHeaderField:@"Authorization"];
    if(upload){
        NSString *name=m[@"name"],*boundary=NSUUID.UUID.UUIDString;
        NSArray *pages=m[@"pages"];
        NSString *xml=m[@"word"];
        if((!xml.length&&(!pages.count||pages.count>2))||!name.length||[name rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"\"\r\n"]].location!=NSNotFound){reply(nil,@"Invalid chart file.");return;}
        r.HTTPMethod=@"POST";
        [r setValue:[@"multipart/form-data; boundary=" stringByAppendingString:boundary] forHTTPHeaderField:@"Content-Type"];
        NSError *error=nil;
        NSData *file=xml.length?makeWord(xml,m[@"footer"],&error):makePDF(pages);
        if(!file){reply(nil,error.localizedDescription?:@"Could not prepare chart.");return;}
        NSString *type=xml.length?@"application/vnd.openxmlformats-officedocument.wordprocessingml.document":@"application/pdf";
        NSMutableData *body=[NSMutableData data];
        [body appendData:[[NSString stringWithFormat:@"--%@\r\nContent-Disposition: form-data; name=\"file\"; filename=\"%@\"\r\nContent-Type: %@\r\n\r\n",boundary,name,type] dataUsingEncoding:NSUTF8StringEncoding]];
        [body appendData:file];
        [body appendData:[[NSString stringWithFormat:@"\r\n--%@--\r\n",boundary] dataUsingEncoding:NSUTF8StringEncoding]];
        r.HTTPBody=body;
    }else if(write){
        r.HTTPMethod=@"POST";[r setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
        r.HTTPBody=[NSJSONSerialization dataWithJSONObject:@{@"data":m[@"data"]} options:0 error:nil];
    }
    [self request:r reply:reply];
}
@end
