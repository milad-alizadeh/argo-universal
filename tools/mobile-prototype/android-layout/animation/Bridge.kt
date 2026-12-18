package com.facebook.react.bridge

interface Callback
class JSApplicationCausedNativeException(message:String):RuntimeException(message)
enum class ReadableType { Number, String, Array }
class ReadableArray(private val values:List<Double>) {
  fun getDynamic(index:Int):Dynamic=error("Unsupported dynamic array at $index")
  fun size()=values.size
  fun getDouble(i:Int)=values[i]
}
class ReadableMap(private val target:Double,private val frames:ReadableArray) {
  fun getArray(key:String):ReadableArray? { require(key=="frames"); return frames }
  fun hasKey(key:String)=key=="toValue" || key=="iterations"
  fun getType(key:String):ReadableType { require(hasKey(key)); return ReadableType.Number }
  fun getDouble(key:String):Double { require(key=="toValue"); return target }
  fun getInt(key:String):Int { require(key=="iterations"); return 1 }
}
