#!/usr/bin/env node
/**
 * COSMO Code 预览静态服务器（带 Inspector 注入）
 *
 * 用途：替代 `python3 -m http.server 8000`，在预览态给 HTML 响应注入选区 Inspector。
 *
 * 为什么在容器里做注入：
 * - 预览页是跨域 iframe，宿主读不到它的 DOM；必须有脚本跑在页面里。
 * - 注入点在"开发服务器"这一层，因此不需要改 nginx / preview-relay，
 *   也不依赖用户项目里存在这段脚本（纯静态页面、构建产物都能生效）。
 * - 注入只发生在预览用的这个服务器进程上：用户源码一个字都不改。
 *
 * 注入两个 script 标签（顺序有意义）：
 *   1) 平台托管版：{平台域名}/static/preview-inspector.js
 *      —— 平台域名优先取 --platform-origin / COSMO_PLATFORM_ORIGIN，
 *         否则从页面请求的 Referer 推断（预览页被宿主 iframe 嵌入时 Referer 就是宿主 origin）；
 *         只接受 https（http 脚本会被浏览器的混合内容策略拦掉，纯属噪声）。
 *   2) 容器自带版：/__cosmo/preview-inspector.js
 *      —— 平台版没加载成功时（404 / 容器访问不到平台 / 离线部署）由它兜底。
 *   Inspector 自带幂等保护（window.__cosmoPreviewInspectorInstalled），
 *   所以第二个标签在第一个已生效时会自动退出，不需要 onerror 之类的兜底逻辑。
 *   好处：以后升级 Inspector 只要替换平台上的那一个文件，所有预览立即生效，
 *         不必等新任务重建容器。
 *
 * 用法：
 *   node serve-preview.mjs [port] [rootDir] [--platform-origin=https://code.cosmoplat.net]
 *   默认 port=8000，rootDir=当前工作目录
 *
 * 行为：
 *   GET /__cosmo/preview-inspector.js  -> 返回 Inspector 脚本本体
 *   GET *.html（或目录 index.html）     -> 在 </body> 前注入上面的 script 标签
 *   其它静态资源                        -> 原样返回
 *   未命中的无扩展名路径                -> 回落 index.html（兼容前端路由）
 */
import http from "node:http"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { DatabaseSync } from "node:sqlite"

const INSPECTOR_ROUTE = "/__cosmo/preview-inspector.js"
const PLATFORM_SCRIPT_PATH = "/static/preview-inspector.js"
const INSPECTOR_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "preview-inspector.js")
const PIN_API_ROUTE = "/api/pins"
const PIN_STORAGE_KEY = "pinnedKeys"

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
}

const port = Number(process.argv[2] || 8000)
const root = path.resolve(process.argv[3] || process.cwd())
/** 平台域名（可选）：--platform-origin=https://code.cosmoplat.net 或环境变量 COSMO_PLATFORM_ORIGIN */
const configuredPlatformOrigin = normalizeOrigin(
  (process.argv.find((arg) => arg.startsWith("--platform-origin=")) || "").slice("--platform-origin=".length) ||
    process.env.COSMO_PLATFORM_ORIGIN ||
    "",
)
const dbFile = path.join(root, ".runtime", "portfolio.db")
fs.mkdirSync(path.dirname(dbFile), { recursive: true })
const db = new DatabaseSync(dbFile)
db.exec(
  "CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
)
const getPinRow = db.prepare(
  "SELECT value, updated_at FROM site_settings WHERE key = ?",
)
const upsertPinRow = db.prepare(
  "INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
)

/** 上次使用的注入模式：只在模式变化时打日志，避免刷屏 */
let lastInjectMode = ""

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" })
  response.end(text)
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  })
  response.end(JSON.stringify(payload))
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on("data", (chunk) => {
      size += chunk.length
      if (size > 64 * 1024) {
        reject(new Error("body too large"))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8")
        resolve(text ? JSON.parse(text) : {})
      } catch (error) {
        reject(error)
      }
    })
    request.on("error", reject)
  })
}

function validatePinnedKeys(payload) {
  if (!payload || !Array.isArray(payload.pinnedKeys)) return null
  if (payload.pinnedKeys.length > 100) return null
  const result = []
  payload.pinnedKeys.forEach((value) => {
    const key = String(value || "").trim()
    if (!key || key.length > 200) return
    if (result.indexOf(key) === -1) result.push(key)
  })
  return result
}

async function handlePinApi(request, response) {
  try {
    if (request.method === "GET") {
      const row = getPinRow.get(PIN_STORAGE_KEY)
      if (!row) {
        sendJson(response, 200, { pinnedKeys: null, updatedAt: null })
        return
      }
      const parsed = JSON.parse(row.value)
      sendJson(response, 200, {
        pinnedKeys: Array.isArray(parsed) ? parsed : null,
        updatedAt: row.updated_at,
      })
      return
    }

    if (request.method === "PUT" || request.method === "POST") {
      const body = await readJsonBody(request)
      const pinnedKeys = validatePinnedKeys(body)
      if (!pinnedKeys) {
        sendJson(response, 400, { error: "invalid pinnedKeys" })
        return
      }
      const updatedAt = new Date().toISOString()
      upsertPinRow.run(PIN_STORAGE_KEY, JSON.stringify(pinnedKeys), updatedAt)
      sendJson(response, 200, { pinnedKeys, updatedAt })
      return
    }

    response.writeHead(405, { Allow: "GET, PUT" })
    response.end()
  } catch (error) {
    sendJson(response, 500, { error: "pin api failed" })
  }
}

/** 只接受 https origin：http 的脚本放进 https 页面会被浏览器按混合内容拦掉，纯属噪声 */
function normalizeOrigin(value) {
  if (!value || typeof value !== "string") return ""
  try {
    const url = new URL(value)
    return url.protocol === "https:" ? url.origin : ""
  } catch {
    return ""
  }
}

/** 平台域名：优先命令行/环境变量显式指定，否则从页面请求的 Referer 推断（iframe 的 Referer 就是宿主 origin） */
function resolvePlatformOrigin(request) {
  if (configuredPlatformOrigin) return configuredPlatformOrigin
  const referer = request.headers.referer
  if (!referer) return ""
  try {
    const url = new URL(referer)
    // 排除"预览页自己"：页面内跳转/刷新时 Referer 指向自己，
    // 拿它当平台 origin 会拼出「预览域/static/preview-inspector.js」这种自指 URL
    const ownHost = request.headers.host
    if (ownHost && url.host === ownHost) return ""
    return normalizeOrigin(url.origin)
  } catch {
    return ""
  }
}

/**
 * 后台探测平台上的 Inspector 是否可用（结果缓存 60 秒）。
 *
 * 为什么不在注入时同步探测、也不直接注入平台 URL：
 * script 标签是阻塞的 —— 若平台不可达（离线/私有化部署、网络隔离），
 * 浏览器会一直等到 TCP 超时，整页白屏。所以只在探测确认可用之后才改用平台版。
 * 探测本身是后台异步的，不阻塞任何预览请求。
 * 必须校验响应「内容」而不只是状态码：dev server 的 SPA fallback 会把未知路径也回
 * 200 + index.html，只看状态码会误判成"平台上有脚本"（实测踩到，浏览器把 HTML 当 JS 执行报语法错）。
 */
const platformProbe = { origin: "", ok: false, at: 0, probing: false }

function probePlatformInBackground(origin) {
  const now = Date.now()
  if (platformProbe.origin === origin && (platformProbe.probing || now - platformProbe.at < 60_000)) return
  platformProbe.origin = origin
  platformProbe.ok = false
  platformProbe.probing = true
  platformProbe.at = now
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1500)
  fetch(`${origin}${PLATFORM_SCRIPT_PATH}`, { method: "GET", signal: controller.signal })
    .then(async (response) => {
      const contentType = response.headers.get("content-type") || ""
      let body = ""
      try {
        body = await response.text()
      } catch {
        body = ""
      }
      platformProbe.ok = response.ok && contentType.includes("javascript") && body.includes("cosmoPreviewInspectorInstalled")
    })
    .catch(() => {
      platformProbe.ok = false
    })
    .finally(() => {
      clearTimeout(timer)
      platformProbe.probing = false
      platformProbe.at = Date.now()
    })
}

/** 注入 Inspector：`</body>` 优先，其次 `</html>`，都没有就追加；已注入过则跳过 */
function injectInspector(html, request) {
  if (html.includes(INSPECTOR_ROUTE)) return html
  const platformOrigin = resolvePlatformOrigin(request)
  // 显式配置的域名由运维保证可达，直接用；从 Referer 推断的要先探测通过
  const usePlatform = platformOrigin
    ? configuredPlatformOrigin
      ? true
      : platformProbe.origin === platformOrigin && platformProbe.ok
    : false
  if (platformOrigin && !configuredPlatformOrigin) probePlatformInBackground(platformOrigin)

  const tags = []
  if (usePlatform) {
    tags.push(`<script src="${platformOrigin}${PLATFORM_SCRIPT_PATH}" data-cosmo-inspector="platform"></script>`)
    if (lastInjectMode !== "platform+local") {
      lastInjectMode = "platform+local"
      console.log(`[serve-preview] inject: platform(${platformOrigin}) + local`)
    }
  } else if (lastInjectMode !== "local") {
    lastInjectMode = "local"
    console.log(
      platformOrigin
        ? "[serve-preview] inject: local only（平台副本尚未探测通过，先用本地副本）"
        : "[serve-preview] inject: local only（未取到 https 的宿主 origin）",
    )
  }
  tags.push(`<script src="${INSPECTOR_ROUTE}" data-cosmo-inspector="local"></script>`)
  const scriptTags = tags.join("\n")
  const lower = html.toLowerCase()
  const bodyIndex = lower.lastIndexOf("</body>")
  if (bodyIndex >= 0) return html.slice(0, bodyIndex) + scriptTags + "\n" + html.slice(bodyIndex)
  const htmlIndex = lower.lastIndexOf("</html>")
  if (htmlIndex >= 0) return html.slice(0, htmlIndex) + scriptTags + "\n" + html.slice(htmlIndex)
  return html + "\n" + scriptTags
}

function resolveFile(requestPath) {
  const decoded = decodeURIComponent(requestPath.split("?")[0])
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, "")
  const candidate = path.join(root, normalized)
  // 防目录穿越：解析后的路径必须仍在 root 内
  if (!candidate.startsWith(root)) return null
  if (!fs.existsSync(candidate)) return null
  const stat = fs.statSync(candidate)
  if (stat.isDirectory()) {
    const indexFile = path.join(candidate, "index.html")
    return fs.existsSync(indexFile) ? indexFile : null
  }
  return candidate
}

const server = http.createServer((request, response) => {
  const requestPath = request.url || "/"
  const pathname = requestPath.split("?")[0]

  if (pathname === PIN_API_ROUTE) {
    handlePinApi(request, response)
    return
  }

  if (pathname === INSPECTOR_ROUTE) {
    try {
      const script = fs.readFileSync(INSPECTOR_FILE)
      response.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      })
      response.end(script)
    } catch (error) {
      sendText(response, 500, `inspector script unavailable: ${error.message}`)
    }
    return
  }

  let filePath = resolveFile(requestPath)
  if (!filePath && !path.extname(requestPath.split("?")[0])) {
    // SPA 路由回落
    filePath = resolveFile("/index.html")
  }
  if (!filePath) {
    sendText(response, 404, "404 Not Found")
    return
  }

  const extension = path.extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[extension] || "application/octet-stream"

  try {
    if (extension === ".html" || extension === ".htm") {
      const html = fs.readFileSync(filePath, "utf8")
      response.writeHead(200, {
        "Content-Type": contentType,
        // 预览态不缓存 HTML，避免注入前的旧页面被浏览器留下
        "Cache-Control": "no-store",
      })
      response.end(injectInspector(html, request))
      return
    }
    const noStore = [".css", ".js", ".mjs", ".json", ".jsx", ".ts", ".tsx"].includes(
      extension,
    )
    response.writeHead(
      200,
      noStore
        ? { "Content-Type": contentType, "Cache-Control": "no-store" }
        : { "Content-Type": contentType },
    )
    fs.createReadStream(filePath).pipe(response)
  } catch (error) {
    sendText(response, 500, `failed to read file: ${error.message}`)
  }
})

server.listen(port, "0.0.0.0", () => {
  console.log(`[serve-preview] serving ${root} on http://0.0.0.0:${port}`)
  console.log(`[serve-preview] inspector local copy at ${INSPECTOR_ROUTE}`)
  console.log(
    configuredPlatformOrigin
      ? `[serve-preview] platform copy preferred: ${configuredPlatformOrigin}${PLATFORM_SCRIPT_PATH}`
      : "[serve-preview] platform copy: 未指定，将从页面 Referer 推断（取不到时只用本地副本）",
  )
})

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
