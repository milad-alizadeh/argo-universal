#import <React/RCTBackedTextInputDelegateAdapter.h>
#import <objc/message.h>
#import <React/RCTUITextField.h>

@implementation UIView
-(BOOL)endEditing:(BOOL)force { [self doesNotRecognizeSelector:_cmd]; return NO; }
@end
@implementation UITextDropProposal
-(instancetype)initWithDropOperation:(NSInteger)op { [self doesNotRecognizeSelector:_cmd]; return nil; }
@end
@implementation UITextPosition
@end
@implementation UITextRange
-(BOOL)isEqual:(id)o { return [o isKindOfClass:UITextRange.class] && NSEqualRanges(self.range, [o range]); }
-(NSUInteger)hash { return self.range.location ^ self.range.length; }
@end

@interface FieldAction:NSObject
@property(weak) id target;
@property SEL action;
@property NSUInteger events;
@end
@implementation FieldAction
@end

@interface UITextField()
@property(strong) NSMutableArray<FieldAction*> *actions;
@property(strong) UITextRange *selection;
@end
@implementation UITextField
-(CGRect)textRectForBounds:(CGRect)r {return r;}
-(CGRect)caretRectForPosition:(UITextPosition*)p {[self doesNotRecognizeSelector:_cmd];return CGRectZero;}
-(void)setNeedsLayout { /* Bounds resolve synchronously on each commit. */ }
-(void)paste:(id)sender {[self doesNotRecognizeSelector:_cmd];}
-(BOOL)canPerformAction:(SEL)a withSender:(id)sender {return NO;}
-(void)buildMenuWithBuilder:(id<UIMenuBuilder>)builder {[self doesNotRecognizeSelector:_cmd];}
-(void)removeDictationResultPlaceholder:(id)p willInsertResult:(BOOL)flag {[self doesNotRecognizeSelector:_cmd];}
-(instancetype)initWithFrame:(CGRect)frame {
  if((self=[super init])){
    _enabled=YES;
    _actions=[NSMutableArray new];
    _selection=[UITextRange new];
  }
  return self;
}
-(void)addTarget:(id)t action:(SEL)a forControlEvents:(NSUInteger)e {
  FieldAction *item=[FieldAction new];
  item.target=t; item.action=a; item.events=e;
  [_actions addObject:item];
}
-(void)removeTarget:(id)t action:(SEL)a forControlEvents:(NSUInteger)e {
  for(FieldAction *item in [_actions copy]){
    if((!t||item.target==t)&&(!a||item.action==a))item.events&=~e;
    if(!item.events)[_actions removeObject:item];
  }
}
-(void)sendActionsForControlEvents:(NSUInteger)e {
  for(FieldAction *item in [_actions copy]){
    id t=item.target;
    if(t && (item.events&e)){
      if([t methodSignatureForSelector:item.action].numberOfArguments!=2)
        [self doesNotRecognizeSelector:item.action];
      ((void(*)(id,SEL))objc_msgSend)(t,item.action);
    }
  }
}
-(UITextPosition*)beginningOfDocument { return [UITextPosition new]; }
-(UITextPosition*)positionFromPosition:(UITextPosition*)p offset:(NSInteger)n {
  NSInteger i=p.offset+n;
  if(i<0||i>(NSInteger)self.attributedText.length)return nil;
  UITextPosition *pos=[UITextPosition new];pos.offset=i;return pos;
}
-(UITextRange*)textRangeFromPosition:(UITextPosition*)p toPosition:(UITextPosition*)q {
  if(!p||!q)return nil;
  UITextRange *r=[UITextRange new];
  r.range=NSMakeRange(MIN(p.offset,q.offset),labs(p.offset-q.offset));return r;
}
-(UITextRange*)selectedTextRange { return self.selection; }
-(void)setSelectedTextRange:(UITextRange*)r {
  if(NSMaxRange(r.range)>self.attributedText.length)[NSException raise:@"Selection" format:@"outside field"];
  self.selection=r;

}
@end

// Host sink in place of RCTTextInputComponentView. Only changes delivered by
// RN's adapter can enter the Rust input queue.
extern void deliver_edit(NSString *);
@interface Sink:NSObject<RCTBackedTextInputDelegate>
@property BOOL active;
@property void (*onEdit)(NSString *);
@property(strong) RCTUITextField *field;

@end
@implementation Sink
-(BOOL)textInputShouldBeginEditing {return self.field.enabled;}
-(void)textInputDidBeginEditing {self.active=YES;fprintf(stderr,"source RN field begin\n");}
-(BOOL)textInputShouldEndEditing {return YES;}
-(void)textInputDidEndEditing {self.active=NO;fprintf(stderr,"source RN field end\n");}
-(NSString*)textInputShouldChangeText:(NSString*)text inRange:(NSRange)range {
  if(!self.active||NSMaxRange(range)>self.field.attributedText.length)return nil;
  fprintf(stderr,"source RN field shouldChange %lu %lu\n",range.location,range.length);
  return text;
}
-(void)textInputDidChange {
  fprintf(stderr,"source RN field change\n");
  self.onEdit(self.field.attributedText.string);
}
-(void)textInputDidChangeSelection {
  NSRange r=self.field.selectedTextRange.range;
  fprintf(stderr,"source RN field selection %lu %lu\n",r.location,r.length);
}
-(BOOL)textInputShouldReturn {return NO;}
-(BOOL)textInputShouldSubmitOnReturn {return NO;}
-(void)textInputDidReturn {[self doesNotRecognizeSelector:_cmd];}
@end

static Sink *sink;
void field_sync(NSString *value){
  if(!sink){
    sink=[Sink new];sink.field=[[RCTUITextField alloc] initWithFrame:CGRectZero];
    sink.onEdit=deliver_edit;
    sink.field.textInputDelegate=sink;
    fprintf(stderr,"source input %s %s\n",object_getClassName(sink.field),object_getClassName(sink.field.delegate));
  }
  if(![sink.field.attributedText.string isEqual:value]){
    sink.field.attributedText=[[NSAttributedString alloc] initWithString:value];
    UITextRange *r=[UITextRange new];r.range=NSMakeRange(value.length,0);
    [sink.field setSelectedTextRange:r notifyDelegate:NO];

  }
}
BOOL field_begin(void){
  RCTUITextField *f=sink.field;
  if(!sink.active && [f.delegate textFieldShouldBeginEditing:f])[f.delegate textFieldDidBeginEditing:f];
  return sink.active;
}
BOOL field_pause(void){
  RCTUITextField *f=sink.field;
  if(sink.active && [f.delegate textFieldShouldEndEditing:f])[f.delegate textFieldDidEndEditing:f];
  return !sink.active;
}
void field_end(void){
  field_pause();
  sink=nil;
}
BOOL replace_in(Sink *sink, NSRange r, NSString *text){
  RCTUITextField *f=sink.field;
  if(!sink.active||NSMaxRange(r)>f.attributedText.length)return NO;
  if(![f.delegate textField:f shouldChangeCharactersInRange:r replacementString:text])return NO;
  NSMutableAttributedString *updated=[f.attributedText mutableCopy];
  [updated replaceCharactersInRange:r withString:text];
  f.attributedText=updated;
  UITextRange *caret=[UITextRange new];caret.range=NSMakeRange(r.location+text.length,0);
  // Keyboard writes bypass the programmatic setter. RN detects the new
  // range while handling UIControlEventEditingChanged.
  f.selection=caret;
  [[NSNotificationCenter defaultCenter] postNotificationName:UITextFieldTextDidChangeNotification object:f];
  [f sendActionsForControlEvents:UIControlEventEditingChanged];
  return YES;
}

void field_select(NSRange range){
  UITextRange *selection=[UITextRange new];
  selection.range=range;
  [sink.field setSelectedTextRange:selection notifyDelegate:YES];
}

BOOL field_matches(NSString *text, NSRange range){
  NSRange native=sink.field.selectedTextRange.range;
  BOOL same=[sink.field.attributedText.string isEqualToString:text];
  if(!same || !NSEqualRanges(native,range))
    fprintf(stderr,"source editor mismatch textEqual=%d RN=%lu,%lu editor=%lu,%lu\n",
            same,native.location,native.length,range.location,range.length);
  return sink.active && same && NSEqualRanges(native,range);
}

BOOL field_replace(NSRange r, NSString *text){
  return replace_in(sink,r,text);
}

// Each mounted field has its own RN delegate, text storage and selection.
static Sink *codeSink;
static NSString *pendingCode;
static void code_edit(NSString *value) {
  pendingCode=[value copy];
}
void sync_code(const char *value) {
  if (!codeSink) {
    codeSink=[Sink new];
    codeSink.field=[[RCTUITextField alloc] initWithFrame:CGRectZero];
    codeSink.field.textInputDelegate=codeSink;
    codeSink.onEdit=code_edit;
  }
  NSString *text=[NSString stringWithUTF8String:value];
  if (![codeSink.field.attributedText.string isEqual:text])
    codeSink.field.attributedText=[[NSAttributedString alloc] initWithString:text];
}
BOOL activate_code(BOOL active) {
  RCTUITextField *f=codeSink.field;
  if (!f) return !active;
  if (active && !codeSink.active && [f.delegate textFieldShouldBeginEditing:f])
    [f.delegate textFieldDidBeginEditing:f];
  if (!active && codeSink.active && [f.delegate textFieldShouldEndEditing:f])
    [f.delegate textFieldDidEndEditing:f];
  return codeSink.active==active;
}
void detach_code(void) {
  activate_code(NO);
  codeSink=nil;
  pendingCode=nil;
}
int edit_code(int key, char *buffer, int capacity) {
  NSUInteger length=codeSink.field.attributedText.length;
  if (!codeSink.active || (key==127 && !length)) return 0;
  NSRange range=key==127 ? NSMakeRange(length-1,1) : NSMakeRange(length,0);
  NSString *text=key==127 ? @"" : [NSString stringWithFormat:@"%c",key];
  pendingCode=nil;
  if (!replace_in(codeSink,range,text) || !pendingCode) return -1;
  BOOL ok=[pendingCode getCString:buffer maxLength:capacity encoding:NSUTF8StringEncoding];
  pendingCode=nil;
  return ok ? 1 : -1;
}

NSString *field_placeholder(NSString *hint){
  sink.field.placeholder=hint;
  return sink.field.attributedPlaceholder.string;
}
