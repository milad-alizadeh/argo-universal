#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
studio="/Applications/Android Studio.app/Contents"
exec "$studio/jbr/Contents/Home/bin/java" -Djava.awt.headless=true -cp ".local/permissions/classes:$studio/plugins/Kotlin/kotlinc/lib/kotlin-stdlib.jar" probe.MainKt
