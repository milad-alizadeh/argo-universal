// Holds React Native's text-measure cache to react/react-native#59614 (issue #59613), patched in patches/react-native@0.88.1.patch.
// A cache miss runs its generator; on iOS 27 that generator waits for the main thread, and the main thread reads the cache.
// Exits 0 when another thread can read the cache while a generator runs, 1 when that thread waits for the lock.
// The header leans on libc++ to include std::optional and friends; include them first so libstdc++ on CI compiles it too.
#include <chrono>
#include <cstdio>
#include <future>
#include <optional>
#include <string>
#include <thread>
#include <type_traits>
#include <utility>

#include <react/utils/SimpleThreadSafeCache.h>

int main() {
  facebook::react::SimpleThreadSafeCache<int, std::string, 3> cache;
  std::promise<void> otherRead;
  std::thread other;

  auto value = cache.get(1, [&]() {
    other = std::thread([&]() {
      cache.get(2, []() { return std::string("two"); });
      otherRead.set_value();
    });
    auto status = otherRead.get_future().wait_for(std::chrono::seconds(2));
    return std::string(status == std::future_status::ready ? "one" : "blocked");
  });
  other.join();

  std::puts(value.c_str());
  return value == "one" ? 0 : 1;
}
