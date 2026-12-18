// Arena only. Android owns editable storage, focus, selection and field pixels.
static NSTask *editTask;
static FILE *editIn,*editOut;
static BOOL editMounted,editFocused;
static NSRange editSelection;
static NSString *editValue;
static BOOL useAndroidField(void){
  const char *flag=getenv("PROBE_LAYOUTLIB");
  return flag && !strcmp(flag,"1");
}
static NSString *token(NSString *value){
  return [@":" stringByAppendingString:[[value dataUsingEncoding:NSUTF8StringEncoding] base64EncodedStringWithOptions:0]];
}
static NSData *bytesFor(NSString *token){
  return [[NSData alloc] initWithBase64EncodedString:[token substringFromIndex:1] options:0];
}
static NSData *exchangeField(NSString *command){
  if(!editTask){
    editTask=[NSTask new];
    editTask.executableURL=[NSURL fileURLWithPath:@"/bin/bash"];
    editTask.arguments=@[@"../android-layout/run.sh"];
    NSPipe *input=[NSPipe pipe],*output=[NSPipe pipe];
    editTask.standardInput=input;
    editTask.standardOutput=output;
    editIn=fdopen(input.fileHandleForWriting.fileDescriptor,"w");
    editOut=fdopen(output.fileHandleForReading.fileDescriptor,"r");
    [editTask launch];
  }
  fprintf(editIn,"%s\n",command.UTF8String);
  fflush(editIn);
  char *line=NULL;
  size_t cap=0;
  ssize_t n=getline(&line,&cap,editOut);
  if(n<=0)[NSException raise:@"Android" format:@"Layoutlib editor disconnected"];
  NSArray *parts=[[NSString stringWithUTF8String:line] componentsSeparatedByString:@" "];
  free(line);
  if(parts.count!=6)[NSException raise:@"Android" format:@"Bad editor response"];
  if([command hasPrefix:@"nav"])return bytesFor(parts[4]);
  editFocused=[parts[0] boolValue];
  int start=[parts[1] intValue],end=[parts[2] intValue];
  editSelection=NSMakeRange(start,end-start);
  editValue=[[NSString alloc] initWithData:bytesFor(parts[3]) encoding:NSUTF8StringEncoding];
  if(!editValue||NSMaxRange(editSelection)>editValue.length)[NSException raise:@"Android" format:@"Invalid editor selection"];
  fprintf(stderr,"source android.widget.EditText %s focus=%d range=%d,%d us=%d\n",[[command componentsSeparatedByString:@" "].firstObject UTF8String],editFocused,start,end,[parts[5] intValue]);
  return bytesFor(parts[4]);
}
const char *android_field_node(void){
  if(!useAndroidField() || !editMounted)return NULL;
  static NSString *node;
  node=[[NSString alloc] initWithData:exchangeField(@"node") encoding:NSUTF8StringEncoding];
  return node.UTF8String;
}
static int androidEditMode(int start,int length,const char *text,BOOL accessible){
  if(!editMounted||!editFocused||start<0||length<0||start+length>editValue.length)return 0;
  for(NSNumber *number in @[@(start),@(start+length)]){
    NSUInteger i=number.unsignedIntegerValue;
    if(i<editValue.length && [editValue rangeOfComposedCharacterSequenceAtIndex:i].location!=i)return -1;
  }
  if(accessible){
    NSData *result=exchangeField([NSString stringWithFormat:@"axSelect %d %d",start,start+length]);
    if(result.length!=1 || !*(const uint8_t*)result.bytes || !NSEqualRanges(editSelection,NSMakeRange(start,length)))return 0;
  }else if(text){
    exchangeField([NSString stringWithFormat:@"replace %d %d %@",start,start+length,token([NSString stringWithUTF8String:text])]);
    deliver_edit(editValue);
  }else exchangeField([NSString stringWithFormat:@"select %d %d",start,start+length]);
  return 1;
}

static int androidEdit(int start,int length,const char *text){
  return androidEditMode(start,length,text,NO);
}
int android_select_accessible(int start,int length){
  return useAndroidField() ? androidEditMode(start,length,NULL,YES) : 0;
}
bool android_activity_back(bool cancel,double *timestamp){
  if(!useAndroidField() || editMounted || !editTask)return false;
  NSData *reply=exchangeField(cancel?@"navActivityBack 1":@"navActivityBack 0");
  if(reply.length!=8)return false;
  uint64_t bits=OSReadBigInt64(reply.bytes,0);
  memcpy(timestamp,&bits,8);
  return cancel?*timestamp==0:(isfinite(*timestamp) && *timestamp>0);
}
bool android_default_back(void){
  if(!useAndroidField() || editMounted || !editTask)return false;
  NSData *reply=exchangeField(@"navDefaultBack");
  return reply.length==1 && *(const uint8_t*)reply.bytes==1;
}
bool android_dialog_back(uint32_t tag){
  if(!useAndroidField() || !editMounted)return false;
  NSData *event=exchangeField([NSString stringWithFormat:@"navBack %u",tag]);
  return [event isEqualToData:[[NSString stringWithFormat:@"topRequestClose 1 %u",tag] dataUsingEncoding:NSUTF8StringEncoding]];
}
int android_field_touch(int x,int y,bool cancel,int *out){
  if(!useAndroidField() || !editMounted || !editFocused)return 0;
  NSData *result=exchangeField([NSString stringWithFormat:@"%@ %d %d",cancel?@"cancel":@"touch",x,y]);
  const uint8_t *handled=result.bytes;
  if(result.length!=2 || !handled[0] || !handled[1])return 0;
  out[0]=(int)editSelection.location;
  out[1]=(int)editSelection.length;
  return 1;
}

static void (^refreshEditor)(void);
void editor_window_focus(bool focused){
  if(editTask && getenv("PROBE_ANDROID_STATE") && !strcmp(getenv("PROBE_ANDROID_STATE"),"1"))
    exchangeField(focused?@"navFocus 1":@"navFocus 0");
  if(!useAndroidField() || !editMounted)return;
  NSData *state=exchangeField(focused?@"windowFocus 1":@"windowFocus 0");
  const uint8_t *bits=state.bytes;
  if(state.length!=3 || bits[0]!=focused || bits[1]!=editFocused)
    [NSException raise:@"Android" format:@"Window focus state mismatch"];
  if(bits[2] && refreshEditor)refreshEditor();
  fprintf(stderr,"source Android window focused=%d editor=%d\n",bits[0],bits[1]);
}

static uint32_t pendingTag;
bool watcher_accepts(uint32_t tag,uint32_t count){
  pendingTag=tag;
  if(!editMounted)return true;
  NSData *data=exchangeField([NSString stringWithFormat:@"accepts %u %u",tag,count]);
  if(data.length!=1)[NSException raise:@"Android" format:@"Missing event counter"];
  return *(const uint8_t*)data.bytes!=0;
}
const char *watcher_events(uint32_t tag){
  static NSString *events;
  NSData *data=exchangeField([NSString stringWithFormat:@"drain %u",tag]);
  events=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  return events.UTF8String;
}
