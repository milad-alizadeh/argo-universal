#pragma once
#import <AppKit/AppKit.h>
@protocol UIMenuBuilder;
#import <CoreGraphics/CoreGraphics.h>

// Only the single-line field path is implemented. The other types allow the
// unused multiline and drop methods in the same translation unit to compile.
@class UIColor, UIView, UIScrollView, UITextField;
typedef struct { CGFloat top,left,bottom,right; } UIEdgeInsets;
typedef NSInteger UITextFieldViewMode, UIDataDetectorTypes, UITextDropEditability;
enum { UITextDropEditabilityNo, UITextDropEditabilityYes, UIDropOperationCancel=0,
       UIControlEventEditingChanged=1<<17, UIControlEventEditingDidEndOnExit=1<<19 };
@interface UITextPosition : NSObject
@property NSInteger offset;
@end
@interface UITextRange : NSObject
@property NSRange range;
@end
@protocol UITextInput <NSObject>
@property(readonly) UITextPosition *beginningOfDocument;
@property(readonly) UITextRange *selectedTextRange;
-(UITextPosition*)positionFromPosition:(UITextPosition*)p offset:(NSInteger)n;
-(UITextRange*)textRangeFromPosition:(UITextPosition*)p toPosition:(UITextPosition*)q;
@end
@protocol UITextFieldDelegate <NSObject>
-(BOOL)textFieldShouldBeginEditing:(UITextField*)field;
-(BOOL)textFieldShouldEndEditing:(UITextField*)field;
-(void)textFieldDidBeginEditing:(UITextField*)field;
-(void)textFieldDidEndEditing:(UITextField*)field;
-(BOOL)textField:(UITextField*)field shouldChangeCharactersInRange:(NSRange)range replacementString:(NSString*)text;
@end
@protocol UITextDropDelegate, UITextViewDelegate, UITextDroppable;
@protocol UITextDropDelegate <NSObject>
@end
@protocol UITextViewDelegate <NSObject>
@end
@protocol UIDropSession <NSObject>
-(BOOL)hasItemsConformingToTypeIdentifiers:(NSArray*)types;
@end
@interface UITextDropProposal:NSObject
-(instancetype)initWithDropOperation:(NSInteger)op;
@end
@protocol UITextDropRequest <NSObject>
@property(readonly) id<UIDropSession> dropSession;
@property(readonly) UITextDropProposal *suggestedProposal;
@end
@interface UIView:NSObject
-(BOOL)endEditing:(BOOL)force;
@end
@interface UITextView:UIView
@property(weak) id delegate,textDropDelegate;
@end
@protocol RCTBackedTextInputDelegate;
@interface UITextField:UIView<UITextInput>
@property(weak) id<UITextFieldDelegate> delegate;
@property(weak) id<UITextDropDelegate> textDropDelegate;
@property(nonatomic,copy) NSString *text;
@property(getter=isEnabled) BOOL enabled;
@property BOOL secureTextEntry,enablesReturnKeyAutomatically;
@property UITextFieldViewMode clearButtonMode;
@property(strong) UIView *inputAccessoryView,*inputView;
@property(copy) NSString *placeholder;
@property(copy) NSAttributedString *attributedPlaceholder;
@property(strong) NSDictionary<NSAttributedStringKey,id> *defaultTextAttributes;
@property(copy) NSDictionary<NSAttributedStringKey,id> *typingAttributes;
@property(readonly) CGSize intrinsicContentSize;
-(instancetype)initWithFrame:(CGRect)frame;
-(void)setNeedsLayout;
-(void)setSelectedTextRange:(UITextRange*)range;
-(CGRect)textRectForBounds:(CGRect)bounds;
-(CGRect)caretRectForPosition:(UITextPosition*)position;
-(void)paste:(id)sender;
-(void)buildMenuWithBuilder:(id<UIMenuBuilder>)builder;
-(BOOL)canPerformAction:(SEL)action withSender:(id)sender;
-(void)removeDictationResultPlaceholder:(id)p willInsertResult:(BOOL)flag;
@property(copy) NSAttributedString *attributedText;
-(void)addTarget:(id)t action:(SEL)a forControlEvents:(NSUInteger)e;
-(void)removeTarget:(id)t action:(SEL)a forControlEvents:(NSUInteger)e;
@end
@class UIBarButtonItemGroup;
@protocol UIMenuBuilder;
static NSString *const UITextFieldTextDidChangeNotification=@"UITextFieldTextDidChangeNotification";
static inline CGRect UIEdgeInsetsInsetRect(CGRect r, UIEdgeInsets e) {
  return CGRectMake(r.origin.x+e.left,r.origin.y+e.top,r.size.width-e.left-e.right,r.size.height-e.top-e.bottom);
}
