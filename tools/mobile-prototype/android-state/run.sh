#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
studio="/Applications/Android Studio.app/Contents"
case "$1" in
  argo|arena) ;;
  *) exit 2 ;;
esac
exec "$studio/jbr/Contents/Home/bin/java" -Djava.awt.headless=true -cp ".local/android-state/$1.jar:$studio/plugins/Kotlin/kotlinc/lib/kotlin-stdlib.jar" probe.HostKt
