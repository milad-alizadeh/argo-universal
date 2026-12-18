package com.facebook.react.animated
import com.facebook.react.bridge.*

class ValueAnimatedNode(var nodeValue:Double)

// Replay each observed configuration to completion on a virtual 60 Hz clock.
fun main() {
  generateSequence(::readlnOrNull).forEach { line ->
    val numbers=line.split(" ").map(String::toDouble)
    val value=ValueAnimatedNode(numbers[0])
    val driver=FrameBasedAnimationDriver(ReadableMap(numbers[1],ReadableArray(numbers.drop(2))))
    driver.animatedValue=value
    val samples=mutableListOf<Double>()
    while (!driver.hasFinished) {
      check(samples.size < numbers.size)
      driver.runAnimationStep(samples.size*1_000_000_000L/60)
      samples.add(value.nodeValue)
    }
    println(samples.joinToString(" "))
  }
}

// One mounted scalar opacity. Replacing an animation preserves the last applied value.
class MountedOpacity {
  private val value=ValueAnimatedNode(1.0)
  private var driver:FrameBasedAnimationDriver?=null

  fun start(command:String) {
    val numbers=command.split(" ").map(String::toDouble)
    require(numbers.size in 2..61 && numbers.all { it in 0.0..1.0 })
    driver=FrameBasedAnimationDriver(ReadableMap(numbers.first(),ReadableArray(numbers.drop(1))))
    driver!!.animatedValue=value
  }

  fun step(time:Long):Float {
    val current=checkNotNull(driver)
    current.runAnimationStep(time)
    if(current.hasFinished) driver=null
    return value.nodeValue.toFloat()
  }

  fun running()=driver!=null
}
