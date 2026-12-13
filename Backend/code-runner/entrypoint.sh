#!/bin/sh
set -eu
LANGUAGE="${1:-}"
FILE="${2:-}"
case "$FILE" in
  ''|*..*|*/*|*\\*) echo "Invalid source filename" >&2; exit 2 ;;
esac
case "$LANGUAGE:$FILE" in
  java:*.java) CLASS="${FILE%.java}"; javac "$FILE" && exec java -Xmx64m -XX:MaxMetaspaceSize=32m "$CLASS" ;;
  python:*.py) exec python3 -I "$FILE" ;;
  c:*.c) gcc -O0 -std=c17 -o /work/program "$FILE" && exec /work/program ;;
  cpp:*.cpp) g++ -O0 -std=c++17 -o /work/program "$FILE" && exec /work/program ;;
  *) echo "Unsupported language or filename" >&2; exit 2 ;;
esac
