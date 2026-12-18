#!/bin/bash
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p .local
time node network-build.mjs
time bash run.sh --build
exec node proof-pair.mjs
