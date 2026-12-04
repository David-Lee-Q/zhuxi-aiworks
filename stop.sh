#!/usr/bin/env bash
#
# 停止作品集预览服务（端口固定 8000）。
# 通过 ss 提取监听该端口的进程 PID 后终止，不依赖 fuser / lsof。
#
set -uo pipefail

PORT=8000
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$ROOT_DIR/.runtime/web.pid"

collect_pids() {
  ss -ltnp \
    | awk -v p=":$PORT" '$4 ~ (p "$") { print }' \
    | grep -oE 'pid=[0-9]+' \
    | cut -d= -f2 \
    | sort -u
}

PIDS="$(collect_pids)"

# 端口未监听时，也尝试结束由 PID 文件记录的进程
if [ -f "$PID_FILE" ]; then
  FILE_PID="$(cat "$PID_FILE" 2>/dev/null)"
  if [ -n "${FILE_PID:-}" ] && kill -0 "$FILE_PID" 2>/dev/null; then
    PIDS="$(printf '%s\n%s\n' "$PIDS" "$FILE_PID")"
  fi
fi

PIDS="$(printf '%s\n' "$PIDS" | grep -E '^[0-9]+$' | sort -u)"

if [ -z "$PIDS" ]; then
  echo "[stop] 端口 $PORT 未在监听，无需停止"
  rm -f "$PID_FILE"
  exit 0
fi

echo "[stop] 终止进程：$(echo "$PIDS" | tr '\n' ' ')"
kill -TERM $PIDS 2>/dev/null || true

# 等待进程退出（最多约 10 秒）
i=0
while [ "$i" -lt 20 ]; do
  sleep 0.5
  REMAIN="$(collect_pids)"
  if [ -z "$REMAIN" ]; then
    break
  fi
  i=$((i + 1))
done

# 仍有残留则强制结束，保证端口彻底释放
REMAIN="$(collect_pids)"
if [ -n "$REMAIN" ]; then
  echo "[stop] 强制结束残留进程：$(echo "$REMAIN" | tr '\n' ' ')"
  kill -KILL $REMAIN 2>/dev/null || true
fi

rm -f "$PID_FILE"
echo "[stop] 端口 $PORT 已释放"
