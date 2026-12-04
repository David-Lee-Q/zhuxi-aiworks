#!/usr/bin/env python3
"""作品数据定时同步调度器：每天 10:00（本机时间）运行一次 update_projects.py。

在容器内长期后台运行。若容器/任务重启，需要重新启动本调度器：
    python3 scripts/scheduler.py
"""

import os
import subprocess
import sys
import time
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPDATER = os.path.join(ROOT, "scripts", "update_projects.py")
RUNTIME_DIR = os.path.join(ROOT, ".runtime")
LOG_FILE = os.path.join(RUNTIME_DIR, "update.log")

RUN_HOUR = 10
RUN_MINUTE = 0


def now():
    return datetime.now()


def next_run_at():
    target = now().replace(hour=RUN_HOUR, minute=RUN_MINUTE, second=0, microsecond=0)
    if target <= now():
        target += timedelta(days=1)
    return target


def append_log(line):
    os.makedirs(RUNTIME_DIR, exist_ok=True)
    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(line.rstrip("\n") + "\n")


def run_update():
    started = now()
    append_log("=" * 60)
    append_log("[%s] 定时同步开始" % started.strftime("%Y-%m-%d %H:%M:%S"))
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            proc = subprocess.run(
                [sys.executable, UPDATER],
                stdout=f,
                stderr=subprocess.STDOUT,
            )
        append_log(
            "[%s] 同步结束，退出码 %s"
            % (now().strftime("%Y-%m-%d %H:%M:%S"), proc.returncode)
        )
    except Exception as e:  # noqa: BLE001
        append_log("[%s] 调度异常：%s" % (now().strftime("%Y-%m-%d %H:%M:%S"), e))


def main():
    append_log("[%s] 调度器启动，每天 %02d:%02d 同步作品数据" % (
        now().strftime("%Y-%m-%d %H:%M:%S"), RUN_HOUR, RUN_MINUTE))
    while True:
        target = next_run_at()
        append_log(
            "[%s] 下次同步时间：%s"
            % (now().strftime("%Y-%m-%d %H:%M:%S"), target.strftime("%Y-%m-%d %H:%M:%S"))
        )
        while True:
            remaining = (target - now()).total_seconds()
            if remaining <= 0:
                break
            time.sleep(min(remaining, 300))
        run_update()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        append_log("[%s] 调度器收到中断，退出" % now().strftime("%Y-%m-%d %H:%M:%S"))
