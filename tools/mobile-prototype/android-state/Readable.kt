package com.facebook.react.bridge

fun buildReadableMap(block: MutableMap<String,Any>.() -> Unit) =
    mutableMapOf<String,Any>().apply(block)
