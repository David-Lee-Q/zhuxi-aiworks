/**
 * COSMO Code 预览选区 Inspector
 *
 * 运行在"被预览的页面"里（由预览服务器注入，见同目录 serve-preview.mjs），
 * 负责：鼠标悬停高亮 -> 点击选中 -> 采集元素信息 -> postMessage 回报宿主。
 *
 * 三条设计约束：
 * 1. 只在被 iframe 嵌入时工作。正式发布出去的站点里本脚本保持完全静默，
 *    不会出现任何高亮/监听 UI（这也是"注入不污染发布站点"的前提）。
 * 2. 预览页与宿主是跨域（形如 https://8000-<hash>.code.cosmoplat.net 与主站），
 *    宿主拿不到这里的 DOM，唯一通道是 postMessage。
 * 3. 上报内容只作为"定位线索"：不带 input/textarea 的 value、不带 cookie、
 *    不带整页内容，文本与 HTML 都截断。
 */
(function () {
  "use strict"

  var SOURCE = "cosmo-preview-inspector"
  var VERSION = 1
  var MAX_TEXT_LENGTH = 120
  var MAX_HTML_LENGTH = 300
  var MAX_CLASS_LENGTH = 200
  var MAX_SELECTOR_LENGTH = 300
  var MAX_DATA_ATTRIBUTES = 8

  var HOVER_BOX_ID = "__cosmo-inspector-hover"
  var MARK_BOX_ID = "__cosmo-inspector-mark"

  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, META: 1, LINK: 1, HEAD: 1, TITLE: 1, TEMPLATE: 1, HTML: 1, BODY: 1,
  }

  /** 用户"直觉上想选"的元素：命中就停，否则继续向上找 */
  var PREFERRED_TAGS = {
    H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, P: 1, SPAN: 1, A: 1, BUTTON: 1, IMG: 1, LI: 1,
    TD: 1, TH: 1, LABEL: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, PRE: 1, CODE: 1, BLOCKQUOTE: 1,
    SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, NAV: 1, ASIDE: 1, MAIN: 1, FORM: 1,
    TABLE: 1, UL: 1, OL: 1, DIV: 1, FIGURE: 1, FIGCAPTION: 1, VIDEO: 1, CANVAS: 1, IFRAME: 1,
  }

  if (window.__cosmoPreviewInspectorInstalled) return
  window.__cosmoPreviewInspectorInstalled = true

  // 只有被别的页面嵌入时才工作；直接打开（正式发布站点）时保持静默
  if (!window.parent || window.parent === window) return

  var enabled = false
  var hoverElement = null
  var markedElement = null
  var hoverBox = null
  var markBox = null
  var readySent = false
  var frameRequested = false

  function targetOrigin() {
    try {
      return document.referrer ? new URL(document.referrer).origin : "*"
    } catch (error) {
      return "*"
    }
  }

  function send(type, payload) {
    var message = { __cosmoPreviewInspector: SOURCE, type: type }
    if (payload) {
      for (var key in payload) {
        if (Object.prototype.hasOwnProperty.call(payload, key)) message[key] = payload[key]
      }
    }
    try {
      window.parent.postMessage(message, targetOrigin())
    } catch (error) {
      // 宿主可能已卸载，忽略即可
    }
  }

  function truncate(value, maxLength) {
    if (typeof value !== "string") return ""
    var normalized = value.replace(/\s+/g, " ").trim()
    return normalized.length > maxLength ? normalized.slice(0, maxLength) : normalized
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value)
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&")
  }

  function isUniqueId(element) {
    if (!element.id) return false
    try {
      return document.querySelectorAll("#" + cssEscape(element.id)).length === 1
    } catch (error) {
      return false
    }
  }

  /** 生成尽量稳定的 CSS 选择器（可能无法与源码一一对应，仅作为 grep 线索） */
  function buildSelector(element) {
    if (isUniqueId(element)) return "#" + element.id
    var parts = []
    var node = element
    while (node && node.nodeType === 1 && node !== document.body && parts.length < 5) {
      if (isUniqueId(node)) {
        parts.unshift("#" + node.id)
        break
      }
      var part = node.tagName.toLowerCase()
      var classes = []
      if (node.classList) {
        for (var i = 0; i < node.classList.length && classes.length < 2; i++) {
          var className = node.classList[i]
          if (className && className.length < 40) classes.push(cssEscape(className))
        }
      }
      if (classes.length > 0) part += "." + classes.join(".")
      var parent = node.parentElement
      if (parent) {
        var siblings = []
        for (var j = 0; j < parent.children.length; j++) {
          if (parent.children[j].tagName === node.tagName) siblings.push(parent.children[j])
        }
        if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")"
      }
      parts.unshift(part)
      node = parent
    }
    return truncate(parts.join(" > "), MAX_SELECTOR_LENGTH)
  }

  /** 增强字段：React 开发构建的元素上带着源码位置（拿不到就省略） */
  function resolveSource(element) {
    try {
      var keys = Object.keys(element)
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i]
        if (key.indexOf("__reactFiber$") !== 0 && key.indexOf("__reactInternalInstance$") !== 0) continue
        var fiber = element[key]
        var guard = 0
        while (fiber && guard++ < 40) {
          var source = fiber._debugSource || (fiber.memoizedProps && fiber.memoizedProps.__source)
          if (source && source.fileName) {
            return truncate(String(source.fileName) + ":" + String(source.lineNumber || 0), 200)
          }
          fiber = fiber.return
        }
      }
    } catch (error) {
      // ignore
    }
    return ""
  }

  function collectDataAttributes(element) {
    var result = {}
    var count = 0
    if (!element.attributes) return undefined
    for (var i = 0; i < element.attributes.length && count < MAX_DATA_ATTRIBUTES; i++) {
      var attribute = element.attributes[i]
      if (attribute.name.indexOf("data-") !== 0) continue
      if (attribute.name.indexOf("__cosmo") === 0) continue
      var value = truncate(attribute.value, 120)
      if (!value) continue
      result[attribute.name] = value
      count++
    }
    return count > 0 ? result : undefined
  }

  var FORM_TAGS = { INPUT: 1, TEXTAREA: 1, SELECT: 1, OPTION: 1 }

  /**
   * 取元素自身的 HTML，但**绝不带表单取值**：
   * outerHTML 会把 <input value="..."> 的密码/Token 原样带出去，
   * 而这段内容会被拼进聊天消息交给 AI，属于敏感信息外泄。
   */
  /** 把某个表单元素里的"值"清掉（含它自己：querySelectorAll 不含自身，必须单独处理） */
  function clearFormValue(node) {
    if (!node || !FORM_TAGS[node.tagName]) return
    // input 的默认值在 value 属性上；textarea 的默认值在文本子节点上；select 在 option 的 selected 上
    node.removeAttribute("value")
    if (node.tagName === "TEXTAREA") node.textContent = ""
    if (node.tagName === "SELECT" && node.querySelectorAll) {
      var options = node.querySelectorAll("option")
      for (var j = 0; j < options.length; j++) options[j].removeAttribute("selected")
    }
    if (node.tagName === "OPTION") node.removeAttribute("selected")
  }

  function safeOuterHTML(element) {
    var html = element.outerHTML || ""
    if (!html) return ""
    var hasFormControl = FORM_TAGS[element.tagName] || (element.querySelector && element.querySelector("input,textarea,select"))
    if (!hasFormControl) return truncate(html, MAX_HTML_LENGTH)
    try {
      var clone = element.cloneNode(true)
      // 选中的元素本身就是表单控件时（例如直接点了一个 textarea），也要清它自己的值
      clearFormValue(clone)
      var controls = clone.querySelectorAll ? clone.querySelectorAll("input,textarea,select") : []
      for (var i = 0; i < controls.length; i++) clearFormValue(controls[i])
      return truncate(clone.outerHTML || html, MAX_HTML_LENGTH)
    } catch (error) {
      // 兜底：克隆失败时宁可不给 HTML，也不冒泄露风险
      return ""
    }
  }

  function collectElementInfo(element) {
    var rect = element.getBoundingClientRect()
    var info = {
      tagName: String(element.tagName || "").toLowerCase(),
      text: truncate(element.textContent || "", MAX_TEXT_LENGTH),
      id: truncate(element.id || "", 120),
      className: truncate(
        typeof element.className === "string" ? element.className : (element.getAttribute && element.getAttribute("class")) || "",
        MAX_CLASS_LENGTH,
      ),
      selector: buildSelector(element),
      // 只取起始标签本身（含后代时做取值清理），避免把整棵子树带出去
      outerHTML: safeOuterHTML(element),
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    }
    var dataAttributes = collectDataAttributes(element)
    if (dataAttributes) info.dataAttributes = dataAttributes
    var source = resolveSource(element)
    if (source) info.source = source
    return info
  }

  /** 从事件目标向上找用户真正想选的那一层 */
  function pickElement(target) {
    var node = target
    var fallback = null
    while (node && node.nodeType === 1) {
      if (SKIP_TAGS[node.tagName]) {
        node = node.parentElement
        continue
      }
      if (!fallback) fallback = node
      if (PREFERRED_TAGS[node.tagName]) return node
      node = node.parentElement
    }
    return fallback
  }

  function ensureBoxes() {
    if (hoverBox && markBox) return
    hoverBox = document.createElement("div")
    hoverBox.id = HOVER_BOX_ID
    hoverBox.setAttribute("data-cosmo-inspector", "hover")
    hoverBox.style.cssText = [
      "position:fixed",
      "pointer-events:none",
      "z-index:2147483646",
      "border:1px dashed #005DDD",
      "background:rgba(0,93,221,0.08)",
      "border-radius:2px",
      "display:none",
      "box-sizing:border-box",
      "transition:all 60ms linear",
    ].join(";")
    markBox = document.createElement("div")
    markBox.id = MARK_BOX_ID
    markBox.setAttribute("data-cosmo-inspector", "mark")
    markBox.style.cssText = [
      "position:fixed",
      "pointer-events:none",
      "z-index:2147483647",
      "border:2px solid #ff6a00",
      "background:rgba(255,106,0,0.10)",
      "border-radius:2px",
      "display:none",
      "box-sizing:border-box",
    ].join(";")
    document.documentElement.appendChild(hoverBox)
    document.documentElement.appendChild(markBox)
  }

  function positionBox(box, element) {
    if (!box) return
    if (!element || !element.isConnected) {
      box.style.display = "none"
      return
    }
    var rect = element.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      box.style.display = "none"
      return
    }
    box.style.display = "block"
    box.style.left = rect.left + "px"
    box.style.top = rect.top + "px"
    box.style.width = rect.width + "px"
    box.style.height = rect.height + "px"
  }

  function refreshBoxes() {
    if (!enabled) return
    positionBox(hoverBox, hoverElement)
    positionBox(markBox, markedElement)
  }

  function scheduleRefresh() {
    if (frameRequested) return
    frameRequested = true
    window.requestAnimationFrame(function () {
      frameRequested = false
      refreshBoxes()
    })
  }

  function clearHover() {
    hoverElement = null
    if (hoverBox) hoverBox.style.display = "none"
  }

  function clearMark() {
    markedElement = null
    if (markBox) markBox.style.display = "none"
  }

  function onMouseMove(event) {
    if (!enabled) return
    var element = pickElement(event.target)
    if (element === hoverElement) return
    hoverElement = element
    positionBox(hoverBox, hoverElement)
  }

  function onMouseLeaveDocument() {
    if (!enabled) return
    clearHover()
  }

  // 选择模式下阻断页面自身的交互：不跳转、不提交、不触发按钮逻辑
  function onMouseDown(event) {
    if (!enabled) return
    event.preventDefault()
    event.stopPropagation()
  }

  function onClick(event) {
    if (!enabled) return
    event.preventDefault()
    event.stopPropagation()
    var element = pickElement(event.target)
    if (!element) return
    markedElement = element
    clearHover()
    positionBox(markBox, markedElement)
    send("pick", { element: collectElementInfo(element) })
  }

  function onSubmit(event) {
    if (!enabled) return
    event.preventDefault()
    event.stopPropagation()
  }

  function onScrollOrResize() {
    if (!enabled) return
    scheduleRefresh()
    reportLayout()
  }

  /**
   * 把"被选中元素现在的屏幕坐标"上报给宿主（节流 150ms）。
   * 页内高亮框自己会重画，但宿主侧的气泡/轮廓是用快照坐标定位的；
   * 不上报的话用户"选一下、滚一下、再写批注"时气泡会飘到无关内容上。
   */
  var layoutTimer = 0
  function reportLayout() {
    if (layoutTimer) return
    layoutTimer = window.setTimeout(function () {
      layoutTimer = 0
      if (!enabled) return
      if (!markedElement || !markedElement.isConnected) {
        send("layout", { rect: null })
        return
      }
      var rect = markedElement.getBoundingClientRect()
      if (!rect.width && !rect.height) {
        send("layout", { rect: null })
        return
      }
      send("layout", { rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } })
    }, 150)
  }

  var listenersAttached = false
  function attachListeners() {
    if (listenersAttached) return
    listenersAttached = true
    document.addEventListener("mousemove", onMouseMove, true)
    document.addEventListener("mouseleave", onMouseLeaveDocument, true)
    document.addEventListener("mousedown", onMouseDown, true)
    document.addEventListener("click", onClick, true)
    document.addEventListener("submit", onSubmit, true)
    window.addEventListener("scroll", onScrollOrResize, true)
    window.addEventListener("resize", onScrollOrResize, true)
  }

  function detachListeners() {
    if (!listenersAttached) return
    listenersAttached = false
    document.removeEventListener("mousemove", onMouseMove, true)
    document.removeEventListener("mouseleave", onMouseLeaveDocument, true)
    document.removeEventListener("mousedown", onMouseDown, true)
    document.removeEventListener("click", onClick, true)
    document.removeEventListener("submit", onSubmit, true)
    window.removeEventListener("scroll", onScrollOrResize, true)
    window.removeEventListener("resize", onScrollOrResize, true)
  }

  // ---- 单页应用换路由时上报 navigated（只在真的换页时发，避免误解为"页面变了"）----
  var navigationWatching = false
  var historyOriginals = {}
  var lastPageUrl = ""

  function currentPageUrl() {
    return location.pathname + location.search
  }

  function notifyNavigation() {
    if (!enabled) return
    var current = currentPageUrl()
    if (current === lastPageUrl) return
    lastPageUrl = current
    send("navigated", { pageUrl: current })
  }

  function startNavigationWatch() {
    if (navigationWatching) return
    navigationWatching = true
    lastPageUrl = currentPageUrl()
    window.addEventListener("popstate", notifyNavigation)
    window.addEventListener("hashchange", notifyNavigation)
    // pushState/replaceState 不触发事件，需要包一层；禁用时会还原
    var methods = ["pushState", "replaceState"]
    for (var i = 0; i < methods.length; i++) {
      var name = methods[i]
      var original = history[name]
      if (typeof original !== "function") continue
      historyOriginals[name] = original
      history[name] = (function (fn) {
        return function () {
          var result = fn.apply(this, arguments)
          notifyNavigation()
          return result
        }
      })(original)
    }
  }

  function stopNavigationWatch() {
    if (!navigationWatching) return
    navigationWatching = false
    window.removeEventListener("popstate", notifyNavigation)
    window.removeEventListener("hashchange", notifyNavigation)
    for (var name in historyOriginals) {
      if (Object.prototype.hasOwnProperty.call(historyOriginals, name)) history[name] = historyOriginals[name]
    }
    historyOriginals = {}
  }

  function enable() {
    enabled = true
    ensureBoxes()
    attachListeners()
    startNavigationWatch()
    document.documentElement.style.cursor = "crosshair"
  }

  function disable() {
    enabled = false
    clearHover()
    clearMark()
    detachListeners()
    stopNavigationWatch()
    if (layoutTimer) {
      window.clearTimeout(layoutTimer)
      layoutTimer = 0
    }
    document.documentElement.style.cursor = ""
  }

  window.addEventListener("message", function (event) {
    var data = event.data
    if (!data || typeof data !== "object") return
    if (data.__cosmoPreviewInspector !== SOURCE) return
    // 只接受来自父窗口的指令；预览页内部其它 iframe 发来的消息一律忽略
    if (event.source !== window.parent) return
    if (data.type === "enable") {
      // 只补报 ready，**不要**在这里发 navigated：
      // navigated 的语义是"页面变了"，宿主收到会清空选区；
      // 每次 enable 都发会把用户刚选中的元素立刻清掉（2026-10-16 实测踩到）。
      // 页面切换由 startNavigationWatch() 单独上报。
      send("ready", { version: VERSION })
      enable()
      return
    }
    if (data.type === "disable") {
      disable()
      return
    }
    if (data.type === "clear") {
      clearMark()
    }
  })

  function announceReady() {
    if (readySent) return
    readySent = true
    send("ready", { version: VERSION })
    // 单页应用里换路由不会重新加载文档，这里兜底再报一次
    send("navigated", { pageUrl: location.pathname + location.search })
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", announceReady)
  } else {
    announceReady()
  }
})()
