#pragma once
#include <jsi/jsi.h>
#include <react/timing/primitives.h>
#include <functional>
#include <string>
namespace facebook::react {
struct RawEvent { enum class Category {ContinuousStart,ContinuousEnd,Discrete}; };
class EventEmitter {
 public:
  using Payload = std::function<jsi::Value(jsi::Runtime&)>;
  void dispatchEvent(std::string name, Payload make = {}) const;
  void dispatchEvent(std::string name, Payload make, RawEvent::Category, HighResTimeStamp) const {
    dispatchEvent(name,std::move(make));
  }
  template<class T> void dispatchEvent(std::string, std::shared_ptr<T>, RawEvent::Category, HighResTimeStamp) const {
    throw std::logic_error("pointer events unavailable");
  }
  void dispatchUniqueEvent(std::string name, Payload make, HighResTimeStamp) const {
    dispatchEvent(name,std::move(make));
  }
  template<class T> void dispatchUniqueEvent(std::string, std::shared_ptr<T>, HighResTimeStamp) const {
    throw std::logic_error("pointer moves unavailable");
  }
};
}
