#!/usr/bin/env python3
"""从 COSMO Code 应用中心同步作品数据，生成 data/projects.js。

数据源：GET /api/v1/website/admin/publishes （需登录态 Cookie）
         GET /api/v1/website/categories      （公开）
规则：仅保留指定作者、状态为 approved 的应用，按平台分类聚合。

Cookie 从 .runtime/platform_cookie.txt 读取（已在 .gitignore 中忽略）。
任一步失败时不会覆盖已有数据文件，保证线上数据不被清空。
"""

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime

BASE = "https://code.cosmoplat.cn"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COOKIE_FILE = os.environ.get(
    "PORTFOLIO_COOKIE_FILE", os.path.join(ROOT, ".runtime", "platform_cookie.txt")
)
OUT_FILE = os.path.join(ROOT, "data", "projects.js")

SOURCE_AUTHOR = "李灯辉"
DISPLAY_AUTHOR = "竹溪"

PAGE_SIZE = 100
MAX_PAGES = 30


def log(msg):
    print("[%s] %s" % (datetime.now().strftime("%Y-%m-%d %H:%M:%S"), msg), flush=True)


def get_json(path, cookie, retries=2):
    url = BASE + path
    headers = {
        "Cookie": cookie,
        "Accept": "application/json",
        "Referer": BASE + "/console/app-center",
        "User-Agent": "Mozilla/5.0 (compatible; portfolio-sync/1.0)",
    }
    last_err = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", "ignore")
            except Exception:
                pass
            last_err = "HTTP %s %s %s" % (e.code, e.reason, body[:200])
            if e.code in (401, 403):
                break
        except Exception as e:  # noqa: BLE001
            last_err = "%s: %s" % (type(e).__name__, e)
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("请求失败 %s -> %s" % (path, last_err))


def main():
    if not os.path.exists(COOKIE_FILE):
        raise SystemExit(
            "缺少登录凭据文件：%s\n请把浏览器登录后的 Cookie 写入该文件。" % COOKIE_FILE
        )

    with open(COOKIE_FILE, encoding="utf-8") as f:
        cookie = f.read().strip()
    if not cookie:
        raise SystemExit("登录凭据文件为空：%s" % COOKIE_FILE)

    log("拉取分类 ...")
    cats = (get_json("/api/v1/website/categories", cookie).get("data")) or []

    cat_name = {}
    cat_order = {}
    sub_name = {}
    for i, c in enumerate(cats):
        cat_name[c["code"]] = c["name"]
        cat_order[c["code"]] = i
        for ch in c.get("children") or []:
            sub_name[ch["code"]] = ch["name"]

    log("拉取已发布应用 ...")
    first = get_json(
        "/api/v1/website/admin/publishes?%s"
        % urllib.parse.urlencode({"page": 1, "size": PAGE_SIZE}),
        cookie,
    )
    data = first.get("data") or {}
    total = data.get("total", 0)
    items = list(data.get("data") or [])
    page = 2
    while len(items) < total and page <= MAX_PAGES:
        resp = get_json(
            "/api/v1/website/admin/publishes?%s"
            % urllib.parse.urlencode({"page": page, "size": PAGE_SIZE}),
            cookie,
        )
        batch = ((resp.get("data") or {}).get("data")) or []
        if not batch:
            break
        items.extend(batch)
        page += 1
        time.sleep(0.2)

    dedup = {}
    for it in items:
        dedup[it.get("id")] = it
    items = list(dedup.values())
    log("共拉取 %d 条发布记录" % len(items))

    hits = [
        it
        for it in items
        if (it.get("applicant") or {}).get("name") == SOURCE_AUTHOR
        and it.get("status") == "approved"
    ]

    projects = []
    for it in hits:
        desc = (it.get("summary") or "").strip() or (it.get("description") or "").strip()
        subs = [sub_name.get(c, c) for c in (it.get("categories") or [])]
        projects.append(
            {
                "id": it["id"],
                "name": it.get("website_name") or "未命名应用",
                "cat": it.get("category") or "other",
                "catName": cat_name.get(it.get("category") or "other", it.get("category") or "其他"),
                "subs": subs,
                "desc": desc,
                "img": it.get("image_url") or "",
                "url": it.get("website_url") or "",
                "detail": "https://code.cosmoplat.cn/console/app-detail/" + it["id"],
                "views": it.get("view_count") or 0,
                "likes": it.get("like_count") or 0,
                "date": (it.get("created_at") or "")[:10],
            }
        )

    projects.sort(
        key=lambda p: (cat_order.get(p["cat"], 999), -p["views"], p["date"])
    )

    counts = {}
    for p in projects:
        counts[p["cat"]] = counts.get(p["cat"], 0) + 1

    cat_meta = [
        {"code": c["code"], "name": c["name"], "count": counts[c["code"]]}
        for c in cats
        if c["code"] in counts
    ]
    known = {m["code"] for m in cat_meta}
    for code, n in counts.items():
        if code not in known:
            cat_meta.append({"code": code, "name": cat_name.get(code, code), "count": n})

    payload = {
        "author": DISPLAY_AUTHOR,
        "platform": "COSMO Code",
        "updatedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "total": len(projects),
        "categories": cat_meta,
        "projects": projects,
    }

    js = (
        "/* 数据来源：COSMO Code 平台应用中心 · 作者 %s · 已发布应用 */\n"
        "/* 该文件由 scripts/update_projects.py 自动生成，请勿手工编辑 */\n"
        "window.PORTFOLIO_DATA = %s;\n"
        % (DISPLAY_AUTHOR, json.dumps(payload, ensure_ascii=False, indent=2))
    )

    os.makedirs(os.path.dirname(OUT_FILE), exist_ok=True)
    tmp = OUT_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(js)
    os.replace(tmp, OUT_FILE)

    log("已更新 %s：%d 个应用 / %d 个分类" % (OUT_FILE, len(projects), len(cat_meta)))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        log("同步失败：%s" % e)
        sys.exit(1)
