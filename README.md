<div align="center">
  <img src="https://img.shields.io/badge/Portfolio-AI%20Coding-0ea5e9?style=for-the-badge" alt="Portfolio">

  <h1>竹溪 AI Coding 作品集</h1>
  <p>竹溪 AI Coding 作品集，基于静态站点与 COSMO Code 应用中心数据的个人作品集网站，聚合展示 AI 编程实践项目、应用案例与作品详情，支持项目分类浏览与在线预览。</p>

  <p>
    <a href="https://github.com/David-Lee-Q/zhuxi-aiworks">
      <img src="https://img.shields.io/badge/GitHub-zhuxi-aiworks-181717?logo=github&logoColor=white" alt="GitHub">
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/HTML5-Static-2496ed?logo=html5&logoColor=white" alt="HTML5">
    <img src="https://img.shields.io/badge/CSS3-Responsive-264de4?logo=css3&logoColor=white" alt="CSS3">
    <img src="https://img.shields.io/badge/JavaScript-Vanilla-f7df1e?logo=javascript&logoColor=black" alt="JavaScript">
    <img src="https://img.shields.io/badge/Node.js-Preview-339933?logo=node.js&logoColor=white" alt="Node.js">
    <img src="https://img.shields.io/badge/Python3-Sync-3776ab?logo=python&logoColor=white" alt="Python">
  </p>

  <p>
    <a href="#特性">特性</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#功能模块">功能模块</a> ·
    <a href="#作品数据同步">作品数据同步</a> ·
    <a href="#配置说明">配置说明</a> ·
    <a href="#安全说明">安全说明</a> ·
    <a href="#仓库地址">仓库地址</a>
  </p>
</div>

---

## 特性

- **静态作品集页面** - 单页展示个人介绍、技能、精选作品与联系方式
- **真实作品数据** - 从 COSMO Code 应用中心同步已发布应用
- **分类筛选** - 按平台分类浏览作品
- **作品搜索** - 支持按应用名称、描述、分类和标签搜索
- **排序与置顶** - 默认按发布时间倒序，支持在作品卡片上手动置顶 / 取消置顶
- **云端置顶状态** - 置顶和排序状态保存到服务内 SQLite，便于多设备读取同一状态
- **自动同步** - 支持手动同步与每天 `10:00` 定时同步
- **预览服务** - 固定 `8000` 端口启动，根路径访问首页
- **选区 Inspector** - 预览页支持点选元素，辅助定位前端样式问题

---

## 技术栈

| 技术 | 说明 |
|------|------|
| HTML5 | 页面结构与内容承载 |
| CSS3 | 视觉样式、响应式布局、立体方糖样式 |
| Vanilla JavaScript | 导航、动画、作品渲染、分类筛选与搜索 |
| Node.js | 静态预览服务器、Inspector 脚本注入与置顶状态 API |
| Python 3 | COSMO Code 数据同步与定时调度 |
| Bash | 服务启动、停止与端口释放 |

---

## 快速开始

依赖：

- Node.js
- Python 3，仅作品数据同步需要
- `ss` 与 `curl`，用于启动脚本和停止脚本

启动服务：

```bash
bash start.sh
```

停止服务：

```bash
bash stop.sh
```

服务启动后访问本机 `8000` 端口根路径即可打开首页。

启动说明：

- `start.sh` 会先调用 `stop.sh` 释放 `8000` 端口
- 然后后台启动 `scripts/serve-preview.mjs`
- 启动后会轮询检查首页是否就绪
- 服务日志写入 `.runtime/web.log`

停止说明：

- `stop.sh` 通过 `ss -ltnp` 提取监听 `8000` 端口的 PID
- 不依赖 `fuser` 或 `lsof`

---

## 功能模块

<table>
  <tr>
    <td width="50%">
      <h4>首屏与个人介绍</h4>
      <ul>
        <li>个人定位与能力概述</li>
        <li>交付项目、开源仓库、经验数据展示</li>
        <li>终端风格视觉区</li>
      </ul>
    </td>
    <td width="50%">
      <h4>关于与技能</h4>
      <ul>
        <li>工程化 AI 协作理念</li>
        <li>能力方向立体方糖展示</li>
        <li>语言框架、AI 工具链与工程工具展示</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h4>精选作品</h4>
      <ul>
        <li>展示 COSMO Code 平台已发布应用</li>
        <li>按平台分类筛选</li>
        <li>支持关键词搜索</li>
        <li>默认按发布时间倒序</li>
        <li>卡片上支持置顶 / 取消置顶</li>
        <li>置顶状态通过 `/api/pins` 保存到 SQLite</li>
        <li>展示浏览量、点赞数、体验入口与详情入口</li>
      </ul>
    </td>
    <td width="50%">
      <h4>联系与预览</h4>
      <ul>
        <li>邮箱、电话、微信二维码</li>
        <li>静态服务固定端口启动</li>
        <li>预览选区 Inspector 辅助调试</li>
        <li>同步失败时保留旧作品数据</li>
      </ul>
    </td>
  </tr>
</table>

---

## 作品数据同步

手动同步：

```bash
python3 scripts/update_projects.py
```

数据来源：

| 接口 | 说明 |
|------|------|
| `/api/v1/website/categories` | 获取平台分类 |
| `/api/v1/website/admin/publishes` | 获取发布应用列表 |

同步规则：

- 仅保留 `scripts/update_projects.py` 中指定的源作者
- 仅保留 `status` 为 `approved` 的应用
- 按平台分类聚合
- 输出到 `data/projects.js`
- `data/pins.js` 可作为初始置顶默认值，不会被自动同步覆盖
- 页面卡片上的置顶操作通过 `/api/pins` 保存到 SQLite
- 浏览器本地存储仅作为云端接口不可用时的临时缓存

`data/projects.js` 是自动生成文件，不建议手工编辑。

定时同步：

```bash
python3 scripts/scheduler.py
```

调度器会在每天 `10:00` 调用一次同步脚本，日志写入 `.runtime/update.log`。

后台运行示例：

```bash
mkdir -p .runtime
nohup python3 scripts/scheduler.py > .runtime/scheduler.log 2>&1 &
```

容器或任务重启后需要重新启动调度器。

---

## 数据存储

作品数据以静态 JS 文件形式保存在：

```text
data/projects.js
data/pins.js
```

置顶和排序状态保存在服务内 SQLite：

```text
.runtime/portfolio.db
```

预览服务器提供：

```text
GET /api/pins
PUT /api/pins
```

页面运行时读取 `window.PORTFOLIO_DATA` 渲染作品列表，并优先从 `/api/pins` 读取云端置顶状态。`data/pins.js` 只作为云端状态为空时的初始默认值；浏览器本地存储用于接口不可用时兜底。未置顶作品按发布时间倒序展示。

当前选择 SQLite，数据保存在容器内 `.runtime/` 目录；容器重建或任务删除后可能丢失。若需要长期跨环境保留，建议切换平台托管 MySQL。

---

## 配置说明

| 配置项 | 位置 | 说明 |
|--------|------|------|
| `platform_cookie.txt` | `.runtime/` | COSMO Code 登录态 Cookie 文件 |
| `PORTFOLIO_COOKIE_FILE` | 环境变量 | 可选，覆盖默认 Cookie 文件路径 |
| `SOURCE_AUTHOR` | `scripts/update_projects.py` | 数据源作者过滤值 |
| `DISPLAY_AUTHOR` | `scripts/update_projects.py` | 网站展示作者名 |
| `BASE` | `scripts/update_projects.py` | COSMO Code 平台地址 |
| `PAGE_SIZE` | `scripts/update_projects.py` | 发布列表分页大小 |
| `MAX_PAGES` | `scripts/update_projects.py` | 最大拉取页数 |
| `PORTFOLIO_PINS` | `data/pins.js` | 可选初始置顶列表，支持项目 `id` 或名称 |
| `portfolio.db` | `.runtime/` | SQLite 数据库，保存云端置顶和排序状态 |

---

## 项目结构

```text
.
├── index.html
├── styles.css
├── script.js
├── start.sh
├── stop.sh
├── README.md
├── assets/
│   ├── wechat-qr.jpg
│   ├── logo.svg
│   ├── logo.jpg
│   ├── favicon.png
│   └── apple-touch-icon.png
├── data/
│   ├── projects.js
│   └── pins.js
└── scripts/
    ├── serve-preview.mjs
    ├── preview-inspector.js
    ├── update_projects.py
    └── scheduler.py
```

---

## 部署

本项目为静态站点，没有前端构建步骤。

启动：

```bash
bash start.sh
```

停止：

```bash
bash stop.sh
```

如需更新作品数据：

```bash
python3 scripts/update_projects.py
```

---

## 常见问题

### 预览地址打不开

检查端口监听状态：

```bash
ss -ltnp
```

重新启动服务：

```bash
bash stop.sh
bash start.sh
```

### 作品数据没有更新

手动执行同步：

```bash
python3 scripts/update_projects.py
```

查看同步日志：

```text
.runtime/update.log
```

如果 Cookie 缺失或失效，需要更新：

```text
.runtime/platform_cookie.txt
```

### 样式看起来没有生效

预览服务对 HTML、CSS、JS 使用 `Cache-Control: no-store`。如果仍看到旧样式，优先强制刷新预览页。

---

## 安全说明

- `.runtime/` 目录已被 `.gitignore` 忽略
- 不要把 Cookie、日志、PID 文件或个人敏感信息提交到仓库
- 同步脚本只读取 COSMO Code 应用中心数据
- 本项目不包含账号密码登录、数据库凭据或第三方 API Key

---

## 仓库地址

- GitHub：[David-Lee-Q/zhuxi-aiworks](https://github.com/David-Lee-Q/zhuxi-aiworks)

---

<div align="center">
  <sub>Built with AI Coding workflow</sub>
</div>
