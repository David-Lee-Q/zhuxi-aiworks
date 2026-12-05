#!/usr/bin/env bash
#
# 启动作品集静态预览服务（端口固定 8000）。
# 不依赖任何超时机制；以 nohup 后台常驻方式运行。
#
set -euo pipefail

PORT=8000
HOST="0.0.0.0"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

RUNTIME_DIR="$ROOT_DIR/.runtime"
LOG_FILE="$RUNTIME_DIR/web.log"
PID_FILE="$RUNTIME_DIR/web.pid"
SERVE_SCRIPT="$ROOT_DIR/scripts/serve-preview.mjs"

mkdir -p "$RUNTIME_DIR"

# 1) 先终止旧进程，确保端口释放（统一走 stop.sh，避免直接 kill 残留子进程）
if [ -f "$ROOT_DIR/stop.sh" ]; then
  bash "$ROOT_DIR/stop.sh" || true
fi

# 2) 清理构建/临时缓存
#    本项目是静态站点，没有 .next / dist 等框架构建产物；
#    这里只清理本服务产生的临时文件，避免脏数据影响预览。
rm -f "$ROOT_DIR/data/projects.js.tmp" "$RUNTIME_DIR"/*.tmp

# 3) 环境检查
if ! command -v node >/dev/null 2>&1; then
  echo "[start] 未找到 node，无法启动服务" >&2
  exit 1
fi
if [ ! -f "$SERVE_SCRIPT" ]; then
  echo "[start] 缺少预览服务器脚本：$SERVE_SCRIPT" >&2
  exit 1
fi

# 4) 启动服务（后台常驻，不使用 timeout）
echo "[start] 启动预览服务，端口 $PORT ..."
nohup node --no-warnings "$SERVE_SCRIPT" "$PORT" "$ROOT_DIR" >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" >"$PID_FILE"

# 5) 等待服务就绪（最多约 20 秒）
ready=0
i=0
while [ "$i" -lt 40 ]; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"; then
    ready=1
    break
  fi
  i=$((i + 1))
  sleep 0.5
done

if [ "$ready" -ne 1 ]; then
  echo "[start] 服务启动失败，日志如下：" >&2
  cat "$LOG_FILE" >&2 || true
  exit 1
fi

echo "[start] 服务已就绪：http://$HOST:$PORT/ (PID $SERVER_PID)"
echo "[start] 日志：$LOG_FILE"
