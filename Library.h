static BOOL trashChart(NSUUID *uid,NSError **error){
    NSMutableArray<NSURL *> *files=[NSMutableArray array];
    for(NSString *suffix in @[@".chart",@".pdf",@".vocal.pdf"]){
        NSURL *file=child(projects,[uid.UUIDString stringByAppendingString:suffix]);
        if(files.count&&![fm fileExistsAtPath:file.path])continue;
        if(![[fm attributesOfItemAtPath:file.path error:error].fileType isEqual:NSFileTypeRegular])return NO;
        [files addObject:file];
    }
    NSMutableArray<NSURL *> *moved=[NSMutableArray array];
    for(NSURL *file in files){
        NSURL *target=nil;
        if(![fm trashItemAtURL:file resultingItemURL:&target error:error]){
            for(NSUInteger i=0;i<moved.count;i++)[fm moveItemAtURL:moved[i] toURL:files[i] error:nil];
            return NO;
        }
        [moved addObject:target];
    }
    return YES;
}
static NSArray *wordLines(NSData *data,NSString *ext,NSError **error){
    NSString *type=[ext isEqual:@"doc"]?NSDocFormatTextDocumentType:NSOfficeOpenXMLTextDocumentType;
    NSAttributedString *doc=[[NSAttributedString alloc] initWithData:data options:@{NSDocumentTypeDocumentOption:type} documentAttributes:nil error:error];
    if(!doc)return nil;
    NSMutableArray *rows=[NSMutableArray array];
    [doc.string enumerateSubstringsInRange:NSMakeRange(0,doc.length) options:NSStringEnumerationByLines usingBlock:^(NSString *s,NSRange range,NSRange enclosing,BOOL *stop){
        if(!range.length)return;
        NSParagraphStyle *style=[doc attribute:NSParagraphStyleAttributeName atIndex:range.location effectiveRange:nil];
        __block NSUInteger n=0,b=0,i=0;
        [doc enumerateAttribute:NSFontAttributeName inRange:range options:0 usingBlock:^(NSFont *font,NSRange r,BOOL *done){
            NSUInteger len=[[doc.string substringWithRange:r] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length;
            NSFontTraitMask traits=[NSFontManager.sharedFontManager traitsOfFont:font];
            n+=len;if(traits&NSBoldFontMask)b+=len;if(traits&NSItalicFontMask)i+=len;
        }];
        if(n)[rows addObject:@{@"text":s,@"bold":@(b*2>=n),@"italic":@(i*2>=n),@"indent":@(style.firstLineHeadIndent),@"tabs":[style.tabStops valueForKey:@"location"]?:@[]}];
    }];
    return rows;
}
static NSArray *chartFiles(NSURL *dir,BOOL *unavailable){
    NSMutableArray *files=[NSMutableArray array];
    NSArray *props=@[NSURLIsRegularFileKey,NSURLIsSymbolicLinkKey];
    NSDirectoryEnumerator *entries=[fm enumeratorAtURL:dir includingPropertiesForKeys:props options:NSDirectoryEnumerationSkipsPackageDescendants|NSDirectoryEnumerationSkipsHiddenFiles errorHandler:^BOOL(NSURL *url,NSError *err){
        *unavailable=YES;return YES;
    }];
    if(!entries)*unavailable=YES;
    for(NSURL *u in entries){
        if([u.lastPathComponent hasPrefix:@"~$"]||![@[@"doc",@"docx",@"chart",@"pdf",@"pro",@"chopro",@"cho",@"chordpro"] containsObject:u.pathExtension.lowercaseString])continue;
        NSDictionary *values=[u resourceValuesForKeys:props error:nil];
        if([values[NSURLIsRegularFileKey] boolValue]&&![values[NSURLIsSymbolicLinkKey] boolValue])[files addObject:u];
    }
    return files;
}
