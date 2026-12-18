#include "BaseViewEventEmitter.h"
#include <jsc/JSCRuntime.h>
#include <cstdio>
using namespace facebook;
using namespace facebook::react;
namespace {
struct Result {
  bool escape = false;
  bool layout = false;
  double values[4]{};
};
thread_local Result result;
}
thread_local std::string batch;
void EventEmitter::dispatchEvent(std::string name, Payload make) const {
  if (name == "accessibilityEscape" && !make) {
    result.escape = true;
    return;
  }
  if ((name != "layout" && !name.starts_with("touch")) || !make) throw std::logic_error("unsupported native view event");
  static auto runtime = jsc::makeJSCRuntime();
  auto &rt = *runtime;
  auto payload = make(rt);
  if (payload.isNull()) return;
  if(name.starts_with("touch")){
    auto json=rt.global().getPropertyAsObject(rt,"JSON");
    auto text=json.getPropertyAsFunction(rt,"stringify").call(rt,payload).asString(rt).utf8(rt);
    if(!batch.empty())batch+=",";
    batch+="[\""+name+"\","+text+"]";
    return;
  }
  auto layout = payload.asObject(rt).getPropertyAsObject(rt,"layout");
  int i = 0;
  for (auto key : {"x","y","width","height"})
    result.values[i++] = layout.getProperty(rt,key).asNumber();
  result.layout = true;
}
#define API extern "C" __attribute__((visibility("default")))
API bool emit_escape(int tag) {
  if (tag<=0) return false;
  result = {};
  BaseViewEventEmitter emitter;
  emitter.onAccessibilityEscape();
  if (result.escape) fprintf(stderr,"source BaseViewEventEmitter accessibilityEscape %d\n",tag);
  return result.escape;
}
API int emit_layout(int tag, double *values) {
  static std::unique_ptr<BaseViewEventEmitter> current;
  static int lastTag=0;
  if (tag!=lastTag) {
    current = tag ? std::make_unique<BaseViewEventEmitter>() : nullptr;
    lastTag = tag;
  }
  if (!current) return 0;
  LayoutMetrics metrics{};
  metrics.frame.origin.x=values[0];
  metrics.frame.origin.y=values[1];
  metrics.frame.size.width=values[2];
  metrics.frame.size.height=values[3];
  result = {};
  current->onLayout(metrics);
  if (!result.layout) return 0;
  std::copy_n(result.values,4,values);
  fprintf(stderr,"source BaseViewEventEmitter JSI layout %d %g %g %g %g\n",tag,values[0],values[1],values[2],values[3]);
  return 1;
}

API const char *emit_contact(int tag, double x, double y, double left, double top, bool cancel, int phase, const double *offsets, size_t count, const int64_t *times) {
  if (count>64 || count%2) return nullptr;
  auto timestamp = [times](size_t index) {
    if (!times) return HighResTimeStamp::now();
    return HighResTimeStamp::fromChronoSteadyClockTimePoint(
        std::chrono::steady_clock::time_point(std::chrono::nanoseconds(times[index])));
  };
  batch.clear();
  TouchEventEmitter emitter;
  Touch point{};
  point.target=tag;
  point.pagePoint.x=x;
  point.pagePoint.y=y;
  point.screenPoint=point.pagePoint;
  point.offsetPoint.x=x-left;
  point.offsetPoint.y=y-top;
  point.timeStamp=timestamp(0);
  if(phase<=1) emitter.onTouchStart({{point},{point},{point}});
  for(size_t i=0;i<count;i+=2){
    const double px=x+offsets[i], py=y+offsets[i+1];
    point.pagePoint.x=px;
    point.pagePoint.y=py;
    point.screenPoint=point.pagePoint;
    point.offsetPoint.x=px-left;
    point.offsetPoint.y=py-top;
    point.timeStamp=timestamp(1+i/2);
    emitter.onTouchMove({{point},{point},{point}});
  }
  if(phase==1){batch="["+batch+"]";return batch.c_str();}
  if(phase==0)point.timeStamp=timestamp(1+count/2);
  if(cancel) emitter.onTouchCancel({{},{point},{}});
  else emitter.onTouchEnd({{},{point},{}});
  batch="["+batch+"]";
  return batch.c_str();
}
