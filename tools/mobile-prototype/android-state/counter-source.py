"""Compile the installed ReactEditText counter methods in a small JVM base class."""
from pathlib import Path
import sys

source = Path(sys.argv[1]).read_text().splitlines()
methods = []
for signature in ('public fun incrementAndGetEventCounter(', 'public fun canUpdateWithEventCount('):
    method, = [line for line in source if line.strip().startswith(signature)]
    if ' = ' not in method or 'nativeEventCount' not in method:
        raise ValueError('ReactEditText counter implementation changed')
    methods.append(method)
Path(sys.argv[2]).write_text('''package com.facebook.react.views.textinput

internal open class NativeCounter {
  protected var nativeEventCount: Int = 0
''' + '\n'.join(methods) + '\n}\n')
