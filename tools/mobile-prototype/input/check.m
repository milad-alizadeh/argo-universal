#import <Foundation/Foundation.h>
#import <assert.h>
extern void field_sync(NSString *);
extern BOOL field_begin(void), field_replace(NSRange, NSString *);
extern void field_end(void);
extern NSString *field_placeholder(NSString *);
static NSString *last;
static int calls;
void deliver_edit(NSString *s) { last=[s copy];calls++; }

int main(void) {
  @autoreleasepool {
    field_sync(@"");
    assert([field_placeholder(@"Search") isEqual:@"Search"]);
    assert(!field_replace(NSMakeRange(0,0),@"ignored"));
    assert(field_begin() && field_begin());
    assert(field_replace(NSMakeRange(0,0),@"a🌱b"));
    assert(calls==1 && [last isEqual:@"a🌱b"]);
    assert(!field_replace(NSMakeRange(3,2),@"invalid"));
    assert(field_replace(NSMakeRange(1,2),@"é"));
    assert(calls==2 && [last isEqual:@"aéb"]);
    assert(field_replace(NSMakeRange(1,1),@""));
    assert(calls==3 && [last isEqual:@"ab"]);
    field_sync(@"");
    assert(calls==3);
    field_end();
    assert(!field_replace(NSMakeRange(0,0),@"after removal"));
    field_sync(@"x");
    assert(field_begin());
    assert(field_replace(NSMakeRange(1,0),@"y"));
    assert(calls==4 && [last isEqual:@"xy"]);
    field_end();
  }
}
