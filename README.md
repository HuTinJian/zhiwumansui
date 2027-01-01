# 织雾满穗（ZhiMist）

一个纯静态的个人资料库与在线工具站点（含 Roblox 音乐 ID 宝库）+ Cloudflare Pages Functions 后端（D1 数据库）。
静态页面由浏览器直接打开，所有动态能力（歌曲增删、无效音乐ID上报与下架、鸣谢、热门统计、
访问渠道统计、后台登录）都由 `functions/api/` 下的函数提供。

> 技术栈：原生 HTML / CSS / JS + Cloudflare Pages Functions（Workers 运行时）+ Cloudflare D1（SQLite）。
> 无构建步骤、无 npm 依赖；`functions/` 里的代码只使用 Web 标准 API（`fetch`、`crypto.subtle`、`Response`）。

> 🌐 线上地址：**https://zhiwumansui.pages.dev**
> 🔑 后台入口：**不在仓库里写**（入口机制与密码见站主的私人笔记）。
> 这样做的原因：README 在 Pages 上是公开可访问的，写清入口等于给扫描器指路。

---

## 零、懒得看文档？三句话讲完

1. **代码推到 GitHub**（GitHub 只负责存代码）。
2. **Cloudflare 后台 → Workers & Pages → 连接这个 GitHub 仓库**，构建命令留空、输出目录填 `.`。
3. **建一个 D1 数据库**（绑定名必须叫 `DB`），跑一次 `schema.sql` 建表，
   再在 Settings 里加两个 Secret：`AUTH_HASH`（管理员密码的哈希）和 `AUTH_TOKEN`（一长串随机字符）。
   改完**重新部署一次**。

做完这三步，网站就能用了。详细的每一步（包括怎么算出 `AUTH_HASH`、`AUTH_TOKEN`）看下面第三节。

---

## 一、目录结构

```
.
├── index.html                 主页（卡片入口 + 站点介绍）
├── roblox_music.html          卡片1 · Roblox ID 宝库（搜索 / 分页 / 随机 / 复制 / 收藏 / 无效处理上报）
├── thanks.html                ❤️ 鸣谢名单（页内三个切换：👑 赞助者 / 🎮 Roblox ID 宝库 / 🙏 玩家感谢）
├── admin.html                 后台管理页（需登录，标签栏 4 个标签：卡片 / 鸣谢 / 功能建议 / 数据统计）
├── law.html                   ⚖️ 法律页（站点定位 / 隐私说明 / 联系方式）
├── 404.html                   找不到页面时显示的页面（Cloudflare Pages 会自动使用它）
├── css/                       样式
│   ├── style.css              全站共用样式（颜色、按钮、弹窗、主题、精简模式）
│   ├── wild.css               站点外壳补充（新导航、手机抽屉、首页卡片、设置面板）
│   └── update-modal.css       版本更新弹窗专用（只在要弹公告时才加载）
├── js/
│   ├── auth.js                登录弹窗、登录态检查、后台入口（连点标题 3 次）
│   ├── admin.js               后台各模块逻辑（无效音乐ID管理 / 鸣谢（含赞助者） / 歌曲）
│   ├── common.js              全站共用：弹窗、提示、主题、浏览器身份、更新公告
│   ├── wild.js                站点外壳：统一导航、手机抽屉、设置面板（页面已改用它）
│   ├── turnstile.js           Cloudflare Turnstile 一次性通行证（没填 Site Key 就完全静默）
│   └── ...                    其它页面脚本
├── data/
│   ├── roblox_music.json      站点内置的歌曲数据（静态、只读）
│   ├── roblox_music_dates.json 音频日期表：id → [Roblox 官方发布日期, 本站收录日期]
│   ├── sponsors.json          👑 赞助者底档（静态、只读；后台加的那些存在 D1 里）
│   ├── thanks.json            🎮 Roblox ID 宝库（鸣谢名单）的本地档案（静态、只读；结构同 GET /api/thanks）
│   ├── thanks-players.json    🙏 玩家感谢的本地档案（静态、只读）
│   ├── updates.json           站点更新公告（由 AI 直接写这个文件，页面读它）
│   └── admin_quarantine.json  已下架（原开发者隔离区）的静态快照（由后台「🚫 无效音乐ID管理 → 📤 导出」得到）
├── images/                    图片资源
├── functions/
│   └── api/                   Cloudflare Pages Functions（后端 API）
│       ├── _middleware.js     /api/* 专用：突发限速 + 请求体上限 + 安全响应头（2026-10-05 新增）
│       ├── _utils.js          共享工具：响应封装、Cookie、会话签名、限速、同源校验、Turnstile 校验
│       ├── _time.js           时间格式化小工具
│       ├── auth/              login.js（登录）/ check.js（登录态）/ logout.js（退出）
│       ├── songs/             list.js / add.js / delete.js / clear.js / export.js / submit.js / submissions.js
│       │                      _submission_review.js（快速投稿审核，与无效处理同判据）/ _submission_store.js（通过/驳回/删除 SQL）
│       ├── quarantine/        list.js / import.js / delete.js（已下架名单，界面上叫「已下架」）
│       ├── invalid/           report.js（访客上报）/ withdraw.js（撤销上报）/ list.js / mine.js / handle.js / verify.js（体检 ID 存不存在）
│       │                      _invalid_actions.js（下架 / 驳回的共享 SQL）/ _invalid_audit.js（上报后的自动审核）
│       ├── hot/               list.js（公开榜单）/ report.js（上报）/ delete.js（后台清榜）
│       ├── notices/           mine.js（后台公告）
│       ├── suggestions/       submit.js（公开提交）/ list.js / handle.js（后台）/ health.js（自检建表）/ _schema.js（自动建表）
│       ├── thanks.js          鸣谢名单（GET 公开，POST 需登录）
│       ├── updates.js         版本公告（GET 公开，写需登录；**页面已改读 data/updates.json，这里只当备胎**）
│       └── risk.js            风险弹窗版本
├── schema.sql                 D1 建表语句（**全新部署**跑这个）
├── migrations.sql             D1 增量迁移（**老库补字段**跑这个，见第五节）
├── _headers                   Cloudflare Pages 静态资源响应头（安全头 + 缓存策略）
├── _redirects                 旧地址跳转：/sponsor、/support → 鸣谢页（301），/emergency/* → 首页（302）
├── robots.txt                 「请勿抓取」声明（挡规矩的 AI 采集爬虫，2026-10-05 新增）
├── .gitignore                 忽略 .dev.vars（本地密钥）等
└── README.md                  本文件
```

---

## 二、本地预览

需要 Node.js（仅用于运行 wrangler 开发服务器，站点本身不需要 Node）。

```bash
# 首次：安装 wrangler（不必写进 package.json）
npm install -g wrangler
# 或者直接用 npx（每次临时下载）
npx wrangler --version
```

**1）准备本地密钥**：在仓库根目录新建 `.dev.vars`（已被 `.gitignore` 忽略）：

```
AUTH_HASH="把这里换成你的 sha512 小写十六进制"
AUTH_TOKEN="把这里换成长随机串"
```

**2）启动本地服务器**（必须在仓库根目录执行，`functions/` 才会被识别）：

```bash
npx wrangler pages dev . --d1 DB=<数据库名或本地 id>
```

**3）本地数据库**：本地预览使用 `.wrangler/state` 下的本地 D1，首次执行一次建表：

```bash
npx wrangler d1 execute <数据库名> --local --file=./schema.sql
```

**4）打开** wrangler 输出的地址（通常是 <http://localhost:8788>）。

> ⚠️ 登录 Cookie 带 `Secure` 属性，部分浏览器在纯 `http://localhost` 下不会保存它，
> 导致「登录成功但仍是未登录」。要测后台功能，建议直接部署到 Cloudflare Pages
> （自带 https）用预览域名测试，而不是依赖本地 http。

不想起本地服务时，也可以直接双击 `index.html` 打开：此时没有任何 API，
页面会自动降级为「只读本地数据」模式（见下文 GitHub Pages 一节），
能看数据、能搜索复制，但无效上报 / 统计 / 后台都不可用。

---

## 三、Cloudflare Pages 部署（推荐）

### 1. 创建 D1 数据库

```bash
npx wrangler d1 create zhimist-db
```

**绑定名必须是 `DB`**：`functions/` 下的代码统一通过 `env.DB` 访问数据库，改名会让所有接口 500。

数据库建好之后，**在 Cloudflare 后台把这个数据库绑到 Pages 项目上**：

```
Workers & Pages → 你的 Pages 项目 → Settings → Functions
  → D1 database bindings → 变量名填 DB → 选择你的数据库 → 保存
```

> ⚠️ **本项目故意不放 `wrangler.toml`，请不要自己新建一个。**
>
> Cloudflare 有个新功能会自动读取仓库里的 `wrangler.toml`。一旦这个文件存在，
> 它就会**改用文件里的 D1 绑定**，而不是后台设置里的那一个。
> 如果文件里的 `database_id` 是占位符或者填错了，部署会直接失败并报：
>
> ```
> Error 8000022: Invalid database UUID (...)
> ```
>
> 所以绑定只在后台配一次就够了，别写进文件里。

### 2. 执行 schema.sql 建表

二选一：

```bash
# 方式 A：命令行（在仓库根目录，--remote 表示操作线上库）
npx wrangler d1 execute zhimist-db --remote --file=./schema.sql
```

```
# 方式 B：控制台
Workers & Pages → D1 → 选择数据库 → Console → 粘贴 schema.sql 的全部内容 → Execute
```

`schema.sql` 会创建：`invalid_reports`、`quarantine_admin`、`songs_extra`、`thanks`、
`page_updates`、`hot_songs`、`feedback`（已下线，仅留档）以及若干索引，
语句都是 `CREATE TABLE IF NOT EXISTS`，重复执行安全。

> 2026-10-05：`invalid_reports` 是这轮新增的「无效音乐 ID 上报」表；`quarantine_admin`
> 继续当「已下架名单」用（界面文案叫「已下架」，表名没改）。`feedback` 表**不再写入**，
> 只是老数据留档，不删。

### 2.5 老库要补跑一次 migrations.sql ⚠️

**如果你的数据库是之前建的**，光重跑 `schema.sql` 是不够的 ——
`CREATE TABLE IF NOT EXISTS` 见到表已存在就直接跳过，**不会给已有的表补新字段**。

所以老库要再跑一次 `migrations.sql`（里面每一段都可以重复执行）。

> **⚠️ 这里最容易踩的坑**：Cloudflare 网页上的 D1 Console 是一个 **SQL 查询框**，
> 只认 SQL 语句。**千万不要把 `npx wrangler ...` 那种命令行粘进去** ——
> 那样只会得到一句 `near "npx": syntax error`。

**方式 A：网页版（推荐，什么都不用装）**

```
Cloudflare 面板 → Workers & Pages → D1 → 选中你的库 → Console
```

然后把 `migrations.sql` 里的内容粘进去执行：

1. **第 1 组**：3 条 `ALTER TABLE feedback ADD COLUMN ...`（历史遗留，跑过就跳过）——
   某条报 `duplicate column name: xxx` 是正常的，跳过它继续下一条；
   最后那条 `CREATE INDEX`（`idx_feedback_client`）可以单独执行。
2. **第 2 组**（2026-10-05 新增，本轮必须跑）：`invalid_reports` 建表 + 两个索引
   （`idx_invalid_unique` / `idx_invalid_status`），整段可以重复执行。
   不跑这一段的话，前台点「🚫 无效处理」会 500（接口找不到表）。

> 老库里那五张表按 **`d1-drop-blog.sql`** 里的语句 DROP 掉即可。

**方式 B：命令行版（要装 Node.js，而且要在你自己电脑的终端里跑）**

```bash
# 注意：这是在【你自己电脑的终端】里执行，不是在 Cloudflare 网页里
npx wrangler d1 execute zhimist-db --remote --file=./migrations.sql
```

### 3. 生成 AUTH_HASH（管理员密码的哈希）

`AUTH_HASH` = 管理员密码的 **SHA-512，小写十六进制**（128 个字符），只存哈希、不存明文：

```bash
# Node.js
node -e "console.log(require('crypto').createHash('sha512').update('你的管理员密码').digest('hex'))"

# 或者 OpenSSL
printf '%s' '你的管理员密码' | openssl sha512
```

把输出**原样**（小写十六进制）填到 `AUTH_HASH`。登录时后端对输入的密码做同样的
SHA-512 再做**定长比较**，所以大小写不一致会直接登录失败。

### 4. 生成 AUTH_TOKEN（会话签名密钥）

`AUTH_TOKEN` 用来给登录会话签名（`HMAC-SHA256(exp, AUTH_TOKEN)`），必须是长随机串，
不要用有意义的单词、不要复用密码：

```bash
# Node.js：48 字节随机 → 96 位十六进制
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 或者 OpenSSL
openssl rand -hex 48
```

轮换 `AUTH_TOKEN` 会让所有已登录会话立刻失效（所有管理员需要重新登录），这是预期行为。

### 5. 在 Pages 项目里配置变量与绑定

Cloudflare 控制台 → Workers & Pages → 你的 Pages 项目：

| 位置 | 需要配置 |
| --- | --- |
| Settings → Variables and Secrets | `AUTH_HASH`（类型 **Secret**）、`AUTH_TOKEN`（类型 **Secret**） |
| Settings → Functions → D1 database bindings | 变量名 **`DB`** → 选择第 1 步创建的数据库 |
| Settings → Builds & deployments | 构建命令留空、输出目录填 `.`（纯静态，无构建步骤） |

保存后**重新部署**一次，让绑定生效。

> 部署自检：`DB` / `AUTH_HASH` / `AUTH_TOKEN` 三个任意缺一个，
> 登录接口会明确返回 `{"ok":false,"error":"server misconfigured"}`（HTTP 500），
> 并在函数日志里打印缺少了哪一项——不会再出现「明明没配密钥却提示登录成功」的情况。

### 6. 部署

```bash
# 方式 A：Git 集成（推荐，也是本项目的用法）
#   代码放在 GitHub → Cloudflare 后台 Pages → Connect to Git → 以后每次 push 自动部署

# 方式 B：命令行直接上传（不走 GitHub）
npx wrangler pages deploy .
```

> 代码放在 GitHub、部署在 Cloudflare，这个组合是完全正确的：
> GitHub 只负责「存代码 + 版本记录」，真正对外提供服务、跑后端接口的是 Cloudflare。

### 7. 部署后自检清单

- `GET /api/songs/list` → `{"ok":true,"data":[...]}`
- `GET /api/thanks` → 顶层是**数组**（`[{"category":...,"people":[...]}]`）
- 后台入口：在主页**连点标题 3 次** → 输入管理员密码 → 进入 `admin.html`
- 登录成功后浏览器里应有一个 `zm_auth=<过期时间>.<签名>` 的 Cookie（HttpOnly / Secure / SameSite=Strict，有效期 7 天）

---

## 四、GitHub 和 Cloudflare 分别负责什么？

很多新手会把这两个搞混，这里说清楚：

| | GitHub | Cloudflare Pages |
| --- | --- | --- |
| 干什么 | 存代码、记录每次改动、方便回滚 | 真正把网站跑起来，给访客访问 |
| 能不能跑后端 | **不能** | **能**（`functions/` 就是给它的） |
| 能不能连数据库 | 不能 | 能（D1） |

所以本项目的正确用法是：**代码推到 GitHub，Cloudflare 从 GitHub 拉取并部署**。
改完代码 push 上去，Cloudflare 会自动重新部署，不需要手动上传。

### 改坏了怎么退回去？

两条路，建议都记住：一条救急，一条治本。

**① 救急（最快，几秒钟）：Cloudflare 面板一键回滚**

Cloudflare 会保存**每一次**部署，所以线上出问题时：

> Cloudflare 面板 → **Workers & Pages** → 选中本项目 → **Deployments** →
> 在 **All deployments** 列表里找到上一个正常的版本 → 点它右侧的三个点 →
> **Rollback to this deployment** → 确认。

线上立刻就切回那个版本，不用等重新构建，也不用碰代码。
（注意：只有**生产部署**能作为回滚目标，预览部署不行。）

**② 治本（让仓库里的代码也退回去）：在仓库根目录用 Git 命令**

面板回滚只是把线上切回旧版，仓库里的代码还是坏的 —— 下次一 push，
坏版本又会被部署上去。所以要彻底修复，得让仓库也退回去。
（原来的 `tools/rollback.bat` 菜单工具已经不在了，直接敲下面这几条命令。）

| 想做的事 | 命令 |
| --- | --- |
| 看最近改了什么 | `git log --oneline -10` |
| **撤销最近一次提交（最常见）** | `git revert --no-edit HEAD` |
| 撤销指定的某一次提交 | 先 `git log` 找到哈希，再 `git revert --no-edit <哈希>` |
| 打一个安全点 | `git tag safe-YYYYMMDD && git push --tags` |
| 整体回到某个安全点 | `git revert --no-edit <安全点>..HEAD`（把区间内的提交一次撤销） |
| 提交并推送本地改动 | `git add -A && git commit -m "说明" && git push` |
| 从 GitHub 拉取最新 | `git pull` |

`git revert` 会**生成一个「反向提交」，把那次改动原样撤销掉**，
然后推送到 GitHub，Cloudflare 自动重新部署回正常版本。
它**不会改写历史**，所以永远安全、不会丢东西 —— 这也是它比 `git reset --hard`
更适合新手的原因（`reset --hard` 会丢本地改动，别用）。

> 第一次推送时可能会弹出 GitHub 登录窗口，登录一次之后就不用再登了。
> 想更省事的话，也可以装 **GitHub Desktop**，用图形界面做同样的事。

> ⚠️ 这台电脑上 git 走的是 SteamTools / Watt Toolkit 的加速通道，
> 它的根证书已经合并进 `%LOCALAPPDATA%\git-ca-bundle.crt`，
> 并写在**本仓库**的 `http.sslCAInfo` 里（没有动全局配置）。
> 如果哪天 git 报证书错误（例如换了加速器、重装了 Git），把这个文件重新生成一遍即可：
> 把 Git 自带的 `mingw64\etc\ssl\certs\ca-bundle.crt` 和当前加速器的根证书
> （Windows 证书库里搜 `SteamTools`）拼在一起，写成无 BOM 的 UTF-8 就行。

### 如果哪天顺手开了 GitHub Pages 会怎样？

GitHub Pages 只能托管静态文件（HTML / CSS / JS / JSON / 图片），它**不认识 `functions/`**，所以：

- `/api/...` 全部返回 404；
- 站点会自动降级成**「只读本地数据」模式**：直接读内置的 `data/roblox_music.json`，
  搜索、分类筛选、复制 ID、随机挑一首、收藏、深色模式都还能用；
- 用不了的只有：无效上报、热门榜、来源统计、鸣谢动态加载、后台全部管理功能。

想让它在那儿也正常显示，只要在仓库根目录放一个**空文件**叫 `.nojekyll` 就行
（GitHub Pages 默认会用一个叫 Jekyll 的工具处理文件，空文件就是告诉它「别管」）。
本项目没有放这个文件，因为我们不走 GitHub Pages；真要用的时候再加也不迟。

---

## 五、安全说明

- **管理员密码**：浏览器只发送明文密码一次（HTTPS 保护），后端立刻做 SHA-512 并做定长比较，
  数据库和仓库里只存在 `AUTH_HASH`（哈希），不存明文。请用足够长的密码。
- **会话**：登录成功后签发 `zm_auth=<exp>.<HMAC-SHA256(exp, AUTH_TOKEN)>`，
  服务端校验「签名正确 + 未过期」；Cookie 为 `HttpOnly`（JS 读不到，防 XSS 窃取）、
  `Secure`（只在 HTTPS 传输）、`SameSite=Strict`（防跨站携带）、`Path=/`，有效期 7 天。
  退出登录会下发同属性的过期 Cookie。
- **限速**：登录、登录态检查、**无效上报 / 撤销**、热门上报、访问渠道上报都按
  `CF-Connecting-IP`（无效上报按「浏览器身份」优先）做了内存限速（登录 10 分钟 5 次；
  无效上报 10 分钟 60 条；渠道上报 10 分钟 20 次；热门上报 10 分钟 60 次）。
  另有 `functions/api/_middleware.js` 的**全 API 突发限速**（单 IP 10 分钟 600 次）
  与 256 KB 请求体上限。这些都是「单实例内存限速」，只用于挡住脚本暴力尝试，不是分布式全局限流。
- **同源校验（CSRF）**：所有写接口（POST）都会校验 `Origin`：缺失或与请求主机一致才放行，
  跨站表单 / 跨站 fetch 会被 403 拒绝。
  **2026-10-10 例外（只针对一个接口）**：热门上报 `functions/api/hot/report.js` 改成**必须带 Origin**
  （`requireOriginStrict`，缺 Origin 直接 403）。原因：共享的 `requireSameOrigin()` 在"没带 Origin"
  时是放行的（`_utils.js:167`），脚本用 curl 不带 Origin 就能刷热度榜。**只收紧这一个接口**，
  登录 / 无效上报 / 渠道上报 / 投稿继续用原口径 —— 那些接口宁可漏挡也不能漏记（个别扩展会剥掉 Origin）。
  单测：`.verify/test-origin-strict.js`（从源码里抠出函数原文跑 5 个用例）。
- **响应头**：`functions/` 返回的 JSON 统一带 `Cache-Control: no-store` 与
  `X-Content-Type-Options: nosniff`；静态文件的响应头由根目录 `_headers` 配置
  （全站 `nosniff` + `Referrer-Policy: strict-origin-when-cross-origin`，
  `/admin.html` 额外加 `X-Frame-Options: DENY` 与 `frame-ancestors 'none'`，防止后台被 iframe 嵌套点击劫持）。
- **错误信息**：接口出错时只返回通用文案（如 `server error`），详细错误通过
  `console.error` 打到 Cloudflare 函数日志，避免把数据库结构、SQL 等信息泄露给访客。
- **密钥管理**：`AUTH_HASH` / `AUTH_TOKEN` 一律用 Cloudflare 的加密变量（Secret）配置；
  本地放 `.dev.vars`（已在 `.gitignore` 中忽略）；**永远不要**提交到 Git、
  也不要贴到前端代码里。本项目没有 `wrangler.toml`，所以也不存在「写进配置文件」这条路。
- **数据边界**：`data/roblox_music.json` 是公开静态文件，任何人都能看到里面的 ID；
  后台「🚫 无效音乐ID管理」里的**下架**只影响本站展示与合并结果，不等于从游戏里删除任何东西。
- **D1 数据**：没有导出/备份接口给访客；建议定期在 Cloudflare 控制台用 D1 的
  Export 功能备份数据库，或执行 `npx wrangler d1 export zhimist-db --remote --output backup.sql`。
  （2026-09-29 起这四个工具已经不在网站上了，改为桌面本地版：见附一第 11 节 ⑤。）

### 免费防护（2026-10-05 新增）

> 起因：站主问「怎么给网站开防护」。先讲清一个前提 —— Cloudflare 面板上那套
> **WAF 防火墙规则 / Bot Fight Mode / 限流规则 / 安全级别 / 我受到攻击模式**，
> 全都挂在**自己名下的域名（zone）**上；本站跑在 `zhiwumansui.pages.dev`，
> 那是 Cloudflare 自己的域名，站主账号里没有它，所以这些开关**现在开不了**
> （不是没找到地方）。不买域名能做的，是下面这些「代码层」加固：
> 全部零成本，且**默认不影响任何访客**。

**这次加了什么**

| 加了什么 | 文件 | 作用 |
| --- | --- | --- |
| 全 API 突发限速 + 请求体上限 + 安全响应头 | `functions/api/_middleware.js`（新） | 单 IP 10 分钟 600 次；body ≤ 256 KB；统一补 nosniff / X-Frame-Options |
| Turnstile 人机验证（三档模式） | `functions/api/_utils.js` + 登录 / 无效上报 / 撤销 / 渠道上报 | 脚本连通行证都拿不到，就刷不动这几个接口 |
| 前端一次性通行证 | `js/turnstile.js`（新） | 没填 Site Key 时完全静默：不插脚本、请求里也不带任何新字段 |
| HSTS / 防点击劫持 / 权限收紧 | `_headers` | 强制 HTTPS、禁止被任何网站 iframe 嵌套、关掉摄像头/麦克风/定位/支付 |
| 挡 AI 训练爬虫 | `robots.txt`（新） | GPTBot / CCBot / ClaudeBot / Bytespider 等一律 Disallow（君子协定） |

**没加**：热门上报 `/api/hot/report` 是「复制 / 试听」时自动发的，塞不进人机验证，
所以它只有原来的内存限速；要拦它得靠域名之后的 WAF / 限流规则。

**怎么启用 Turnstile（三步，缺任何一步都等于「不启用」）**

1. Cloudflare 面板 → **Turnstile** → Add widget：Hostnames 填 `zhiwumansui.pages.dev`
   （本地调试再加 `localhost`），Widget Mode 选 **Non-interactive** 或 **Invisible**，
   拿到 Site Key（公开）和 Secret Key（保密）。
2. 把 **Site Key** 填进 `js/turnstile.js` 顶部的 `SITE_KEY`（公开值，可以进仓库）。
3. Pages 项目 → **Settings → Variables and Secrets** 加两个变量：
   `TURNSTILE_SECRET` = Secret Key（选加密，**绝不进仓库**）、`TURNSTILE_MODE = soft`。
   观察几天（函数日志里搜 `[turnstile]`）确认没有正常访客被误伤，再改成 `strict`。

**怎么回退**：把 `TURNSTILE_MODE` 删掉或改回 `soft`（或删掉 `TURNSTILE_SECRET`），
下一次请求立刻恢复原样，**不用重新部署代码**；`js/turnstile.js` 的 `SITE_KEY` 留空则前端也完全静默。

**大陆网络注意**：Turnstile 脚本来自 `challenges.cloudflare.com`，部分地区加载慢或失败
（Cloudflare 状态页出现过「China visitors cannot complete Cloudflare challenges」）。
加载失败时前端会静默降级：`soft` 模式一切照常，`strict` 模式会被服务端拒绝 ——
所以务必**先 soft 观察**再切 strict。

**应急：站点被打时唯一能立刻用的开关**（不需要域名）
Cloudflare 面板 → Workers & Pages → 本项目 → **Settings → Enable access policy**，
然后到 Zero Trust → Access → Applications，把那条策略的**通配符 `*` 删掉** →
全站变成必须邮箱验证码登录。副作用是所有访客都被挡在门外，只适合应急；
恢复时把那个 Access 应用删掉即可。

**还差一步（要花钱）**：自有域名接入 Cloudflare 后，免费版还能开
安全级别 / Bot Fight Mode / Free Managed Ruleset（免费托管规则集）/ 5 条自定义 WAF 规则 /
1 条限流规则（10 秒窗口、按 IP）/ Under Attack 模式 / AI 抓取策略 / Access 路径级保护。

---

## 六、想改点什么？先看这张表

不用懂代码也能大致找到地方，改完推到 GitHub，Cloudflare 会自动重新部署。

| 想改的东西 | 去哪儿改 | 怎么改 |
| --- | --- | --- |
| **预览版弹窗的文案** | `js/common.js` | 搜 `PREVIEW_NOTICE_VERSION` 上面那段 `modal.innerHTML` |
| **让预览版弹窗重新弹一次**（比如改了文案想让大家再看一遍） | `js/common.js` | 把 `PREVIEW_NOTICE_VERSION = '1'` 改成 `'2'`。数字一变，所有访客下次打开都会再看到一次 |
| **不想让某个页面弹预览版弹窗** | 对应页面的第一行 | 在 `<html>` 标签里加 `data-notice="off"`（后台页已经这么设了） |
| **首页的卡片** | `index.html` | 搜 `<div class="content-grid"`，卡片就写在里面，复制一整段 `<a class="card">…</a>` 就是新增一张 |
| **导航栏的链接** | 每个页面里的 `<nav class="navbar">` | 首页 / 鸣谢 两个入口都在里面，加一个 `<li><a href="...">…</a></li>` 就是加一个入口（**反馈页 2026-10-05 删过一版；2026-11-07 起「建议 / 反馈」两页连同 D1 表、后台面板整块删除，导航里不要再加**）。**⚠️ 2026-10-04 起页脚里不再有任何导航链接**（首页 / 意见反馈 / ID 宝库 / ❤️ 鸣谢 全删了，站主要求「所有页脚下面的如首页等内容都删掉」）—— 页脚只剩版权行（2026-10-04 晚起连分享入口也下线了），要跳页面只能走顶部导航栏。**例外：`roblox_music.html`（宝库页）整个导航栏也删掉了**，那一页只有左下角常驻的「🏠 返回首页」（`.back-home-fab`）；它的深色模式开关改挂在页头的 `[data-theme-slot]` 上 |
| **主色 / 配色** | `css/style.css` 最上面的 `:root` | `--primary` 是主色，`--gold` 是金色点缀；深色模式在同文件的 `[data-theme="dark"]` |
| **手机上关掉的特效** | `css/style.css` | 搜 `html.lite`；`js/common.js` 里的 `isLiteMode()` 决定什么时候进入精简模式 |
| **宝库里的歌** | 后台「卡片管理」 | 增删都会写进 D1；也可以直接改 `data/roblox_music.json`（改完要重新部署） |
| **每页显示多少组** | `roblox_music.html` | 搜 `const PAGE_SIZE`，默认 100 组一页；改完分页器会自己重算页数 |
| **举报几条自动隐藏** | ~~已取消~~ | 举报不再自动隐藏内容，改由站长人工判断；后台按举报数排序便于排查 |
| **宝库页那条 ID 上的「🚫 无效处理」** | `roblox_music.html` | 每条 ID 的按钮顺序是 `☆ 收藏（在 ID 前面） / 📋 复制 / 🔗 试听 / ✏️ 信息（只改这一条） / 🚫 无效处理`（最后一颗刻意小一号，样式在页面 `<style>` 的 `.id-actions .btn-invalid`）。点一下 → `POST /api/invalid/report`（带上 `getClientId()` 的匿名身份）→ 那一行变灰、按钮变「↩️ 撤销」，本地记在 `localStorage.roblox_invalid_reported`。**上报不会隐藏条目**（站主定的：就地标记、可撤销）；点「↩️ 撤销」→ `POST /api/invalid/withdraw`。**2026-10-05 站主又要求「无效批量处理」整个删掉**：工具栏那颗按钮、批量条、行里的勾选框、批量模式与相关 JS/CSS 全部删除 —— 现在上报只有这一种方式。（接口本身仍然支持一次 ≤200 条，前端保留分批逻辑，以后要恢复批量入口不用改后端。）<br>**2026-11-29 站主要求**：点「🚫 无效处理」后先弹一个「正在检查ID是否无效中...」的巡检弹窗（像素矿车、进度、逐条检测日志；不再显示「01 锁定 / 02 探测 / 03 判定 / 04 上报」那排步骤条），同时在流程结束前锁住所有 `.btn-invalid`，防止连点；检测到 ID **仍能正常播放**时先不显示结果，只问访客「确定放不出声吗」—— 无论选「先不报了」还是「我确定」，都**不会上报**，选完才把检测结果摊开并说明可能误判；**查不出**时先提示「暂时无法确定该 ID 是否无效，等待第 2 次检查」，2 秒后自动复查一次，两次都没结论才按原样上报。实现见 `roblox_music.html` 的 `#invalidCheckModal` 与 `runInvalidCheck()`。 |
| **「📋 我上报的」上报表（访客自己的隔离区）** | `roblox_music.html` 工具栏「管理」组那颗按钮 + `functions/api/invalid/mine.js` | 站主 2026-10-05：「增加一个上报表（游客），点击无效按钮之后上报的歌曲，在这里面可以看到所有他上报的歌曲，然后可以选择恢复，再加个全部恢复按钮（其实本质上还是游客隔离区）」。点开是一个表格：**歌名 / ID / 上报时间 / 状态 / 操作**，底部「↩️ 全部恢复」。数据来自 **`GET /api/invalid/mine?reporter=xxx`**（只读）：按 `getClientId()` 的匿名身份过滤，返回自己那几条与状态（`pending` 后台待处理 / `ignored` 已忽略 / `removed` 已下架）。**恢复**就调已有的 `POST /api/invalid/withdraw`（单条 / 批量都走它），成功后会同时擦掉本地标记并让宝库页那一行变回「🚫 无效处理」。**2026-11-29 站主要求：不再有「这台浏览器上报过 N 条」这种缓存摘要，也不再合并 `localStorage` 的残留记录**（表格只显示服务端真实记录；本机标记只负责按钮画成「已上报 / 撤销」）。点「🗑️ 删除记录」现在会调 `POST /api/invalid/forget` 把这条从 D1 真正删掉（不再只写本机），标签上的条数也按删除后的算。**⚠️ 安全口径**：没有合法 `reporter` 一律 400 —— 绝不允许「不传身份就返回全部」，否则会把别人（尤其 `reporter=''` 那批）的上报列出来。 |
| **点 ID 打开 Roblox 官方页面时的那句提示** | `roblox_music.html` 的 `openRobloxAsset()` | 站主 2026-10-05：「把『🚀 已在新标签页打开 Roblox 官方页面（访问可能需要加速器）』删除了」→ 那句 `showNotice(...)` 已删（新标签页本来就开了，不用再弹一句）。**被浏览器拦截时的兜底提示（「⚠️ 新标签页被浏览器拦截，正在当前页打开…」+ 800ms 后当前页跳转）照旧保留**，别一起删掉。 |
| **全站必读公告：不再自动弹，但公告保留** | `js/common.js` 5.5 节的 `showSiteNotice()` / `openSiteNotice()` + `index.html` 的 `.site-announce` 公告条 | 站主 2026-10-05：「把公告弹窗删除了，但是公告保留」→ `initUI` 里那句自动弹的延后调用**已删**；公告本体一个字没少，改成**点首页那条 📢 公告才打开**（`window.openSiteNotice()` → `showSiteNotice(true)`）。⚠️ 两处配套改动别漏：① 不再自动弹之后，那个「避免两个弹窗撞车」的 `noticeGate` 必须在 `initUI` 里**当场放行**，否则「版本更新公告」要白等 20 秒兜底超时；② 想恢复自动弹，就把那句延后调用加回去（`showSiteNotice` 本身原样保留，带 `force` 参数）。`SITE_NOTICE_VERSION` 现在是 `'7'`，只在恢复自动弹时才有意义，留着记录内容变更史。 |
| **宝库页的搜索框 / 分类以前会吸顶跟着滚** | `roblox_music.html` 的 `.search-row` 样式 | 站主 2026-10-05：「我在 Roblox ID 宝库中，往下划的时候，搜索框和下面的分类也跟着下来了 修复」。原因：桌面端（`@media (min-width: 769px)`）那条规则写的是 `position: sticky; top: 64px; z-index: 60`，搜索框 + 分类栏（`.filter-tabs`）一起贴在页头下面跟着滚。**改法**：去掉 `position/top/z-index` 三个吸顶属性，**保留**那张卡片的观感（不透明底 + 圆角 + 细边框 + 内边距）；顺带删掉已经没人引用的 `.search-row.stuck`（吸顶时的投影，全仓搜 `stuck` 只有它一处）。手机端本来就不吸顶，未受影响。⚠️ 副作用（站主知情）：搜索框现在只在页面顶部能摸到，滚到下面想换关键词得先滚回去 —— 要的话可以再加一颗「⬆ 回到顶部」的小按钮（现在左下角只有「🏠 返回首页」那颗 fab）。 |
| **📺 求关注（哔哩哔哩主页）** | `index.html` 的 `.bili-follow` 一条细横幅 | 站主 2026-10-05：「我哔哩哔哩的个人主页：https://space.bilibili.com/1270782400，我希望大家能给我点关注，因为关注到 Lv2 的时候可以解锁『合集』功能」。第一版做成了 800px 宽、两行说明的卡片，站主随后要求「**求关注的那一块弄小一点，还有公告里面不要有跟关注有关的**」→ 现在是 **hero 正下方一条细横幅**（约 53px 高：📺 + 标题 + 一句说明 + B 站粉小按钮），窄屏换更短的一句（`.bili-follow-short`，600px 以下切换）控制在 73px；主页地址不再明文铺开，改挂 `title` 与按钮的 `aria-label`（悬停可见、读屏可读）。**公告里那段求关注已整段删除**（`js/common.js` 与 `css/style.css` 的 `.site-notice-bili` 一起清掉，只在注释里留档，别再往公告里加）。**站主硬约束：「所有页脚下面都没有任何东西，保持现状」** —— 入口只在 `<main>` 里，四个页面的页脚一个字都没动（`lead-bili-check.mjs` 会逐页断言「页脚下面没有任何可见内容」）。（**2026-10-09 例外**：站主要求在页脚**内部**加「法律定位 / 隐私说明 / 联系站长」三行，见下面『联系站长 / 法律声明 / 隐私说明』那一行；页脚**下面**依然什么都没有，断言不破。）改链接只需改 `index.html` 里那两处 `space.bilibili.com/1270782400`。 |
| **联系站长 / 法律声明 / 隐私说明（页脚那三行）** | 四个页面 `<footer class="footer">` 里的 `.footer-legal`（样式在 `css/style.css` 的「10. 页脚」一节） | 站主 2026-10-09：「**你看情况帮我改，能改的都改了，以安全为主**」，并给出 QQ `2560803486` / 邮箱 `2560803486@qq.com`。加这三行不是为了好看，是补两个**法律漏洞**：① **收通知的入口** —— 《信息网络传播权保护条例》第 23 条给「提供搜索/链接服务」的免责前提是「接到权利人通知后断开链接」，**没有联系方式＝收不到通知＝免责前提直接落空**（《民法典》第 1195 条「及时采取必要措施」同理）；② **把法律定位写在明面上** —— 「本站仅提供跳转 Roblox 官方页面的链接，**不存储、不传播任何音频文件**」，这句必须与 `roblox_music.html` 风险弹窗最后那句**口径一致**（两处打架比不说更糟）。第三行是隐私说明：只在浏览器本地存随机 ID、不收集姓名手机号、服务端不保存 IP（对应《个人信息保护法》第 17 条的告知义务，数据口径见 `js/common.js` 的 `getClientId()` 与 `functions/api/_utils.js` 的 `clientIp()`）。**⚠️ 三条硬约束**：只加在 `<footer>` **内部**，页脚**下面**依然什么都没有（`lead-bili-check.mjs` 的断言不破）；**纯静态、不加 JS**（接口挂了这三行也照常显示）；`QQ：2560803486` 是**纯文本不是链接**（不引第三方跳转）。<br>**同一轮还把「风险弹窗」整个重写了**（`roblox_music.html` 的 `#riskModal` 与 `#riskConfirmModal`，站主 2026-10-09：「风险弹窗的整个弹窗你也可以选择重做……只为了我们更加安全」）。三条原则：① **删掉一切自我指控** —— 原「网易云/QQ音乐」那段的「未经许可将……嵌入第三方工具（**如本工具**），构成对著作权人信息网络传播权的侵犯」等于自认；「Roblox 曾因未经授权使用音乐被 **NMPA** 起诉」那段等于把「本站很清楚这些音频可能没授权」写在明面上，替对方准备「明知/应知」的证据 —— 两段连同著作权法罚则摘录、司法案例一起删除。② **把合规义务写明是用户的**（用他人音乐要自己取得许可、自己守 Roblox 规则、本站不保证第三方内容合法）。③ **补上避风港承诺与投诉入口** —— 「收到通知后会立即断开相关链接」+ 邮箱，这句才是弹窗现在最值钱的一句话（《条例》第 23 条）。同时把原「访问 Roblox 官方页面**可能需要网络加速器**」改成中性说法（理由：《计算机信息网络国际联网管理暂行规定》第 6 条禁止使用非法定信道 + 第 14 条罚则）。**⚠️ 结构没动**：`id="riskBody"`、`riskCancelBtn / riskConfirmBtn / riskConfirmCancel / riskConfirmOk`、`.risk-body / .section-title` 全部保留（`previewId()` 的倒计时与 `dom.riskBody.scrollTop = 0` 照常工作），`openRobloxAsset()` 的兜底跳转一个字没改。**只改文案，行为一个字没变**（试听仍然跳 Roblox 官网）。**2026-10-09 稍后站主要求「风险弹窗的倒计时改成 5 秒」**：现在秒数是一个常量 `const RISK_COUNTDOWN_SECONDS = 5;`，外加 HTML 里那颗按钮的初始文案 `确认跳转 (5s)` —— **就这两处，改时一起改**（`.verify/footer-legal-check.mjs` 会断言两处一致、且不再出现 `(10s)`）。<br>**⚠️ 配套的版本号机制（2026-10-09 同日加）**：`roblox_music.html` 新增 `RISK_CONTENT_VERSION`（当前 `'v2'`），`riskVersion()` 改成返回「服务端版本 + `\|` + 内容版本」—— 老用户点过「不再提示」后，localStorage 存的是旧值（`v1.0.0` / `local-1`），跟新值 `v1.0.0\|v2` 对不上，所以**这次改版所有人都会重新看一次新弹窗**。**以后只要改了弹窗里的法律文案，就把 `RISK_CONTENT_VERSION` +1（v3、v4…）**；服务端那条线（后台 `POST /api/risk` 重置，读 D1 的 `page_updates`）行为不变，两条线任意一条变了都会让「不再提示」失效。 |
| **⚖️ 法律与风险提示整页（`law.html`）** | 新文件 `law.html`（2026-10-09 新建；样式写在该页 `<style>` 里，只用 `css/style.css` 的变量，明暗主题自动跟随） | 站主 2026-10-09：「**法律条文也要写上去，尽可能详细，或者你可以找一个地方放这个法律条文（全部相关的详细的法律条文，目的是提醒用户）**」→ **单开一页**承载全部条文原文，弹窗只留摘要 + 一个入口（弹窗是「跳转前的一次性确认」，塞几千字没人看、手机一屏也放不下）。页面七节：① 本站定位（只索引/只跳转/不存不传/收到通知立即断链）；② 《著作权法》第 2、10(12)、24、44、49、52、53、54 条；③ 《信息网络传播权保护条例》第 2、4、18、19、20、21、22、23、26 条；④ 《民法典》第 1194～1197 条；⑤ 《刑法》第 217 条 + 法释〔2025〕5号第 12、13、28 条；⑥ 网安法 47 / 互联网信息服务管理办法 4、15、16、19 / 国际联网规定 6、14 / 个保法 4、13、17（节选）；⑦ 权利人下架通道（邮箱 + 通知书三要素 + 断链承诺）。**⚠️ 2026-10-09 站主又点名删了两块**：原第 7 节「给使用者的建议（怎么用才安全）」整节删除（站主原话「法律里面的内容是给用户或者权利人看的，不是给我的」「像『7 · 给使用者的建议（怎么用才安全）』这种的」），原第 8 节顺位改成第 7 节、锚点 id 由 `s8` 改成 `s7`；此前还删了顶部那块「30 秒速览」。**别再往这一页加「建议 / 速览 / 摘要」这类指导性内容——本页只放条文原文 + 权利人通道。** **页内引用统一用「目录 0X」**（站主 2026-10-09 原话：「将所有的第几节改成目录几」）：三张入口卡与第 1 节那句「对权利人的一句话」里原来写的是「第 2 节 / 第 7 节 / 第 2～6 节」，现在一律改成「目录 02 / 目录 07 / 目录 02～06」，和左侧目录的编号（01～07）对齐；同时修掉两个错：① 第 1 节那句原来写「详见第 8 节」（第 8 节早就顺位成第 7 节了，是漏改）；② 「📚 我要看全部条文」那张卡原来 href 指到 `#s3`（点下去落在第 3 节），站主指出后改成 `#s2` —— 从条文的第一节开始。**⚠️ 写作底线（改内容时必须守住）**：这一页只写「提醒使用者」+「本站自己的公开承诺」，**不许出现自我指控**（例如「把音乐嵌入第三方工具（如本工具）构成侵权」这类句子永远不要再写）；条文**照抄官方文本**、加粗只标重点，摘录处标明「节选」，页尾写明「不构成法律意见、以官方文本为准」。**2026-10-09 二次改版（更方便 + 更高级）**：站主随后要求「法律那个页面的定位等内容可以改一改，更加方便和高级」→ 顶部改成 hero（渐变底 + 更新日期 / 条文数 / 不存音频 徽章）+「30 秒速览」三行结论 + 三张身份入口卡（🙋 使用者 / 📮 权利人 / 📚 看法条）；桌面端改成左右分栏、左侧**粘性目录**（滚动一直跟着），窄屏自动收成两列再变一列；法条原文块加**条号胶囊**、每节标题加渐变竖条；结尾加「↑ 回到顶部」。**只动样式与版面，条文逐字未改** —— `.verify/law-diff-check.py` 会比对旧版：27 个法条块逐字一致、s2～s7 整节逐字一致，只有 s1（定位）按站主要求重写（口径不变：只索引/只跳转/不存不传/收到通知立即断链）。<br>**入口有三处（2026-10-09 站主当天两轮调整后的最终形态）**：① **导航栏** —— 首页 / 鸣谢 / 法律 三个带导航栏的页面都挂「⚖️ 法律」；② **风险弹窗顶部**的金色横幅 `.risk-law-link`（在 `.risk-body` 外面，长文滚动时一直可见）；③ 四个页面页脚 `.footer-legal` 里的文字链接。**⚠️ 两条当天被站主否掉的写法，别再犯**：(a) 宝库页工具栏那颗金色 `a.btn.btn-law`（站主原话「把 Roblox ID 宝库里面的『法律』按钮删除了」，`.btn-law` 样式一并删除）；(b) **所有法律入口都不许新开标签**（站主原话「我要点击跳转是在页面里面跳转，而不是换了一个新标签」）—— 弹窗横幅已去掉 `target="_blank" rel`，改回普通站内链接。同一天站主还删掉了页面上那块「30 秒速览」（三行 🧭/⚠️/📮 结论），`.law-quick*` 样式一并清掉。**同时把 `RISK_CONTENT_VERSION` 从 v1 提到 v4**（规则见上一行：改了弹窗文案就要 +1；v2 = 弹窗挂上法条页入口，v3 = 二次确认弹窗也按同一套元素重做，v4 = 两个弹窗顶部加金色法条横幅 `.risk-law-link`）。<br>**2026-10-09 稍后补：法条入口提到弹窗最上面**（站主原话：「法律那个页面的跳转，在相关弹窗请放在最上面突出」）—— 两个弹窗在 `h2 → .sub-warning → .redirect-notice` 之后、**`.risk-body` 外面**插了一条金色横幅（`<a class="risk-law-link" href="law.html" target="_blank" rel="noopener">`，含标题 + 一行小字说明 + 箭头）。放在滚动区**外面**是刻意的：`#riskModal .risk-body` 有 `max-height:48vh; overflow-y:auto`，长文往上翻时横幅会一直停在顶部；`target="_blank"` 保证点开法条页时弹窗与 10 秒倒计时都不被打断。正文里原来那句「完整法律条文……见 ⚖️ 法律与风险提示」已删（避免同一件事说两遍）。导航里这一页的标签是「⚖️ 法律」（站主 2026-10-09 原话：「『法律提示』文字改成『法律』」；页面自身的标题仍是「⚖️ 法律与风险提示」，两者刻意不同：导航要短、页面要说明白）。验收脚本：`.verify/footer-legal-check.mjs` —— 会断言 51 项，含「目录 8 个锚点都能跳到位」「23 个核心条号齐全」「法条原文块 ≥ 20」「无自我指控措辞」「两个弹窗元素一致（.sub-warning / .redirect-notice / 四个小节 / 法条页入口）」。 |
| **推送通道（git push 走哪条路）** | 仓库的 git 远端配置（不在文件里） | 2026-10-05：本机到 `github.com:443` 的 HTTPS 经常被墙（表现为 `Failed to connect to github.com:443`），而 `ssh.github.com:443` 一直通 —— 于是按站主「方案 B」把推送通道换成 **SSH over 443**：<br>`origin = ssh://git@ssh.github.com:443/HuTinJian/zhiwumansui.git`（现在用它推，**不需要加速器**）<br>`https = https://github.com/HuTinJian/zhiwumansui.git`（留作备用）<br>**为什么是 443 而不是 22**：本机 `github.com:22` 实测被拒（`ECONNREFUSED`），GitHub 官方给的就是 443 这条 SSH 通道。<br>**要切回 HTTPS**（例如换了台电脑、公钥没带过去）：`git remote set-url origin https://github.com/HuTinJian/zhiwumansui.git`；再切回来：`git remote set-url origin ssh://git@ssh.github.com:443/HuTinJian/zhiwumansui.git`。<br>前提：本机 `~/.ssh/id_ed25519.pub`（指纹 `SHA256:a2F2cdX0bzVYdWOj/DkeigO5UeQQ0C/fvjcG63QOeSU`）已加到 GitHub 账号 → Settings → SSH and GPG keys。2026-10-05 已实测：推一个临时分支再删掉，读写都通。 |
| **后台每个 ID 旁边都有「📋 复制 / 🔗 试听」** | `js/admin.js` 的 `adminIdActions()` / `adminCopyId()` / `adminListenId()` + `admin.html` 的 `.id-acts` / `.id-act` 样式 | 站主 2026-10-05：「后台所有跟 ID 有关的，都要有复制和试听功能，这样更快的审核和判断」，并连补两句「也包括 D1」「包括 D1 的歌曲管理」。覆盖面：**🚫 无效音乐ID管理 三段（待处理 / 已忽略 / 已下架）+ 🎶 D1 歌曲管理每一行**。复制走 `common.js` 的 `copyText()`（自带非安全上下文降级）；试听 = 新标签打开 Roblox 官方资产页 `create.roblox.com/store/asset/<id>`（跟前台那颗「🔗 试听」同一个去处），被拦截时兜底在当前页打开。绑定方式是**事件委托挂在 document 上**（这些列表翻页会整块重绘，绑在按钮上会重复绑定/失效）。以后后台再有新列表显示 ID，只要在渲染处插一个 `${adminIdActions(id)}` 就自动带上这对按钮。 |
| **后台面板的说明文字要短** | `admin.html` 的 `.panel-desc` | 站主 2026-10-05：「描述太多了，弄成超级简洁的版本」（点名了「🚫 无效音乐ID管理」与「🙏 玩家感谢」两段）。现在每个面板的说明都是**一到两句、25~58 字**：歌曲管理「加到这里就存进 D1，宝库页自动加载；攒多了用合并工具并进主数据。」／无效ID「访客上报进『待处理』：确认无效就下架，不算就忽略。『📤 导出』= 已下架名单；没人报的用『➕ 手动下架 ID』。」／赞助者「在这里加 / 改 / 删，直接生效；删除就是真删。」／鸣谢两栏各一句。细节（字段格式、为什么这么设计）挪进代码注释与本 README，界面上不再铺开。⚠️ 唯一保留长文的是「➕ 添加歌曲」弹窗里那个**默认折叠**的「📖 支持哪些写法」（514 字，是给站主查的参考，不占版面）。 |
| **时间口径：全部按北京时间显示（别再直接显示库里那串）** | `functions/api/_time.js` + `js/common.js` 的 `formatBeijingTime()` | 站主 2026-10-05：「时间都要准确，在 ID 上报那一块，上报时间完全不准确」。**根因（线上实测过）**：D1 里的 `created_at` 是用 `datetime('now','localtime')` 写的，但 Cloudflare 的 SQLite 跑在 **UTC** 上 —— 实测北京时间 10:50 上报一条，库里写的是 `02:50`，慢整整 8 小时；前台以前直接把它当北京时间显示，所以看着全错（凌晨 0-8 点报的连日期都差一天）。**修法两层，缺一不可**：① 接口层用 `toUtcIso()` 把库里那串转成**带时区**的 ISO（`…Z`）—— 已用在 `invalid/mine.js`、`invalid/list.js`、`quarantine/list.js`；② 展示层用 `formatBeijingTime()` **固定按 UTC+8** 显示（中国没有夏令时，固定 +8 就是准的，也不依赖访客所在时区），前台「📋 我上报的」与后台「无效音乐ID管理」共用这一个函数。⚠️ **不要去改库里的写法**（比如改成写 +8 小时）—— 那会让新旧数据两种口径混在一起，更难修。 |
| **滚动公告上的日期 / 公告弹窗顶部那枚日期** | `js/common.js` 的 `SITE_NOTICE_DATE` + `fillSiteNoticeDate()`；`index.html` 的 `.site-announce-date` | 站主 2026-10-05：「滚动公告加个时间，但是最终的效果你定」。落地方案：在「📢 公告」章后面钉一枚**固定不滚**的日期小章（走马灯外面，一直看得见；1366px 与 375px 都实测完整可见；手机上只缩小不隐藏），鼠标悬停显示「这条公告最后更新于 xxxx-xx-xx」。**日期只有一个来源**：`SITE_NOTICE_DATE` —— `fillSiteNoticeDate()` 会把它回填到所有 `[data-announce-date]` 占位处，公告弹窗顶部那枚 `.preview-notice-ver` 用的也是它，所以两边永远不会打架；改公告内容时改这一行 + `SITE_NOTICE_VERSION`。 |
| **所有无效 ID 的列表都按时间排序（最近 → 最早）** | `functions/api/invalid/mine.js`、`functions/api/invalid/list.js`、`functions/api/quarantine/list.js` + 前台表格 | 站主 2026-10-05：「所有无效 ID 的排序是按照时间排序，不论是后台的还是 Roblox ID 宝库里的」。改动：<br>· 访客的「📋 我上报的」→ `ORDER BY created_at DESC, id DESC`，前端还**再显式排一遍**（本地补进来的「仅本地记录」没有时间，固定排最后）；表头写明「上报时间（北京时间）」；<br>· 后台「待处理 / 已忽略」→ 原来是**上报次数多的在前**，现在改成**时间优先**（`ORDER BY last_at DESC, report_count DESC`），次数退为第二关键字；<br>· 后台「已下架」与宝库页用的那份下架名单 → `ORDER BY created_at DESC, id DESC`。<br>⚠️ `limit` 是在 SQL 里生效的，所以「哪些行会被取回来」由 SQL 的 ORDER BY 决定 —— 光改 JS 那一遍重排不够（两处都改了）。 |
| **无效上报进了后台哪儿 / 怎么下架** | 后台 →「🎮 卡片管理」→「🚫 无效音乐ID管理」 | 三段：**待处理上报**（按 ID 聚合的「上报 N 次」）/ **已忽略** / **已下架**。**三段各自有一个搜索框（2026-10-05 站主要求）**：只过滤自己那一栏，匹配 ID / 歌名 / 分类，右边显示「匹配 N 条 / 共 M 条」，ESC 一键清空；页码跟着过滤结果重算。待处理行点「✅ 确认无效并下架」→ `POST /api/invalid/handle {action:'remove'}`：写进 `quarantine_admin` → 前台下次加载就整条过滤掉（这就是「已下架」的全站生效方式）；「🙈 忽略」= `action:'ignore'`；两处「恢复」共用 `action:'restore'`；「🧹 清空已忽略」= `action:'clear-ignored'`。「📤 导出」导出的是**已下架**那份，格式与 `data/admin_quarantine.json` 一致。**⚠️ 后台代码不读接口返回的 `changed`**（它只是受影响行数，重复执行 `remove` 会是 0）。 |
| **后台搜索（歌曲管理 / 无效音乐ID管理）** | `admin.html`（`#songSearch` / `#invalidPendingSearch` 等）+ `js/admin.js` | 2026-10-05 站主要求：**歌曲管理**一个搜索框（`filterSongList()`），**无效音乐ID管理的三段各有一个**（`filterInvalidList()`，键分别是 pending / ignored / removed）。都只作用于当前这一块 + 当前这一页的显示，**不会改 D1 里的数据**；样式共用 `.panel-search`（`admin.html` 自己的 `<style>` 里，避开 style.css 的 `.form-group input` 干扰）。 |
| **更新公告** | `data/updates.json` | 内容直接写在这个文件里：每个页面一个 `version`（改了就弹一次）+ `updates`（弹窗内容）。改完版本号，访客下次打开对应页面就会看到弹窗。**⚠️ 2026-09-30 用户新增硬规矩：弹窗只有用户明确说要搞的时候才能加，不许当成任务收尾的固定动作顺手写（「小调整」这种也一样，先问）；标题与文案必须问用户要、不许自己代写；背景颜色不要问用户，按下面「主题色 = 更新程度」的对照、根据他给的文字自己判断。** 主题色 = 更新程度（老规矩，2026-09-30 从已删除的 `tools/update-notice.html` 里找回）：**粉=日常更新 / 紫=重大更新 / 蓝=体验优化 / 金=活动更新 / 绿=修复更新**。详见附一第 11 节。**2026-10-09**：站主明确说「你自己写一个 Roblox ID 宝库和首页的相关更新弹窗」→ 这一次是**AI 代写**的（与 2026-09-30「标题文案必须问用户要」那条规矩冲突，按新指令执行，站主知情）：`index` → `V2.2.3`（天青 · 体验优化，标题「法律页上线」）、`roblox` → `V2.2.0`（天青 · 体验优化，标题「试听提示改版」）；两条都只写访客能察觉的变化（法律页入口 / 试听弹窗改版 / 页脚联系方式），没提后台与接口。要换成站主自己的原话，只改这两个键的 `title` / `lines`，**版本键与弹窗里那行「→ 新版本」必须一起改**。**2026-11-23**：站主明确说「更新弹窗，标题等全都由你自己写，这一次不要问我」→ 本次「建议箱」是 AI 代写，属于单次授权，不是永久改规矩。 |
| **看访问渠道统计** | 后台「📊 数据统计」 | 数据本来就在 D1 里，这个标签页把它们显示出来（汇总卡 + 📢 访问渠道来源）；点「🔄 刷新」重新拉一次。**（2026-10-01）歌曲管理 / 无效音乐ID管理 / 鸣谢名单三个面板上面也各有一块自己的统计卡**（**2026-10-05**：原来那个「开发者隔离区」面板已并入「🚫 无效音乐ID管理」），切到那个面板就是最新数字 |
| **网站标题 / 分享时的描述** | 各 HTML 的 `<head>` | 搜 `<meta name="description"` 和 `<meta property="og:`。**⚠️ 2026-10-10：`roblox_music.html` 里那两处「收录 2900+ 个」早就过时了，已改成 `4799+`（对应当时 `data/roblox_music.json` 的条数）** —— 数据条数变了就顺手把这两个数字一起改。**别用 JS 动态改 `og:description`**：微信 / QQ / Twitter / Facebook 的分享卡片抓取器不执行 JS，动态写进去它们看不到，对搜索与分享有效的只有写死的静态值 |
| **「到目前一共花了多少钱」这个数字** | `js/common.js` 最上面的 `SITE_COST` | 这个数字现在**只在首页赞助卡右边的金额块里显示**（`.hero-sponsor-stats`，占位属性 `data-site-cost` / `data-site-cost-date`；2026-11-14 赞助卡从鸣谢页搬回首页，放在「开始逛逛」和 B 站关注横幅之间）。要改数字就改 `amount` 这一行，顺便把 `checkedAt` 改成核对当天的日期，HTML 里那份没脚本时的兜底也一起改。历年核对记录见本节末尾的流水。 |
| **「收到多少赞助」这个数字** | `js/common.js` 里的 `fillSponsorTotal()`（**不用手改**） | 首页赞助卡右边那笔「收到赞助」（占位属性 `data-sponsor-total`），**每次打开现算**：`/api/thanks` 里 `category = '👑 赞助者'` 的 `platform` 金额 + 底档 `data/sponsors.json` 的 `amount`，按名字去重、同名以 D1 为准。接口挂掉时保留 HTML 里写死的兜底数字。 |
| **赞助入口（爱发电）/ 想换收款方式** | `index.html` 的 `#heroSponsorCard` + `js/common.js` | **2026-11-14 站主要求：赞助入口搬回首页，放在「开始逛逛」和 B 站关注横幅之间**（鸣谢页那张已移除）。卡片是 `.hero-sponsor`（白底直边、边长 76px 的爱发电标 + 两笔账，手机上金额块换到下一行），点它打开赞助弹窗（两条所有赞助者通用的权益 + 去爱发电）；**换地址只改 `index.html` 里这处地址（弹窗里的按钮也是）**。二维码图 `images/sponsor-qrcode*.png` 仍在仓库里，只是不再被任何页面引用。 |
| **老访客看不到新版新人弹窗** | `js/common.js` | 那个弹窗每个浏览器只弹一次。想让它对所有人再弹一遍，把 `PREVIEW_NOTICE_VERSION` 的版本号 **+1**（现在是 `'4'`，改成 `'5'` 即可） |
| **赞助权益说明 / 赞助登记（已下线）** | 原 `sponsor.html`、`support.html` | 2026-11-07 删除赞助权益说明；2027-01-01 站主要求删除赞助登记：`/support` 页面、后台「✅ 赞助登记」面板、`functions/api/sponsor/*`、D1 `sponsor_regs` 表全部移除，首页赞助弹窗只剩「去爱发电赞助」，旧 `/support` 链接 301 到鸣谢页。赞助者名单与鸣谢不受影响。 |
| **鸣谢名单（❤️ 独立页面）** | `thanks.html` + 后台「❤️ 鸣谢名单」 | 页面里**三个切换：👑 赞助者 / 🎮 Roblox ID 宝库 / 🙏 玩家感谢**（第三个是 2026-10-05 站主要求新增的；入口一直只在顶部导航栏，页脚链接已按站主要求删掉）。深链：`?tab=sponsors`（默认）/ `?tab=roblox` / `?tab=players`。宝库页原来那个鸣谢弹窗直接跳到这个页面，不再单独弹。 |
| **「🙏 玩家感谢」这一栏怎么归类的** | `thanks.html` 的 `isPlayerThanks()` + `js/admin.js` 的 `isPlayerThanksCategory()` | 站主 2026-10-05：「鸣谢名单加一个『玩家感谢』，里面把 Roblox 里面的网站创新家弄到这里来」。**归属规则（两处必须完全一致，改一处要改两处）**：类别名**带 🙏**、或**含「玩家感谢」**、或**含「网站创新家」**的，属于「玩家感谢」栏；其余（除 👑 赞助者 / 🚫 已删除赞助者）留在「🎮 Roblox ID 宝库」。所以 `💡 网站创新家` 不用改数据库就自动搬过去了。当天稍后站主又要求删掉「自定义类别」，所以后台**不再**有「新类别自动补 🙏 前缀」那回事——归属规则现在只负责把已有类别分到对应那一栏。 |
| **鸣谢页的排版：每个类别里的「人」分 3 列向下排** | `css/style.css` 的 `.thanks-groups` / `.thanks-people` / `.thanks-person`（+ `thanks.html` 渲染） | 站主 2026-10-05 前后提了三次，**以最后一次为准**：<br>① 「每个栏目的距离能不能增大一点？」→ 当时还是「类别并排成列」，列间距短暂改成 44px；<br>② 「roblox 感谢那一块，每个人的间距大一点」→ `.thanks-groups .thanks-person { padding: 8px 0 }`（原来 3px）：**同列人跟人之间 6px → 16px**（这条保留）；<br>③ **最终版**：「鸣谢名单的所有内容包括但不限于 Roblox ID 宝库、赞助者等，里面的人都要分为 3 列向下排，如果是像 🎬 ID公益UP主/作者 这样的，就按这个类型为一列向下排，每一列之间的间距要大」→<br>　· 每个类别（或赞助者那一整块）**自己占满一整行**、类别之间上下堆叠（`.thanks-groups { display:block }` + 相邻类别 `margin-top: 38px`）；<br>　· 块内的人用 CSS 多列 **`column-count: 3`**（多列的填充顺序天生就是「先往下、再往右」，正是站主要的「向下排」），**`column-gap: 56px`** 让三列一眼分得开，`break-inside: avoid` 保证一个人不会被拆到两列；<br>　· 窄屏降级：`≤900px` 2 列（gap 32px）、`≤480px` 1 列；<br>　· 赞助者那一栏（`.thanks-single`）同样是 3 列 —— 为此 `renderSponsors()` 补了一层 `.thanks-people` 包住人员行，**并且去掉了原来 640px 的限宽**（限宽会把 3 列挤成一团）。<br>⚠️ 后台的鸣谢列表用的是它自己的 `.list-item`，这一套与后台无关。 |
| **🎮 Roblox ID 宝库（鸣谢名单）里的人和话** | 后台 →「❤️ 鸣谢名单」→「🎮 Roblox ID 宝库」（存 D1）+ 本地档案 `data/thanks.json` | 页面读的是 `GET /api/thanks`（结构 `[{category, people:[{name, platform, message}]}]`，类别如 `🎬 ID公益UP主/作者`、`📋 歌单整理者`）；`data/thanks.json` 是同结构的**本地档案**（存档、对账用，**页面不读它**）；后台那栏能直接改 / 删（存 D1）。**2026-10-05：这一栏只管「不属于玩家感谢」的类别**——`💡 网站创新家` 已搬到「🙏 玩家感谢」子面板，页面上的写法与别的类别**完全一样**（名字 · 平台 · 描述 内联一行）。 |
| **别给某个类别做专属样式** | `thanks.html` | 2026-10-05 有一段插曲：「网站创新家」一开始做成了独立卡片 + 💡 徽标 + 描述引用块（高亮底 + 左侧色条），站主看过之后说「算了吧，网站创新家等内容的格式还是跟之前赞助者那些一样吧」——于是**整套删掉**，连 `thanks.html` 里的局部 `<style>` 块一起清空（历史实现见 `git show d2d4158 -- thanks.html`）。现在页面上**没有任何只服务某一个类别的样式**：所有类别都走 `renderGroupList()` 里那一条路径。以后要加专属样式，记得先问站主，并且做完要能一键退回（写在一个独立的 `<style>` 块里最省事）。 |
| **「网站创新家」的描述为什么不能自动代写** | 后台「➕ 添加鸣谢 / ➕ 添加玩家感谢 / ✏️ 编辑鸣谢」弹窗 | 站主明确这一条**由他手写**：选到类别「💡 网站创新家」时圆圈勾选框「✍️ 描述由我手写（不自动代写）」自动勾上，`js/admin.js` 的 `isManualThanksNote()`（判断走 `isInnovatorCategory()`，带不带 💡 都算）一票否决自动代写；手写内容（含换行与首尾空格）**原样入库**，不做任何加工。**那个勾选框是圆的**（站主 2026-10-05 要求「方格改成圆圈」）——`admin.html` 里 `.manual-note-line input[type="checkbox"]` 用 `appearance:none` + `border-radius:50%` 自绘，**`padding:0` 必须写**（不写会被 style.css 的 `.form-group input { padding:12px 16px }` 撑成 36×28 的椭圆）。⚠️ 页面那边**不再有创新家专属样式**（站主后来要求格式跟别的类别一样），`isInnovator` 那个页面函数已删除；`isInnovatorCategory()` 现在只服务后台这一个判断。 |
| **👑 赞助者里的人和金额** | 后台 →「❤️ 鸣谢名单」→「👑 赞助者」（存 D1）+ 底档 `data/sponsors.json` | 页面上两处合并显示、**同名的以后台那条为准**；类别固定 `'👑 赞助者'`（**这个字符串是数据口径，别改**），**金额写在 `platform` 字段**（例 `¥10.00`）、感谢语写在 `message`。后台那栏每条都能「✏️ 编辑 / 🗑️ 删除」，**删除就是真删**；底档文件里那几位不受后台管，要改要删让 AI 改文件后推送。**首页那块「收到赞助」也是按同一份数据现算的**（见上面那行） |
| **金额一律两位小数** | `js/common.js` 的 `formatMoney()` / `normalizeMoneyText()` | 站主 2026-10-05：「把关于金额的相关内容，弄到小数点后两位」。**口径只有一处**：`normalizeMoneyText()` 认得 `10` / `10.5` / `¥10` / `￥5` / `10元` / `10块` / `1,000` / 全角数字，一律归一成 `¥10.00`；**认不出是纯金额就原样返回**（备注写「一杯奶茶」不会被改成 ¥0.00）。用到它的地方：鸣谢页赞助者金额（`thanks.html` 的 `money()`）、后台列表显示与新增/编辑入库（`js/admin.js` 的 `adminMoney()`，保存前会把归一后的值回填到输入框）、后台导出、首页两笔账（`formatMoney`）。改金额格式只改这两个函数，别在各页面各写一份。 |
| **首页最上面那条滚动公告** | `index.html`（位置 + 文案）+ `js/common.js`（弹窗本体 `showSiteNotice`） | 2026-10-04 起它就在**导航栏正下方**，是一条通栏走马灯：轨道里放两份一模一样的文案，CSS 动画左移 50% 做无缝循环（悬停暂停）。改文案要**两份一起改**（第二份带 `aria-hidden="true"`），否则接缝会露馅 |
| **~~「分享本站」入口~~（已换成功能建议）** | `js/common.js` 的 `buildShareModal()` / `initShareTriggers()` + `css/style.css` | 分享弹窗代码仍保留，但 **2026-11-23 起首页那颗按钮已改成「💡 功能建议」**（`.zb-suggest` / `data-suggest`），站内不再有分享入口。以后要加回：写一个 `<button class="btn zb-invite" data-invite>🔗 分享本站</button>` 即可复用原逻辑；页脚仍然不放（2026-10-04 站主明确要求）。 |
| **「💡 功能建议」按钮的颜色** | `css/style.css` 的 `--suggest-gold-a/b/line/ink` + `.zb-suggest` | 站主 2026-11-23 要求「护眼的金色」：浅色淡金底 `#F6E7C4 → #E6CD93` + 深褐字 `#4F3A12`（实测 6.95~8.81:1），深色浅金 → 深金 `#E8CE93 → #C9A24E` + 墨字 `#241C12`（7.01~10.95:1，暗色下仍然是明确的金色而不是褐块）。刻意避开亮黄 `#FFD700`；换色只改这四个变量。 |
| **功能建议怎么收、怎么看** | `index.html` + `js/common.js` 0.8 节 + `functions/api/suggestions/` + 后台第 3 个标签 | 公开提交 `POST /api/suggestions/submit`：同源 + IP 10 分钟 6 条 + Turnstile + 长度/尖括号校验，存 D1 的 `feature_suggestions`；后台 `GET /api/suggestions/list`、`POST /api/suggestions/handle`（read / unread / delete）都要登录。分类下拉从真实的章表 / 首页 `#contentGrid` 卡片 / `.section-head` 幕号生成。**接口第一次被用到时会自动建表**（`/api/suggestions/health` 可主动触发自检）；手动兜底可跑 `d1-add-feature-suggestions.sql`，全新库 `schema.sql` 也已含表。详见第 22 节。 |
| **~~建议 / 反馈两页~~（整块已删）** | ~~`suggest.html` / `feedback.html`~~ | **2026-11-07 站主要求：「建议和反馈的页面删除了！包括跟 D1，后台有关的内容」** —— 两个页面、`functions/api/suggest/`、`functions/api/feedback/`、`functions/api/inbox/`（后台列表接口）、后台「📬 建议/反馈」标签与整块面板、`js/admin.js` 的整套 inbox 逻辑、`data/updates.json` 的 `suggest` / `feedback` 两键、四个页面导航里的两个入口，**全部删除**。D1 用 `migrations.sql` 第 6 组清（`DROP TABLE IF EXISTS suggestions; DROP TABLE IF EXISTS site_feedback;` + 清公告行；**这一步要站主自己在 D1 Console 执行**）。2026-09 那版老 `feedback` 表默认不删（早已无代码读写，属历史数据；要删见第 6 组末尾注释）。旧站快照 `legacy/2026-08-25/` 里的那份反馈页属「时光机」展品，没动。 |
| **鸣谢名单的类别** | 后台 →「❤️ 鸣谢名单」→ 对应子面板的「➕ 添加鸣谢 / ➕ 添加玩家感谢」 | 类别**只能从下拉里现有的项选**：固定几项（`💡 网站创新家` / `🎬 ID公益UP主/作者` / `📋 歌单整理者`）+ D1 里已经出现过的类别（`js/admin.js` 的 `syncThanksCategoryOptions()` 自动补进列表，所以历史数据、以前自建过的类别照样选得到）。**2026-10-05 站主要求「把后台的所有关于自定义类别的都删除了」**：原来下拉最后那一项「✏️ 自定义类别…」和它旁边那个输入框、以及「在玩家感谢栏保存时自动补 `🙏 ` 前缀」的逻辑，全部删掉（历史实现见 `git show 4e559d0 -- admin.html js/admin.js`）。**2026-10-07 站主要求删掉「💬 反馈贡献者」**：下拉里那一项已移除，`thanks.html` 加了一道 `REMOVED_CATEGORY` 过滤（D1 里那几行即使还没清也**不会显示**），数据用 `migrations.sql` 第 3 组的 `DELETE FROM thanks WHERE category = '💬 反馈贡献者';` 清。要加新类别：改 `admin.html` 下拉里的固定项（一行一个 `div.select-option`，记得写 `data-scope="roblox"` 或 `"players"`）。**2026-10-05 起下拉还按子面板过滤**：在「🎮 Roblox ID 宝库」里只列不属于玩家感谢的类别，在「🙏 玩家感谢」里只列属于它的。`thanks.html` 按类别名分块显示 |
| **~~宝库页隔离区的反馈入口~~（已下线）** | ~~`roblox_music.html`（`#quarantineFeedbackBtn`）~~ | **2026-10-05：「⛔ 我的隔离区」弹窗整个删除**（连带那颗「💬 去反馈」），访客隔离区、批量隔离、每行的 ✕ 三条老路全部由「🚫 无效处理」取代（那颗「无效批量处理」按钮 2026-10-05 也按站主要求删了）；本地旧键 `roblox_quarantine_guest` 不再被读取（数据留在访客浏览器里，不主动删） |

> 小提示：改完如果发现页面没变，先按 `Ctrl + F5` 强制刷新一次，
> 浏览器有时候会把旧的 CSS / JS 缓存住。

---

## 七、性能与多设备适配（现状）

为了让手机和老电脑也顺滑，项目里做了这些取舍：

### 一、去掉「一直在跑」的开销

- **不用大面积高斯模糊**：背景全部改成纯径向渐变，视觉几乎一样，
  但省掉了一层全屏 `filter: blur()` —— 这是手机上最常见卡顿来源。
  连 `404.html` 里那几处也一起换掉了。
- **吸顶元素一律不用毛玻璃**：导航栏、宝库页的吸顶搜索栏原来都有 `backdrop-filter`。
  吸顶元素永远可见 —— 意味着**每滚动一帧就要把背后重新模糊一遍**。
  而它们底色本来就有九成不透明，那点模糊几乎看不出来，纯属白花钱。现在改成不透明底色。
- **背景特效大瘦身**（这一轮做的取舍）：
  | 原来 | 现在 | 原因 |
  | --- | --- | --- |
  | 三个接近半屏大小、一直在飘的色斑 | 去掉，只留静态渐变 | 三块大合成层，缓慢移动几乎看不出来 |
  | 全屏颗粒噪点层 | 去掉 | 3% 不透明度基本看不见，却占一整块显存 |
  | 跟随鼠标的光晕（520px 圆） | 去掉 | 用不上，还一直占一层 |
  | —— | **换成 14 个小光点** | 每个只有 2~4px，只做上下轻飘，全由显卡处理 |
- **不再让元素「一直重绘」**：
  - 首页大标题原来挂着一个无限循环的渐变动画，每帧都要重画整行大字 → 已去掉（悬停时仍有渐变位移）。
  - 宝库页「告诉我们你从哪来」按钮原来的循环缩放 → 改成静态按钮。
  - 首页「持续更新中」那个小圆点的呼吸光圈 → 从「动画 box-shadow」改成「缩放一个伪元素」（后者不重绘）。
  - 404 页的 404 大字原来的背景漂移动画 → 去掉；背景层改成只做位移不做缩放。
- **阅读进度条改用 `transform: scaleX()`**：原来每滚一帧都在改 `width`，
  那会触发**重新排版**；改成 transform 后只动图形，交给显卡。
  并且只在整数变化时才写样式，省掉大量看不见的微小更新。
- **不再乱用 `will-change`**：这个属性会让元素独占一块显存。
  原来每个按钮、每个歌曲分组都写了，1500 条数据下就是上千块显存。现在只留给少数几个固定元素。

### 二、少下载、少解析

- **更新弹窗的样式抽成独立文件**：`css/update-modal.css`（约 1.6 万字符）
  只在「真的要弹版本公告」时才按需加载。
  平时访问任何页面都不会下载它 —— `js/common.js` 因此从约 6 万字符瘦到约 3.9 万字符。
  （加载时会先等样式到位再弹窗，不会出现"先没样式后跳一下"的闪烁。）
- **首页的「站点更新」延迟加载**：它本来在首屏下面，现在滚到附近才发那三次请求，
  首屏少三次网络请求。
- **静态资源缓存**：`_headers` 里给 `/css/*`、`/js/*`、`/images/*` 配了
  `max-age=300 + stale-while-revalidate=86400` —— 回头客 5 分钟内是零请求；
  过期之后**用手里那份旧的立刻渲染，同时后台校验有没有新版**（2026-11-06 由 60 秒上调：
  实测 CSS/JS 过期后虽能走 ETag 304，但每次仍要一次 ~220ms 的往返，而它们是渲染阻塞资源）。
  ⚠️ 代价说清：SWR 生效的那一次访客看到的仍是旧文件，**再打开一次**才是新版 ——
  所以「改完看不到效果」的窗口是「5 分钟 + 一次导航」。
- **HTML 也进了缓存（2026-10-05 起 60 秒，2026-11-06 起 5 分钟）**：性能审计实测
  Cloudflare Pages 的 HTML 响应**既没有 ETag 也没有 Last-Modified**，所以
  「浏览器问一句、没变回 304」这条路走不通 —— 原来「HTML 不设缓存」等于
  **每次点开页面都整份重下**（宝库页 32KB + 250~460ms 的 TTFB），这是重复访问里最大的一笔固定开销。
  2026-11-06 又实测到：`stale-while-revalidate` 对**顶层页面导航**不生效 ——
  60 秒到期后再点一次页面，浏览器仍是同步重下整份 HTML（宝库页 65 秒后重下 69,326B、FCP 988ms）。
  所以 `/`、`/*.html` 与各页干净 URL 现在统一走 `max-age=300, stale-while-revalidate=86400`：
  一次浏览会话里来回点，页面都直接来自缓存；改 HTML 最多 5 分钟 + 一次导航生效
  （等不及就 Ctrl + F5）。
- **干净 URL 缓存补漏（2026-11-06）**：上面那条其实只覆盖了首页。Cloudflare Pages 会先把
  `/xxx.html` **308 重定向**到 `/xxx`，浏览器最终停在**不带扩展名**的地址上，而 `/*.html`
  匹配不到它们 —— 实测宝库页暖加载仍要重下 68,726B HTML、FCP 788ms，点一次「宝库」
  从点击到歌单出现 1.8~1.9 秒。这次做了三件事：
  · `_headers` 里把每个页面的干净 URL（`/roblox_music`、`/thanks`、`/admin`…）逐条补上
    同样的 5 分钟缓存；
  · 站内链接从 `xxx.html` 改成干净 URL，点击不再吃一次 308（实测每次省 183~222ms）；
  · 页面离场过渡的等待从 200ms 压到 80ms（实测点击→开始导航原来固定 204ms）。
  本地双击 `index.html` 仍然可用：`js/common.js` 只在 `file:` 协议下把链接还原成 `.html`。
  ⚠️ 改 `_headers` 或链接后照样是「5 分钟 + 一次导航」生效，Ctrl + F5 可立即看到。
- **两个「统计类」公开只读接口进了 60 秒缓存（2026-10-05）**：`/api/hot/list` 与
  `/api/visit/stats` 的响应加了 `Cache-Control: public, max-age=60, stale-while-revalidate=600`（该接口已随尺寸收集在 2026-11-21 删除）。
  ⚠️ 配套关键：**前端必须去掉 `?t=Date.now()`**（URL 一变缓存永远不命中）——宝库页那两处已经去掉了；
  后台（`js/admin.js`）仍然带 `?t=`，所以后台看到的永远是最新数据。
  ⚠️ **`/api/quarantine/list`（已下架名单）与 `/api/songs/list`（后台加的歌）故意保持 `no-store`**：
  这两条是「管理员刚操作完，访客/你自己刷新就该看到」的数据。我一度也给它们加了 60 秒缓存，
  结果被独立验收的端到端用例 E34 当场证伪（后台确认下架后，下一次宝库页加载命中缓存、
  没重新拉接口，那条 ID 还在）—— 这两条接口的目标就是「立刻生效」，不能缓存；
  它们那 600ms 的等待由宝库页的 1.5 秒超时兜底（超时先画主数据，回来了再补一次重绘）。
  `/api/thanks` 也故意不加缓存（它同时被后台用凭据调用）。
- **2026-10-05 又压了两处下载量**：
  · 首页 hero 那颗赞赏码只有 76px，原先却直接拉 `images/sponsor-qrcode.png`（214KB）——
    当时改用专门的小图 `images/sponsor-qrcode-small.png`（160×160，约 4KB），
    大图只留给点开后的弹窗（`loading="lazy"`，弹窗是 `display:none`，不点就不下载）；
    大图本身也顺手瘦身：1171²/214KB → 800²/约 39KB（64 色，显示最大 320px，余量够扫）。
    **2026-11-07：赞助入口换成爱发电外链，首页不再请求任何二维码图片** —— 那两张图仍留在
    `images/` 里（没删，方便回退），但已经没有页面引用它们，首屏因此又少两个请求。
  · 宝库页的主数据（`data/roblox_music.json`，约 400KB）改成**在 `<head>` 里就发出请求**
    （`window.__zmMainData`），下载与 CSS/JS 并行，页面底部的 `loadData()` 直接复用这个
    promise —— 原来要等页面底部脚本执行、再等 `DOMContentLoaded` 才开始下载。
  · 宝库页的三个辅助接口（已下架快照 / `/api/quarantine/list` / `/api/songs/list`）
    加了 **0.7 秒**上限（`AUX_TIMEOUT`）：**超时先按主数据把列表画出来**，等它们回来再悄悄重绘一次
    （`keepPage`，不会把你甩回第 1 页）；风险版本号、更新公告也不再挡在首屏前面。
    2026-11-06：这三个请求 + 热门榜改成在 `<head>` 里就跟主数据一起发出（`__zmAuxPre` /
    `__zmHotPre`），不再等 97KB 内联脚本解析完才发 —— 暖加载时歌单因此能少等一个接口往返。

### 三、弹窗优化

弹窗原来是全站最卡的地方，原因找到了并且清掉了：

- **遮罩不再用毛玻璃**：毛玻璃等于把遮罩背后那一整屏**重新模糊一遍**。
  弹窗出现时有缩放动画、打开后还要在里面滚动 —— 每动一下就要重算一次全屏模糊，
  这就是「弹窗特别卡」的根源。现在改成「加深的半透明纯色」，观感几乎一样，但几乎不花性能。
- **更新弹窗瘦身**：它原本还有 100px 半径的巨大阴影（每次重绘都要模糊一大片）、
  10 个一直在闪的漂浮光点（每个单独占一块显存）、以及两处 `filter: blur(40px)`。
  现在阴影降到 48px、光点只留 4 个、模糊改成纯渐变。
- **弹窗打开时暂停背景小粒子**：把显卡让给弹窗，关掉后自动从原处继续。
- **弹窗打开时页面不再往右跳**：用 `scrollbar-gutter: stable` 预先给滚动条留位置。
- **修掉了手机上「弹窗滑不动」**：原来 `body.modal-open` 上写了 `touch-action: none`，
  这个属性会「传染」给所有子元素，导致弹窗里那些能滚动的正文用手指划不动 ——
  摸起来就像卡死。现在去掉了（挡住背景滚动靠 `overflow: hidden` 就够了）。

### 四、其它让浏览器少干活的地方

- **列表用事件委托**：宝库页 1500 条数据不再是「每个按钮一个监听器」，
  整张列表只绑一次，点谁都能响应。
- **长列表延迟渲染**：`content-visibility: auto` 让浏览器跳过屏幕外那些歌曲的绘制。
- **转义函数不再碰 DOM**：`escapeHtml` 原来每调用一次就创建一个隐藏 DOM 节点，
  渲染上千条数据时会被调用上万次；改成纯字符串替换，快一个数量级。
- **中文排序改用共用的 Collator**：原来每次比较都要内部准备一遍中文排序规则，
  1400 多组排序要比较上万次；现在建一个共用的反复使用。
- **写 localStorage 改成合并写入**：原来每点一次复制/试听/收藏就同步写一次磁盘，
  现在合并成 1.5 秒写一次，离开页面时再补写一次（数据不会丢）。

### 五、手机上的专门处理

- **自动进入「精简模式」**：屏幕 ≤768px、系统开了「减少动态效果」、
  或者设备核心数 / 内存偏低、开了省流量模式时，自动关掉小粒子、入场动画和常驻动画。
  注意小粒子是**根本不生成**（不是先生成再隐藏），少走一遍流程。
  `404.html` 也有自己的一份同样判断。
- **手指友好**：移动端按钮、下拉选项、复选框都放到了 40px 以上，符合主流触控建议。
- **刘海屏安全区**：用了 `env(safe-area-inset-*)`，iPhone 上底部按钮不会被横条挡住。

如果哪天想把特效在手机上也要回来，把 `js/common.js` 里 `isLiteMode()` 的判断删掉即可
（`404.html` 头部还有一份同样的判断，一并删掉）。

---

## 附三：站点外壳（导航 / 设置 / 动效）

整站已去掉书卷层（章节 / 目录 / 阅读进度），页面统一加载 `js/wild.js`：注入「首页 / 宝库 / 规则 / 鸣谢」导航、
手机抽屉和设置面板；颜色继续使用 `css/style.css` 的宣纸 / 墨夜与朱砂 / 金令牌，网站图标与字标保持原样。
`css/wild.css` 只补充新导航、首页卡片和设置面板的样式，不再覆盖主题令牌。旧 `js/book.js` 目前没有页面引用，留作回退备份。

| 东西 | 在哪 | 怎么改 |
|---|---|---|
| 导航页面表 | `js/wild.js` 的 `PAGES` | 每一项含 `key` / `label` / `href` / `sub` |
| 设置面板的开关 | 同上 `SETTING_ROWS` | 一行一个开关：`key` 进 `PREFS`，`opts` 是选项 |
| 外壳样式 | `css/wild.css` | 颜色全部引用 `style.css` 的令牌，深浅自动跟随 |
| 首页卡片 / 特点分区 | `css/wild.css` 里 `.wild-home` 开头的规则 | 只影响首页，其它页面沿用原样式 |

**偏好存在浏览器里**（`localStorage`，只在本机有效）：

- `zm_prefs`：`{ theme, fx, texture, font }`，设置面板写它；
- `zm_theme`：主题的旧 key。各页 `<head>` 里有一小段内联脚本读它做「首屏不闪」，`wild.js` 负责保持同步；
- 老访客只存过 `zm_theme` 的，`wild.js` 第一次运行会沿用它，**不会丢选择**；
- 「跟随系统」= 把 `zm_theme` 清掉，由系统的 `prefers-color-scheme` 决定。

**动效档位与性能**：`完整 / 轻柔 / 关闭` 写进 `data-fx`。`关闭` 会把所有动画压到 0.01ms
（和系统「减少动态效果」同一套写法，一次性淡入仍然落得下终态），并把粒子层、极光层从渲染树里拿掉。
手机上默认仍按设备自动降级（≤768px、省流量、核数少）；只有**用户在设置里手动选过动效**才锁定档位
（`wild.js` 写 `zm_fx_choice` 与 `window.__ZM_FX_LOCK`，`common.js` 的 `applyLiteMode` 会先看它）。

**回退**：把各页的 `js/wild.js` 换回 `js/book.js`，移除各页对 `css/wild.css` 的引用，
再 `git checkout -- css/style.css js/common.js`（把书卷层样式和 `applyTheme` / `applyLiteMode` 的守卫一起撤掉；功能建议文案也会回退）。

## 附一：各功能的现状与约定

### 1）反馈：不用留邮箱了

- 表单里的**邮箱字段已删除**。改用浏览器身份 + 后台处理 + 回执弹窗：
  1. 访客提交反馈时，前端会带上本机随机生成的一串身份（存在 `localStorage`）。
  2. 你在后台每条反馈下面写一句说明（选填），点 **✅ 受理** 或 **🚫 拒绝**。
  3. 访客**下次打开他当初选择的那个页面**时，会看到一个弹窗告诉他结果，
     里面带着你写的那句话。同一条只提示一次。
- 反馈类型改成了两级：**主页 / 反馈 / 卡片（▸ Roblox ID 宝库）/ 其他**
- 老反馈没有浏览器身份，回执送不到 —— 后台会标一句"旧数据无身份"，处理时也会先问一下你。
- 界面上那串身份只是 32 位随机十六进制，**不含任何个人信息**，也猜不到别人的。

### 2）游客隔离区会自动跟着管理员隔离区走

某条 ID 一旦被导入管理员隔离区，就属于"全站已处理"。其他访客的本地隔离区里如果还留着它，
**下次打开宝库页时会自动删掉**，并提示一句"已被全站处理，已自动移除"。
这样同一条 ID 不会在每个人的隔离区里各留一份、越攒越多。

### 3）鸣谢名单（`thanks.html`）

原来首页那块「赞助者荣誉榜」和宝库页的鸣谢弹窗，现在合并成一个独立页面 **`thanks.html`**
（2026-10-04 起只有**导航栏**能进 —— 页脚那排链接按站主要求全删了），页内用两个切换（和后台一样的切换写法）分开显示：

- **👑 赞助者**：赞助过站点的人。数据有**两处来源**，页面上会合并显示
  （**2026-10-01 起：同名的以后台那条为准**，因为后台现在也能改底档里的人）：
  - `data/sponsors.json` —— **底档**，随仓库发布，字段是 `name` / `amount` / `message`
    （**2026-09-29 起没有 `title` 了**：原来的「荣誉赞助者」称号按用户要求整个删掉）。
    **2026-10-01 起后台也能改它了**：改 = 存一条同名的 D1 记录盖住它；删 = 存一条
    「🚫 已删除赞助者」标记（文件本身不动，想彻底清掉再改一次文件）。
  - D1 的 `thanks` 表里 `category = '👑 赞助者'` 的行 —— 在后台加 / 删 / 改，
    **金额写在 `platform` 字段**（例如 `¥10`），感谢语写在 `message` 字段。
- **🎮 Roblox ID 宝库**：就是原来那份鸣谢名单（ID 公益 UP 主 / 歌单整理者 / 反馈贡献者）。
  宝库页（卡片一）上原来的鸣谢弹窗、以及后来那颗「❤️ 鸣谢名单」按钮，**都已经删掉**了 ——
  卡片一不再有任何鸣谢入口，要来看鸣谢走顶部导航（页脚那排链接 2026-10-04 已删）。

页面的排版说明（2026-09-26 按用户要求调整过）：

- 页头用的是**首页那套区块标题**（`.section-head` + `.hint`，1.3rem），不是原来的居中大标题；
  名单的排版也按首页那套收小；两个档用的是同一套写法（`.thanks-groups` >
  `.thanks-group` > `.cat-title` / `.thanks-person` 一行一个人），不再有卡片盒子。
- 这一页**不再放赞助入口**（2026-11-14 站主要求把那张卡搬回首页，放在「开始逛逛」和 B 站横幅之间）：
  现在「👑 赞助者」分组上面直接就是名单，没有卡片、没有金额；想赞助走首页那张卡。

后台入口：`admin.html` → **「❤️ 鸣谢名单」** → 「👑 赞助者」/「🎮 Roblox ID 宝库」。
卡片管理里的「❤️ 鸣谢管理」子标签已经取消，两处不会再重复。

**后台的「👑 赞助者」栏（2026-09-26 按用户要求改成和「🎮 Roblox ID 宝库」一样）：**

- 头部只剩 **「人数 + 🔄 刷新 + ➕ 添加赞助者」**；点「➕ 添加赞助者」弹窗里填
  **名字 / 金额 / 感谢语**（长度上限 40 / 30 / 200 字，和服务端一致）。
- 行里的 **✏️ 编辑**复用同一个弹窗（打开时标题和确认按钮会变成「✏️ 编辑赞助者 / 💾 保存修改」），
  **🗑️ 删除**保持原样。
- 原来那段「底档那一份只能改 `data/sponsors.json` 后重新部署……金额写在 platform 字段」的说明文字、
  以及页面里那排行内输入框（+「取消编辑」），都按用户要求删掉了。
- **数据口径一个字符都没改**：类别固定 `'👑 赞助者'`、**金额写在 `platform` 字段**、感谢语写在 `message`。

顺带说明：那个「到目前一共花了多少钱」（`js/common.js` 里的 `SITE_COST`），
**2026-09-30 起跟着赞助入口走**：先放首页 hero 右边（`.hero-sponsor-cost`），
**2026-11-07 赞助卡挪到鸣谢页后，改在赞助卡右边的金额块里**（`.thanks-sponsor-stats`，
数字仍由 `fillSiteCost` 回填）。同一行还有「收到赞助」（`data-sponsor-total`，
由 `fillSponsorTotal()` 按 D1 + 底档现算）和「截至」日期，
一眼能看出「花出去多少 / 收到多少」两笔账。

### 4）反馈管理 →「❤️ 加入鸣谢」的描述是智能写的

不用不管什么反馈都写死一句「反馈了「卡片1」相关问题」了 ——
`js/admin.js` 里的 `buildSmartThanksMessage(item)` 会在本地把这条反馈读一遍再拼句子：

| 判断依据 | 会写成 |
| --- | --- |
| 反馈类型 卡片1 / 主页 / 反馈 | 「在「🎵 Roblox ID 宝库」」/「在首页」/「在反馈页」 |
| 勾了「上传隔离区 ID」且带了数据 | 「提交了 N 个待复核的隔离区 ID」 |
| 正文里有 10 位以上纯数字 | 「补充了 N 个音乐 ID」 |
| 正文关键词（失效 / 新歌 / 分类 / 搜索 / 卡顿 / 手机 / 建议 / 夸奖…） | 「帮着排出了失效的歌」「推荐了新歌」「提了改进想法」… |

每条最多说两件事（先「硬证据」后关键词），认不出来就兜底成「给站点提了反馈」，
整句按服务端上限截断到 200 字。点「❤️ 加入鸣谢」时，**确认框里会先把这句话显示出来**；
想改事后去「❤️ 鸣谢名单」→「🎮 Roblox ID 宝库」里改。纯前端规则，不联网、不动接口。

---

### 5）赞助者名单的两条规矩

1. **没有「荣誉赞助者」这种称号**：每行只写「名字 · 金额 · 感谢语」，`title` 字段整条链路都不再使用
   （底档里就算带着它也会被忽略）。金额写 `amount`（底档）/ `platform`（后台，D1）。
2. ~~**名单下面有一行「排名不分先后 ❤️」**（`.thanks-foot`）：说明列表顺序只是加入的先后，
   不代表金额多少或名次。~~ **2026-10-10 站主要求删掉这句，已删**（连同鸣谢页另外两句
   「这些人是在 Roblox ID 宝库 帮过忙的。」「谢谢这些为网站出过主意的玩家。」，以及
   「🎮 去看看宝库 →」那颗按钮）。**`.thanks-foot` / `.thanks-foot-actions` 两个样式仍在
   `css/style.css` 里**（宝库那一栏还留着一颗文案不同的「🎮 去逛逛宝库 →」），要删要留由站主定。

---

### 6）加人时描述留空就自动代写

「➕ 添加鸣谢」和「➕ 添加赞助者」两个弹窗都适用：**填完名字 / 类别 / 平台后就把建议句写进描述框**，
提交前就看得见、想改直接改（改过之后就不再覆盖；提交时若仍是空的，再兜一次底）。

- 鸣谢：按类别给句子 —— 🎬 ID公益UP主/作者 → 「公开分享了一批 Roblox 音乐 ID…」、
  📋 歌单整理者 → 「整理了歌单…」、💬 反馈贡献者 → 「给站点提了反馈…」，
  填了平台就带上「在抖音…」；同一个类别下按名字错开 3 种说法，不会千人一面。
- 赞助者：感谢语 → 「谢谢你的支持 ❤️」等 3 种说法（**句子里不重复金额**，因为金额已经在行里单独显示）；
  **编辑**模式不代写（那时留空是管理员自己的选择）。
- 代码在 `js/admin.js`：`pickBy` / `buildSmartThanksNote` / `buildSmartSponsorNote`
  + init 里的 `refreshThanksNote` / `refreshSponsorNote`。纯前端规则，不联网。

---

### 7）后台各面板与「添加歌曲」的智能解析

用户一次提了六件事，一轮做完。改的只有 `admin.html` 和 `js/admin.js`
（**后端、接口、数据库一个字没动**，所以没有任何数据风险）。

**① 四个面板都有「📊 数据统计」了**（以前只有歌曲管理有）

| 面板 | 统计卡 | 状态 |
| --- | --- | --- |
| 🎶 歌曲管理 | 总 ID 数 / 歌曲组数 / **D1 歌曲数量** | 最后一张是这次新加的 |
| ⛔ 开发者隔离区 | 隔离区 ID 数 / 涉及分类 | 两块都是新加的 |
| ❤️ 鸣谢名单 → 👑 赞助者 | 赞助者人数 / 底档人数 / 后台添加 | 三块都是新加的 |
| ❤️ 鸣谢名单 → 🎮 Roblox ID 宝库 | 鸣谢人数 / 收录类别 | 两块都是新加的 |

「开发者隔离区」那张卡原来错放在**歌曲管理**那栏，这次搬回它自己的面板
（歌曲管理那栏的位置换成了「D1 歌曲数量」，就是 D1 里真正存了多少条）。
「涉及分类」= 隔离区里的歌一共牵扯多少种分类，前端现算，不多发请求。

**② 标题后面那个灰色数字徽章全删了**（就是反馈管理里被圈出来的那个「0」）。
反馈 / 歌曲 / 隔离区 / 鸣谢 / 赞助者 五处 `class="count"` 元素，连同 `js/admin.js`
里写它们的代码、以及 `.count` 那条样式，一起清干净 —— 数字现在只在统计卡里出现，
不会同一个数在标题和卡片上各显示一遍。

**③ 「📥 导入」改名「➕ 添加歌曲 / ➕ 添加隔离歌曲」**，跟鸣谢名单里的
「➕ 添加鸣谢」叫法对齐（同样是金色按钮）。**功能一个没变**：点开还是原来那个弹窗
（歌曲那边贴多行文本批量加、隔离区那边贴 JSON），接口还是 `/api/songs/add`、
`/api/quarantine/import`。弹窗标题和确认按钮也同步改成「➕ 添加歌曲 / ✅ 确认添加」。
> 「📤 导出」和「🧹 清空」的位置、功能都没动 —— 导出用来把线上数据存成文件，不能少。

**④ 每个面板标题下面都有一行同格式的灰色说明**（统一用 `class="panel-desc"`），
写清这份数据存在哪、谁在读它、什么时候要改文件。以前只有「歌曲管理」和「数据统计」
有这行字，隔离区和鸣谢名单是光秃秃的。

**⑤ 「➕ 添加歌曲」的解析变聪明了**（用户说「我的歌曲 ID 之间没有空格，
有的歌名还有书名号，还有冒号」）。现在这些写法都能认：

| 能认的写法 | 说明 |
| --- | --- |
| `晴天 1876950732` / `晴天1876950732` | 中间没空格也行 |
| `1876950732 晴天` / `1876950732《晴天》` | ID 在前、带书名号都行 |
| `晴天：1876950732` / `晴天-1876950732` / `晴天、1876950732` | 冒号、顿号、破折号、竖线这些夹在中间的自动清掉 |
| `《晴天》1876950732`、`"晴天" 1876950732`、`🆔 1876950732 晴天` | 书名号、引号、括号、emoji、「ID:」全清 |
| `1、稻香、1441450732` | 行首的序号也清 |
| 歌名一行、ID 另一行 | 会自己配上对 |
| `晴天 【古风国风】1234567890` / `分类：古风国风 晴天 1234567890` | 手动指定分类，优先级最高 |
| 一行多个 ID | 作为「同名多 ID」一起加 |
| 9 位 ID | 以前卡 10 位以上；库里其实有 8~9 位的老 ID，现在 9 位起都收 |

**⑥ 分类也会自己判了**，而且只往站点现有的 **14 个分类**里归 ——
以前会冒出「周杰伦」「Phonk/DJ」这种站点里根本没有的类别，宝库页会因此
多出一颗没人认识的分类标签（分类标签是按数据里的 `category` 生成的）。
判断顺序是：手动指定的分类 → 关键词表 → 纯拟声词短名 → 语言兜底
（日/韩文 → 游戏动漫、有汉字 → 中文流行、纯英文 → 英文热门）。
关键词表是**照着库里 2916 首歌实际怎么分类写的**（中文习惯一套 + 英文曲库一套），
所以英文歌名也能落到平时放的那一栏；手动写的分类名会先过一张别名表
（`Phonk/DJ` → 电子舞曲、`周杰伦` → 中文流行…），不会再造新类别。

**⑦ 弹窗里多了一块识别预览**：贴进去 0.25 秒后自动显示
「🔎 认出 N 首 · 各分类各几首」，下面列出前 8 首的「歌名 → 分类」；
D1 里已经有的会标「（已存在）」并提示会更新名字和分类（服务端是 upsert）。
**点「确认添加」之前就能看出有没有认错。**
「➕ 添加隔离歌曲」也沾了光：除了 JSON，现在直接贴「歌名 + ID」多行文本也行，
跟歌曲那边共用同一套解析。

**这一轮验证过的**（脚本都在 `.verify/` 下，**不提交、不部署**，只是过程凭证）：

- `test-song-parser.mjs`：51 条解析用例全过（上表每一种写法都有一条）。
- `test-classifier-vs-data.mjs`：拿新分类器把库里 2916 首重判一遍，
  跟现有分类一致率 **73.5%**（改之前只有 19%）。剩下不一致的多是
  「Happy Song」这类名字里毫无线索的英文配乐 —— 纯本地关键词能做到的上限就在这儿。
- `verify-admin-refs.mjs`：确认删掉的五个徽章没有悬空引用、id 不重复、语法通过。
- `verify-admin-page.mjs` / `shot-admin-panels.mjs`：起一个**带假接口的本地服务**，
  用真实浏览器把四个面板 + 添加弹窗跑一遍，统计卡有数字、按钮文字对、**页面零报错**。

---

### 8）「添加歌曲」认得哪些写法（解析与分类规则）

站主给了一份 339 行的真实文件（`歌曲ID.txt`，从别处一条条攒的歌名 + ID），
要求「分析里面的歌曲种类，然后测试智能添加能不能应付不同格式」。跑完发现三处
**只在真实数据里才暴露**的毛病，都修了 —— 后端、数据库照旧一个字没动。

**① 发现并修好的三个问题**

| 问题 | 长什么样 | 原来会怎样 | 现在 |
| --- | --- | --- | --- |
| 一行里多组「ID+歌名」串在一起（**站主点名的格式**） | `难绷电音笑99474474122230 飞起来！112064181015623 嘿嘿嘿嗨104492649688505` | 整行文字全塞给第一个 ID，后面几条歌名全错 | 按 ID 把行切开，每段文字归给挨着它的那条；6 组全对，**而且每首自己判自己的分类** |
| 两串长 ID 粘成一个 30 位数字 | `112834898401032138570939058838`（其实是两个 15 位 ID） | 当成一条 30 位的怪 ID | 超过 16 位的数字自动拆开（先按本行其它 ID 的长度试等分） |
| 括号里直接写分类 | `95728570379323 《海浪》（中文摇滚）` | 歌名变成「海浪 中文摇滚」，还冒出「中文摇滚」这个站内没有的分类 | 认出来并归到站内分类（中文摇滚 → **摇滚金属**），歌名只剩「海浪」；对不上的括号（`（原版）`、`（Live）`）照旧留在歌名里 |

另外把关键词匹配收紧了一点：**≤4 个字母的英文词要求词首边界** ——
`BuildingDance` 不会再被 `ding` 命中（现在归电子舞曲），`white` 也不会被 `hit` 命中。
顺手删掉了会误伤的 `fun`（它把 83 首 `FUNK` 抢成了搞笑音效）。

**② 这份文件里都有什么种类**（解析后 250 首，按站内分类）

| 分类 | 首数 | 都是些什么 |
| --- | --- | --- |
| 中文流行 | 144 | 告白气球、花海、起风了、演员、芒种、红昭愿、兰亭序、童话镇、沙漠骆驼、安和桥…（名字里没风格线索的中文歌都落这儿，这是兜底栏） |
| 游戏动漫 | 22 | 奥特曼全家桶（赛文 / 欧布 / 雷欧 / 特利迦 / 赛迦 / 捷德 / 银河 / 奈克赛斯）、迷你世界系列、原神、进击巨人、蔚蓝档案、赛博朋克 |
| 电子舞曲 | 18 | 一堆「…DJ / DJ版」（起风了DJ、心做DJ版、不值得DJ…）、FUNK、MONTAGEM、Slowed 版 |
| 英文热门 | 16 | FindExit、SAIKAI、Rufo、Stay with me、misery、Imposter Syndrome… |
| 剧情情绪 | 15 | 伤感 / 落泪 / 回忆类 + 「进行曲」系列（祖国人进行曲、中长跑进行曲…） |
| 搞笑音效 | 10 | 哈基米系列、爆音、难绷电音笑、嘿嘿嘿嗨、萝莉进行曲炸麦 |
| 摇滚金属 | 9 | 站主自己标了「（中文摇滚）」的那 9 首：《海浪》《浴室》《闪光》《还愿》… |
| 古风国风 | 5 | 牵丝戏、红昭愿、琵琶曲、迷你世界中国风 |
| 舒缓治愈 | 4 | 治愈歌曲、失眠、森林、催眠术 |
| 影视节日 / 音效素材 | 各 2 | 新年、消散的光芒主题曲 / 和平精英死亡音效、三角符文爆炸音效 |
| 古典器乐 / 恐怖紧张 / 未分类 | 各 1 | CloneMovements / 追逐龙卷风豪庭 / J |

**③ 为了这份文件新加的关键词**（都是它里面成片出现的）：
奥特曼 / 特摄 / 迷你世界 / 蔚蓝档案 / 赛博朋克 / fnf / 特利迦 / 赛迦 / 奈克赛斯（→ 游戏动漫）、
哈基米 / 难绷 / 爆音 / 炸麦（→ 搞笑音效）、失眠（→ 舒缓治愈）、进行曲（→ 剧情情绪）、
happy / sunny / joy（→ 搞笑音效，库里那批 Happy Song 就在这栏）。
另外把「节日套话」提到最前面判，免得 `Happy Birthday` 被 `happy` 抢走。

**④ 验证**

- 解析用例从 51 条加到 **67 条**，新增的 16 条全是这份文件里的真实格式，全过。
- 整份 339 行贴进「➕ 添加歌曲」弹窗（真实浏览器 + 假接口本地服务）：
  预览显示「**认出 250 首**」（350 个 ID 出现次数，去重后 250 个），**0 条认不出歌名**，页面零报错。
- 跟库里 2916 首的旧分类对照：**73.3% 一致**（纯本地关键词的上限差不多就在这儿，
  剩下的多是 `Feeling Nature`、`Business Attire A` 这种名字里毫无线索的英文配乐）。

**⑤ 三处「我拿主意」的地方，不满意说一声就改**

1. `进行曲` → 剧情情绪（也可以改成电子舞曲或搞笑音效）；
2. `哈基米 / 爆音 / 炸麦` → 搞笑音效（要归音效素材也行）；
3. `CloneMovements` 因为名字里有 movement 被归到古典器乐（这条确实是误判，
   但同一个词在「Piano Sonata 3rd Movement」里又是对的，所以先留着）。

---

### 9）识别预览、屏幕适配、列表分页

**① 「🔎 认出 N 首」那块预览在正常屏幕上太小了 —— 站主反馈后改了**

| | 原来 | 现在 |
| --- | --- | --- |
| 字号 | 0.82rem | **0.95rem** |
| 高度 | 固定 176px（约 5 行） | **按屏幕算**：46vh、上限 420px，而且「能长就长」把剩余空间占满 |
| 行数 | 前 8 首 | 前 **14** 首 |
| 汇总行 | 会跟着滚走 | **粘在顶上**，翻到下面也知道认出了几首、各归哪类 |
| 格式说明 | 8 行一直摊开着，把预览挤小 | 改成**可折叠**（默认收起一行：「📖 支持哪些写法」） |

实测：1366×768 笔记本上预览 253px、1280×900 上 282px（原来 176px），
字号 15.2px，一次能看 12~14 行。

**② 手机 / 矮屏笔记本适配**（站主问「做了适配吗」——这块之前确实没做）

- **手机（宽度 ≤768px）**：弹窗内边距收紧、输入框降到 150px、预览按 40vh、
  「取消 / 确认添加」两个按钮**竖着排、各占一整行**；隔离区那个弹窗、添加鸣谢 /
  赞助者弹窗的按钮同样处理。
- **矮屏笔记本（高度 ≤820px，比如 1366×768）**：输入框降到 170px，把高度让给识别预览。
- 实测 390×844：弹窗 358×760 完整放得下、按钮各 324 宽、**没有横向滚动条**。

**③ 四个列表改成「100 组/页」（站主要求，样式照宝库页那套搬过来）**

歌曲管理 / 开发者隔离区 / 鸣谢名单（👑 赞助者 + 🎮 Roblox ID 宝库）现在都是每页 100 条：

- 分页器长得跟宝库页一模一样：`« ‹ 1 2 3 › »` + 下面一行
  「第 1 / 3 页 · 每页 100 条 · 共 230 条」（人用「人」，条用「条」）；
  页数多的时候只列当前页附近 + 首/末页，**窄屏自动收起「首页 / 末页」**。
- **总条数不到一页就整个藏起来**（跟宝库页行为一致，不影响现在的短列表）。
- 翻页后会自动把列表滚回可视区顶部，不用自己找。
- 鸣谢那栏是按**人**分页的（类别标题跟着人走，翻页后会再报一次当前类别）；
  赞助者那栏把「底档 + 后台添加」两段合成一个列表翻页，小标题照常分段显示。

**实测（假数据，`.verify/serve-admin-mock.mjs` 造的）**

| 列表 | 数据量 | 分页 | 每页 DOM 条数 |
| --- | --- | --- | --- |
| 🎶 歌曲管理 | 230 条 | 3 页（100 / 100 / **30**） | 100 |
| ⛔ 开发者隔离区 | 130 条 | 2 页 | 100 |
| ❤️ → 👑 赞助者 | 122 人（底档 2 + D1 120） | 2 页 | 100 |
| ❤️ → 🎮 Roblox ID 宝库 | 205 人 | 3 页 | 100 |

翻页、页码高亮、统计卡数字（D1 歌曲数量 230 / 隔离区 130 / 赞助者 122 / 鸣谢 205）
全部正常，页面零报错；上面这些都在**真实浏览器**里点过一遍。

---

### 10）赞助者、鸣谢、热门、统计与图标

**① 赞助者**

- 名单 = **后台（D1）那一份 + 仓库底档 `data/sponsors.json`**，按名字去重、**同名以后台为准**，
  不会重复显示；D1 里空着时用底档兜底，页面不至于开天窗。
- 后台「❤️ 鸣谢名单 → 👑 赞助者」里就一份名单（它管得到的那些），每条都是「✏️ 编辑 / 🗑️ 删除」，
  **删除就是真删**（D1 里删掉，后台列表和鸣谢页同时消失），没有隐藏、没有「恢复」、没有多余的统计卡。
- 底档文件里那几位**不受后台管**（网页改不了仓库文件）：照常显示，要改要删跟 AI 说一声，改文件后推送。
- 统计只有一张「赞助者人数」，数的是后台那一份。

**② 鸣谢名单（🎮 Roblox ID 宝库）**

- 每条都能「**✏️ 编辑**」：复用「➕ 添加鸣谢」弹窗（标题变「✏️ 编辑鸣谢」、按钮变「💾 保存修改」、
  类别用自定义下拉回显），保存走 `/api/thanks` 的 `action: 'update'`；删除照旧。
- 上面的统计是**每个类别一张卡**（现在 3 张：🎬 ID公益UP主/作者 / 📋 歌单整理者 / 💬 反馈贡献者），
  按 D1 里实际的类别动态生成 —— 以后加 / 删类别会自动多一张、少一张。

**③ 「🔥 热门推荐」按「100 组」算**

- `/api/hot/list` 支持 `?limit=`（默认 100、上限 500），宝库页取 `limit=500`，
  **按歌名合并成组后取前 100 组**（`HOT_GROUP_LIMIT`）—— 是 100 组，不是 100 个 ID。
- 实测：热门视图显示「共 100 组 · 108 个 ID」（100 组对应 108 个 ID，同名多 ID 算一组）。

**④ 统计卡与图标**

- 统计卡偏小一号：数字 1.3rem、标签 0.74rem、内边距 12px、栅格间距 10px（卡片高约 67px）。
- 后台「数据统计」的图标是 **📈**（标签栏 + 各面板标题一致）；想换别的搜 `admin.html` 里的 `📈 数据`。

**⑤ 花费数字**：`js/common.js` 最上面的 `SITE_COST`（首页赞助入口右边那一块），
改 `amount` 时顺手把 `checkedAt` 改成核对当天的日期，`index.html` 里没脚本时的兜底也一起改。
**当前值：`¥351.67` / `2027-01-01`**（10-04 那天从 `¥141.51` → `¥151.36` → `¥153.54` 核了两次；10-05 又核了几次：`¥167.76` → `¥168.52` → `¥169.47` → `¥172.41` → `¥175.77`；10-07 核了两次：`¥180.04` → `¥182.03`；10-09 站主给了 `¥184.47`；10-17 站主给了 `¥206.60` →（同日再核一次）`¥207.83`；10-18 给了 `¥220.11`；10-25 前后是 `¥246.70`；10-31 给了 `¥270.96`；11-07 给了 `¥283.03`；11-14 站主给了 `¥301.32`；11-21 站主给了 `¥323.07`；12-12 站主先给 `¥341.89`，后更正为 `¥342.09`；2027-01-01 站主先给 `¥348.31`，后更正为 `¥351.67`）；它右边那块「收到赞助」不用手改，见下面第 11 节。

---

### 11）2026-10-04 这一轮改了什么（8 项，用户逐条点名）

1. **首页公告条**从 `main` 里**搬到导航栏正下方**，并改成**横向滚动**（走马灯）：
   `index.html` 里 `<nav>` 后面那条 `.site-announce`，动画 `announceMarquee`，
   悬停 / 键盘聚焦暂停，`prefers-reduced-motion` 下不滚（只留第一份）。
2. 首页赞赏块右边加了**「收到赞助」**：`js/common.js` 的 `fillSponsorTotal()`
   按 **D1（`👑 赞助者` 的 `platform`）+ 底档 `data/sponsors.json`（`amount`）** 现算，
   同名以 D1 为准；接口挂了保留 HTML 兜底，绝不显示半份数据的错数。
   **当晚又按用户要求把「截至 xxxx-xx-xx」抽出来，做成两笔账共用的一行**
   （`.hero-sponsor-stats` = 整块 → `.hero-sponsor-nums` 两个数字 + `.hero-sponsor-stats-date` 共用日期；
   桌面压在两个数字下面居中，手机上整块换行、两个数字并排、日期在下一行）。
3. 花费数字 **`¥141.51` → `¥151.36` →（当晚又核一次）`¥153.54` →（2026-10-05）`¥167.76` → `¥168.52` → `¥169.47` → `¥172.41` → `¥175.77` →（2026-10-07）`¥180.04` → `¥182.03` →（2026-10-09）`¥184.47` →（2026-10-17）`¥206.60` →（同日再核一次）`¥207.83` →（2026-10-18）`¥220.11`**
   （`js/common.js` 的 `SITE_COST.amount` + `index.html` 的兜底；`checkedAt` 现在是 `2026-10-17`）。
4. **分享本站**：`js/common.js` 里新增 `buildShareModal()` / `openShareModal()` /
   `initShareTriggers()`（事件委托 `[data-invite]`），样式在 `css/style.css` 的
   「分享本站弹窗」段。零依赖、不联网：复制走 `copyText()`，手机上还能调 `navigator.share`。
   弹窗里四个按钮：**复制文案 + 链接 / 只复制文案 / 只复制链接 / 系统分享**——
   「只复制文案」是当晚按用户要求补的，复制的是 `SHARE_TEXT`（纯推荐语、不带网址）。
   **同一晚站主又提了几条**：① 「分享入口只有主页有」→ 于是 `index / feedback / thanks /
   roblox_music` 的**页脚都加了「🔗 分享本站」**（`.footer .zb-invite-link`）；
   ② 分享按钮颜色要「贴主题 + 护眼」→ 新加 `.zb-invite`（暖金：浅色淡金底 + 深金棕字
   ≈5.4:1，深色暖褐底 + 浅金字 ≈9.5:1），首页 hero 那颗换成了它；
   ③ **接着站主又改主意：宝库页不要分享**（「只删除分享，另外 2 个留着」＋
   「我只让你删除 Roblox ID 宝库的」）→ `roblox_music.html` 工具栏第三组「分享」整组删掉、
   页脚那个分享入口也撤掉，这一页回到「只有浏览 / 管理两组按钮 + 左下角返回首页」，
   **首页 / 反馈 / 鸣谢 三页的分享入口一个没动**。同时按站主要求**删掉了首页 hero 里的
   「💬 提个意见」按钮**——反馈入口还有导航栏的「💬 反馈」和页脚的「意见反馈」两处，不影响。
   ④ 紧接着站主又说「把所有页脚下面的如首页等内容都删除了」→ `index / feedback / thanks`
   三个页脚的导航链接（首页 / 意见反馈 / ID 宝库 / ❤️ 鸣谢）**全部删掉**，全站页脚统一只剩
   版权行；`roblox_music` 的页脚本就更没有链接，于是四页页脚口径完全一致
   （**分享入口保留** —— 站主明确说过分享按钮不要删；页脚那三个分享入口也因此在）。
   ⑤ 站主反馈「手机端有分享按钮、**电脑端没有**」，同一份 HTML/CSS/JS 在手机与无头浏览器
   （1366 / 1920 两种宽度）实测都能看到、也能点开，所以判断是**电脑上的广告拦截插件**
   把 class 里带 `share` 的元素整块隐藏了（中文拦截列表里这类规则很常见）。
   于是把分享相关的 **class / id / 属性全部改名为不含 share 的中性名字**：
   `btn-share → zb-invite`、`share-link → zb-invite-link`、
   `shareModal → inviteModal`、`shareText/shareCopy*/shareClose → invite*`、
   `data-share → data-invite`；**JS 仍然兼容老的 `[data-share]`**，老缓存页面照样能点开弹窗。
   行为、颜色、文案一点没变，只是不再撞拦截规则。
   ⑥ 最后站主又下了一条：「**任何页面的页脚都不要有分享链接**」→ 于是把 `index / feedback /
   thanks` 三个页脚的分享入口也删掉，四个页面的页脚现在**统一只剩版权行**。
   分享功能本身没删，**入口只剩首页 hero 那颗**（站主明确说过那颗不要删）。
5. **反馈的称呼 / 描述改成选填**，但**选「Roblox ID 宝库」（卡片1）时称呼必填**：
   `feedback.html`（标记 `.field-flag` + 提交前校验）和 `functions/api/feedback.js`
   （服务端再兜一道）都改了。称呼为空的反馈在后台显示成「（未填称呼）」，
   加入鸣谢时会兜成「匿名用户」。
6. ~~**鸣谢类别可以自定义**~~ —— **2026-10-05 已按站主要求删除**（原实现：`admin.html`
   下拉里的「✏️ 自定义类别…」+ 输入框 `#addThanksCustomCat`，`js/admin.js` 里
   `currentThanksCategory()` 取自定义输入，保存时给玩家感谢栏的类别补 `🙏 ` 前缀）。
   现在类别只能从「固定项 + D1 里已有的类别」里选，`syncThanksCategoryOptions()`
   照旧把 D1 里出现过的类别补进下拉（这是历史数据仍然选得到的原因）；
   下拉保留可滚动（`overflow-y: auto`），类别多了也点得到。
   历史实现见 `git show 4e559d0 -- admin.html js/admin.js`。
7. **隔离区加了「💬 去反馈」**（`roblox_music.html` 的 `.quarantine-footer`），
   跳 `feedback.html?type=card1&upload=1`，反馈页会预选类型、隔离区非空时顺手钩上上传。
8. **宝库页取消导航栏**：`<nav class="navbar">` 和页脚那排链接都删了，
   只在**左下角**留一个常驻的「🏠 返回首页」（`.back-home-fab`，`position: fixed`，
   `z-index: 950` 压在弹窗之下）；深色模式开关改挂到页头的 `[data-theme-slot]`，
   反馈入口挪进隔离区弹窗（见第 7 条）。**这一页也没有分享入口**（工具栏那组和页脚那个
   后来都按站主要求撤了，见第 4 条③），工具栏只剩「浏览」「管理」两组。

### 12）2026-10-07 这一轮改了什么（站主一次列了 8 件事）

> 站主原话：「以下任务实现后，做好适配。并且如果完成了这个任务，但是整个网站没有与之适配的
> 功能也加上（完成任务为主，思考是必须的，请添加记忆：不要过度思考）」，随后又补了一句
> 「任务完成后，我需要所有修改过地方的更新弹窗」。**这一轮动了 3 个页面 + 6 个接口 + 1 次迁移。**

1. **删掉鸣谢里的「💬 反馈贡献者」**（站主：「包括跟它有关的 D1 和文件等」）：
   `data/thanks.json` 里那一整块删掉、`admin.html` 类别下拉里那一项删掉，
   `thanks.html` 再加一道 `REMOVED_CATEGORY` **过滤**（D1 里那几行即使还没清也**不显示**）；
   D1 里的数据用 `migrations.sql` 第 3 组的 `DELETE FROM thanks WHERE category = '💬 反馈贡献者';` 清。
   ⚠️ 顺手删掉的还有反馈功能早就留下的 `page_updates` 里那行死数据（同一条 SQL 里）。
2. **宝库页「📋 复制全部」→「✏️ 信息出错」**（站主：「让玩家修改信息，然后点击『确定上报』
   然后上报到后台」「按钮颜色要区分开，但是要护眼」）：按钮在每首歌的右上角（`.btn-info-error`），
   点开 `#infoErrorModal`：**歌名 / 分类按当前值预填**（玩家在原文上改）、可选写一句说明，
   点「✅ 确定上报」→ `POST /api/invalid/report` 带 `type:'info'`，落到后台待处理。
   颜色用**琥珀色**（浅色 `#a97a2f` / 深色 `#e8b866` + 淡琥珀底），跟柔红的「🚫 无效处理」、
   中性的「📋 复制」都能一眼分开，也不刺眼（`.group-actions .btn-info-error`）。
   ⚠️ **「复制全部」这个功能随之取消**（站主要求「改成」，不是「再加一个」）；要整组复制
   可以逐个点「📋 复制」，想恢复整组复制就说一声。
3. **「📋 我上报的」→「📌 问题上报」，里面分两类**：`#myReportsModal` 里加了
   `#myRepTypeTabs`（`🚫 无效ID（N）` / `✏️ 信息出错（N）`），数据还是 `GET /api/invalid/mine`，
   接口多回了 `type` 与 `note`；「信息出错」那一类多一列「你写的说明」。
   撤回按钮统一叫「↩️ 撤回」/「↩️ 全部撤回（N）」（只撤当前这一类里后台待处理的那些）。
   ⚠️ 同一个人对**同一个 ID** 只会留一条上报：先报无效、后又点了「信息出错」，
   后台那条会按**最近一次**刷新类型（唯一键是 `(music_id, reporter)`，见 `report.js` 的说明）。
4. **旁边加「➕ 添加歌曲ID」**（站主：「让玩家把自己得到的歌曲ID上报上来，然后后台可以控制，
   这个放在 D1歌曲管理里面」）：`#submitSongModal` 填歌名 / 分类（选填）/ ID（一行一个，最多 20 个），
   `POST /api/songs/submit` → 落到 **D1 新表 `song_submissions`（待审核）**，
   **不直接进宝库**；后台「🎶 D1歌曲管理 → 📥 玩家投稿」里点「✅ 通过（加进 D1）」才写进
   `songs_extra`（那时宝库搜得到），点「🗑️ 不要」就丢掉。接口：`GET /api/songs/submissions`
   （按 ID 聚合的待审列表）+ `POST` 同地址 `{action:'approve'|'delete', ids}`。
5. **「🎶 歌曲管理」→「🎶 D1歌曲管理」**（子标签 + 面板标题一起改；面板 id 还是 `card1-songs`）。
6. **「🙈 已忽略」整段下线**（站主：「其实没必要，没有问题的上报的 ID 直接删除后台记录就行，
   Roblox ID 宝库里面谁将它上报了，谁的上报区里面就没有这个 ID 了，并且搜索这个歌曲仍然能在
   Roblox 搜索到」）：`admin.html` 那一段（含搜索框 / 分页 / 「🧹 清空已忽略」）删掉，
   后台只剩「🚫 待处理上报 / ✅ 已下架」两段；待处理每行多一颗 **「🗑️ 删除记录」**
   （批量那颗也从「🙈 批量忽略」改成「🗑️ 批量删除记录」），走
   `POST /api/invalid/handle {action:'delete-records'}` = **真删 `invalid_reports` 里那几条**：
   删完上报者自己的「📌 问题上报」里自然就没有这个 ID 了（同一张表），
   而 `quarantine_admin` / `songs_extra` **一概不碰** —— 歌还在，宝库照样搜得到。
   接口里原来的 `ignore` / `clear-ignored` 两个动作一起删掉；统计卡「已忽略」换成「其中信息出错」。
   D1 里的历史 `ignored` 行由迁移脚本那句 `DELETE FROM invalid_reports WHERE status = 'ignored';` 清。
7. **三个页面各弹一次更新弹窗**（站主：「我需要所有修改过地方的更新弹窗」）：
   `data/updates.json` 的 `index` → `V2.2.2`（天青 · 体验优化）、`roblox` → `V2.1.0`（紫罗兰 · 重大更新）、
   新增 `thanks` → `V1.1.0`（苔绿 · 修复更新）。文案只写访客能察觉到的变化，
   后台相关的一个字都没提（符合这个文件顶部那条硬规矩）。
   ⚠️ 站主没给成稿，这三段是**用他列的需求条目拼的**；要换成他自己的原话，改 `updates.json` 即可
   （`_说明` 里写着怎么改、主题色怎么选）。
8. **D1 迁移**（`migrations.sql` 第 3 组 + 第 4 组，站主要在 D1 Console 里跑一次）：
   ```sql
   ALTER TABLE invalid_reports ADD COLUMN type TEXT NOT NULL DEFAULT 'invalid';
   ALTER TABLE invalid_reports ADD COLUMN note TEXT;
   CREATE TABLE IF NOT EXISTS song_submissions ( ... );
   CREATE UNIQUE INDEX IF NOT EXISTS idx_song_sub_unique ON song_submissions(music_id, reporter);
   CREATE INDEX IF NOT EXISTS idx_song_sub_status ON song_submissions(status, music_id);
   DELETE FROM invalid_reports WHERE status = 'ignored';
   DELETE FROM thanks WHERE category = '💬 反馈贡献者';
   DELETE FROM page_updates WHERE page_key = 'feedback';

   CREATE TABLE IF NOT EXISTS report_notices ( ... );   -- 第 4 组：上报结果通知
   CREATE INDEX IF NOT EXISTS idx_notice_reporter ON report_notices(reporter, seen);
   ```
   `ALTER TABLE ... ADD COLUMN` 只能成功一次，第二遍会报 `duplicate column name` ——
   报这个错就跳过那两句，继续跑后面的（`CREATE` / `DELETE` 都可重复执行）。
   **代码在迁移之前也不会崩**：`type` 缺列时 `report.js` 会自动退回旧的 4 列写法
   （上报照旧进后台，只是少了类型与说明），`/api/notices/mine` 查不到表时当作「没有通知」。
   但**「添加歌曲ID」投稿必须有 `song_submissions` 表**，所以第 3 组最好尽快跑。
9. **更新弹窗大标题「再长也一行」**（站主：「4 个字很好看，大于 4 个字就换行，就变得很难看」）：
   `js/common.js` 的 `fitUpdateTitle()` —— **先上屏、再用 Range 量文字真实宽度、再缩**：
   ① 只收字距 5px→1px；② 还不够再收字号 30px→16px；③ 都到下限才允许折行并用
   `text-wrap: balance` 让两行接近。预算宽度 = `css/update-modal.css` 里 `.left-block` 的
   `max-width: 420px`（原来左块是 `flex: 0 1 auto` 会被挤到 ~110px，所以连 4 个字都折行 —— 那才是病根）。
   实测：4/6/8/12 字全程 30px + 5px 一行；17 字自动缩到 24px + 1px 仍是一行。
   ⚠️ 两个坑写在这儿免得再踩：① 量尺必须放在 `fitCanvas()` 里（canvas 宽度是那一步才定下来的）；
   ② Chrome 里 `white-space` 是**简写**（含 text-wrap-mode），`el.style.textWrap = ''` 会把
   `whiteSpace = 'nowrap'` 一起清掉 —— 顺序必须是「先清 text-wrap、最后设 white-space」。
10. **「✏️ 信息出错管理」独立子面板**（站主：「卡片管理，Roblox ID 宝库中加一个信息出错管理」）：
    第二级子标签从 2 个变 3 个（`card1-songs` / `card1-invalid` / `card1-info`）。
    它跟「🚫 无效音乐ID管理」共用 `/api/invalid/list` 那份缓存，前端按 `infoCount > 0` 分栏：
    信息出错的条目只在**新面板**里出现（每行带玩家改好的歌名/分类 + 说明 + 操作），
    无效那一栏只放无效上报；统计卡也跟着分开（无效面板 3 张、信息出错面板 2 张）。
11. **「📥 玩家投稿」改成并列子标签**（站主：「不要放在最下面，跟『待处理上报』和『已下架』一样并列」）：
    `#card1-songs` 里加了 `#songSegTabs`（`🎶 歌曲列表` / `📥 玩家投稿`），两块是**同级** `.subpanel`
    （`#songs-list` / `#songs-submissions`），不再一个套在另一个下面。
12. **「以无效为主」**（站主：「如果他点了无效，就不能修改信息」）：
    · 访客端：这一组只要报过无效，`✏️ 信息出错` 按钮就置灰（`.blocked` + `aria-disabled`），
      点了不开弹窗，只提示并把「📌 问题上报」打开到「🚫 无效ID」那一栏；撤回后自动恢复可点
      （`groupHasInvalidReport()` / `syncInfoErrorBtn()`，上报与撤回两条路都会同步）。
    · 服务端：`report.js` 先查这个身份在这个 ID 上是否已有 `type='invalid'` 的待处理记录，
      是则**整条跳过**并回 `blocked:N`，前端据此如实提示。
13. **站长下架 / 删记录 → 上报的人收到我们自己的弹窗**（站主：「上报的人都会收到弹窗提示，
    弹窗是我们自己的」）：新表 `report_notices`（第 4 组迁移）；
    `invalid/handle.js` 在 `remove` 时写 `kind='removed'`、在 `delete-records` 时写 `kind='deleted'`
    ——⚠️ 删记录那条链是**先写通知、再删上报记录**（记录删了就查不到 reporter 了）；
    访客端 `js/common.js` 的 `checkReportNotices()` 在每个页面打开 1.2 秒后查一次
    （`GET /api/notices/mine?reporter=`，同一标签页用 sessionStorage 只查一次），
    有未读就弹 `.modal` 那套**自己的弹窗**（最多列 5 条），点「我知道了」→ `POST` 标已读。
    接口挂了 / 没跑迁移 → 静默跳过，绝不弹错误框打扰访客。
14. **按钮胶囊**（站主：「提交投稿的按钮样式不好看，不是胶囊的」）：
    `.btn-info-confirm`（「✅ 确定上报 / 提交投稿」共用）补上 `border-radius: var(--radius-pill)`
    + 对齐其它弹窗按钮的内边距，跟「关闭」那颗圆角一致（实测都是 50px）。

**这一轮的验收**：`.verify/lead-round1007-check.mjs`（42 项）+ `.verify/lead-round1007b-check.mjs`（34 项）
+ `.verify/lead-update-title-check.mjs`（11 项，4/6/8/12/17 字 + 手机档 + 截图）
都是真浏览器 + 真请求体；连同 10 个既有用例一起跑，**合计 314 项全绿**。
此外花费数字 **`¥182.03` → `¥184.47`**，核对日期改成 **`2026-10-09`**
（`js/common.js` 的 `SITE_COST.amount` + `index.html` 兜底 + 这个 README 第 11 节那条流水）。
> 2026-10-17 站主再次核对：**`¥184.47` → `¥206.60` →（同日再核一次）`¥207.83`**，核对日期 `2026-10-17`；
> **2026-10-18 站主再核：`¥207.83` → `¥220.11`，核对日期 `2026-10-18`**
> （改的还是那三处：`js/common.js` 的 `SITE_COST.amount` / `checkedAt`、
> `index.html` 里 `data-site-cost` 与 `data-site-cost-date` 的兜底、以及本 README 第 11 节的流水）。

---

### 13）2026-10-17 这一轮改了什么（问题 1 条 + 任务 4 条）

站主一次列了 1 个问题 + 4 件事，逐条对应如下。

**①【问题】信息出错的上报，后台该提示「修改信息」，不是「加入隔离区」**

站主原话：「使用信息出错后，在后台提示的是是否加入隔离区而不是修改信息」。
原来「✏️ 信息出错管理」每行只有两颗按钮（`🚫 确认无效并下架` / `🗑️ 删记录（处理完）`）
—— 玩家报的是「歌名 / 分类不对」，后台却只问要不要下架，等于没回答玩家。

- 前台：`roblox_music.html` 的那颗按钮**本来就叫**「✏️ 信息出错」，弹窗也预填了歌名 / 分类
  （2026-10-07 就是这样），这部分没变，是后台缺那一环。
- 后台（本次新增）：`renderInvalidInfo()` 每行**第一颗**按钮改成 `✏️ 修改信息`
  （`data-id/name/category/note`），点开 `#infoEditModal` 弹窗预填玩家改好的值，
  点「✅ 保存并生效」→ `POST /api/songs/add`（本来就是 upsert：同 ID 只更新歌名 / 分类）
  → 再 `handleInvalidAction(id, 'delete-records')` 把这条上报标记处理完并通知上报者
  （见 `js/admin.js` 的 `openInfoEditModal()` / `handleInfoEdit()`）。
- ⚠️ 一个必须说清的边界：保存只写 **D1 的 `songs_extra`**。宝库里 4700+ 首主数据在
  静态文件 `data/roblox_music.json` 里，网页端改不了它 —— 所以弹窗里明确写了这一点，
  真要改主数据那份得用后台「📤 导出」+ 桌面上的合并工具。
- 面板说明也改了：从「改完信息点『🗑️ 删记录』」改成
  「点『✏️ 修改信息』直接改好保存（**这是主操作**）；这个 ID 要是根本没声音，再用『🚫 确认无效并下架』」。

**②【任务】游客添加歌曲时，类型可以继续选择（如「中文流行」）**

`roblox_music.html` 的「➕ 添加歌曲ID」弹窗原来分类是**纯手打**输入框
（写错字就没了，不写就变「未分类」）。现在改成 `<select>` 下拉：

- 默认项 = `🧩 玩家提供（不确定就选这个）`；
- 其余 = 站内 14 个分类（`CATEGORY_WHITELIST`）+ 宝库数据里出现过的自定义分类，
  顺序稳定（写死白名单在前），每次 `openSubmitSong()` 时由 `fillSubmitCategories()` 重建，
  所以数据是异步加载回来也不会漏；
- 最后一项 `✍️ 其它（自己写）` → 变出 `#submitSongCategoryCustom` 手写框
  （`syncSubmitCategoryCustom()`，监听挂在表单容器上，重建下拉也不会失效）。

**③【任务】认不出类型就默认【玩家提供】，而不是「未完成」**

「未完成」在代码里其实不存在，站主指的应该是数据里的 `未分类`（以及兜底留空）。
本次统一成一个字面量 **`🧩 玩家提供`**，五处一起改（注释里互相点名，改一处要全改）：

| 位置 | 作用 |
| --- | --- |
| `functions/api/songs/submit.js` | 玩家投稿：空 / `未分类` / `未完成` → 玩家提供 |
| `functions/api/songs/submissions.js` | 后台「✅ 通过」投稿时再归一一次（老数据也不会漏） |
| `functions/api/songs/add.js` | 后台加歌 / 修改信息保存的最后一道兜底 |
| `functions/api/songs/list.js` | D1 列表接口的空分类兜底 |
| `admin.html` 的 `guessCategory()` | 「➕ 添加歌曲」智能分类**最后一档**兜底（原来 `未分类`） |
| `roblox_music.html` / `js/admin.js` | 前端合并数据与展示时的兜底（`normalizeSongCategory()`） |

> 注意：`/api/invalid/list`、`/api/quarantine/list` 里的 `未分类` **没动** ——
> 那是「这条上报没填分类」，跟歌曲分类不是一回事。

**④【任务】试听发现 404 就认定 ID 无效（新增体检功能）**

站主原话：「无效ID太多了，如果点击试听后，页面显示404的话，我们就认为这个 ID 无效，
请做出相关功能（玩家想要试听，需要加速器）」。

- **为什么必须走服务端**：宝库页试听跳的是 `create.roblox.com/store/asset/<id>`，
  那是 Next.js 单页应用 —— **任何 ID 都返回 200**（2026-10-17 实测：有效 ID、不存在的 ID、
  `id=0`、`id=zzzzzzzz`，HEAD 全是 200），所以「页面显示 404」在浏览器里读不到。
  真正能区分的是 `GET https://economy.roblox.com/v2/assets/<id>/details`：
  存在 → 200、不存在 → 404、格式离谱 → 400、问太快 → 429（实测对照：下架名单里多为 404、
  在架的多为 200）。而这个接口**没有 CORS 头**，浏览器读不到状态码 → 只能服务端代查。
- 新增 `functions/api/invalid/verify.js`：`GET ?id=` 单条 / `?ids=` 批量（≤20），
  同源校验 + 单 IP 10 分钟 120 次限速，返回 `{id, status, name}`，
  `status ∈ valid / invalid / unknown`。
- **安全边界（刻意留的）**：只有 Roblox **明确回 404** 才算 `invalid`；
  连不上 / 超时 / 429 / 403 / 400 / 5xx 一律 `unknown`。
  这样「没挂加速器、服务端连不上 Roblox」永远不会把一首好歌判成无效。
- 前台（`roblox_music.html`）：点「🔗 试听」**照旧立刻打开**（不让访客等网络），
  同时 `verifyPreview()` 在后台体检一次；判为无效就弹窗说明
  「ID 在 Roblox 官方那边打开是 404」，并给一颗「✏️ 上报这个无效 ID」→
  直接打开信息出错弹窗（ID / 歌名 / 说明都填好）。结果按会话缓存，**但 `unknown` 不缓存**
  （挂了加速器再点能重新查）。
- 后台：新增「🔍 批量体检无效 ID」按钮 —— **只体检「🚫 待处理上报」这一栏里的那些上报**。
  ⚠️ 这条被站主纠正过**两次**，两处都记在这，别再犯：
  1. **栏位放错**：我一开始把它放进了「✅ 已下架」那一栏。站主：「它是待审核那边的」。
     现在在「🚫 待处理上报」栏（`#invalid-pending .invalid-bar` 末尾）。
  2. **范围做宽了**：我第一版做成「整库体检」（读 D1 歌曲 + 主数据 `data/roblox_music.json` 的所有 ID）。
     站主原话：「**批量体检无效 ID，是让你检测待处理上报中的，与其它任何地方的都无关**」。
     现在只读 `invalidPendingCache`（列表本身那份缓存），**不发任何额外请求**；
     并且口径与 `renderInvalidPending()` 完全一致 —— 那一栏只画 `invalidCount > 0` 的行，
     所以纯「信息出错」的上报（在另一个子面板里）不会被查。
  3. **排版**：按钮最初带 `margin-left: auto`，而左边那句「已选 N 条」是 `margin-right: auto`，
     flex 里**两个 auto 平分空白** → 体检按钮被甩到最右、与批量按钮之间一大段空档（站主截图指出）。
     ⚠️ 我第一次的修法是错的：「已选 N 条」改成 `flex: 1 0 100%` 独占一行 —— 空档确实没了，
     但把界面改成了站主不认识的样子。站主随即要求「**已选 0 条和下面的几个按钮放到同一行，跟之前一样**」。
     终版：`.invalid-bar-info` 恢复原来的 `margin-right: auto`（同一行、按钮排靠右），
     **体检按钮一律不写 `margin-left: auto`** —— 这才是根因所在（不是「独占一行」）。
     验收脚本现在断言「已选 N 条与按钮 top 差 ≤ 3px」（同一行）且相邻按钮空档 < 40px（实测 8px）。
  - 验收脚本盯着上面三条：栏位（`panelId === 'invalid-pending'`）、
    范围（体检请求里只许出现待处理栏里的 ID、不许出现已下架/主数据的 ID）、
    排版（三颗按钮同一行且最大空档 < 40px），任何一条被改坏当场报红。
  （`js/admin.js` 的 `scanSongsValidity()`）——把 D1 歌曲 + 主数据的 ID 按 20 个一批送检，
  **只列出明确 404 的**，先给站长看统计（存在 / 不存在 / 查不出三档）再确认，
  确认后走已有的 `handleInvalidAction(ids, 'remove')` 一键下架（可随时恢复上架）。
  单次上限 500 个 ID、必须人工触发（不做定时体检），理由：整库体检是 25 次 Functions 调用。

**⑤【任务】游客添加的歌曲 ID 必须是正经 ID，捣乱的弹窗警告**

- 规则：**9~20 位纯数字**（`/^\d{9,20}$/`）。依据：真实 Roblox 音频 ID 全是纯数字，
  且 `data/roblox_music.json` 里 4799 条实测最短 9 位、最长 15 位。
  于是 `abc` / `zzz` / `1234` / `1.23` / 负数 / 21 位以上全被拒。
- 前端（`submitSongIds()`）：先弹窗警告，文案是站主指定的：
  > 我们十分希望你只是好奇，而不是真的想加入这种歌曲 ID。

  默认按钮「我明白了，去改」（中止提交），另一颗「仍要提交」才放行（后台审核拦得住）；
  服务端同时把 `submit.js` 的 `ID_PATTERN` 收紧成同一个正则，
  所以**就算前端被绕过，脏 ID 也进不了 `song_submissions`**。
- 边界：这次收紧只影响**新的投稿**；`songs_extra` 里已有的行、以及宝库主数据都不动
  （否则等于替站主删数据）。

### 14）2026-10-17 第二轮（站主当天追加的 4 件事）

**① 问题：「🔍 批量体检无效 ID」放错栏了（站主指出）**
这颗按钮当天被我放进了「✅ 已下架」那一栏。站主指出：**它是待审核那边的**。
改到「🚫 待处理上报」那一栏（`#invalid-pending .invalid-bar` 最右）；
已下架名单是处理过的结果，不需要再体检。验收脚本里加了「按钮在哪一栏」的断言，防止再挪错。

**②【任务】无效反馈：自己报的 ID 要能看到「有没有过审核」**
原来后台点「🗑️ 删记录（处理完）」是**真删行**（`DELETE FROM invalid_reports`），
删完上报者就什么都查不到了 —— 这正是站主说的「报完不知道过没过审」。
做法：**改成软删**，状态标成 `noted`（已审核·无需处理），行留在表里：

| 谁 | 看到什么 |
| --- | --- |
| 后台「待处理 / 累计上报」 | 只查 `status='pending'`，标了 `noted` 就自动消失 —— 站主体验跟以前一样 |
| 上报者「📌 我上报的」 | 「✅ 已审核 · 10-17 09:20」（带**审核时间**），并且**不给撤回按钮** |

- 状态一共四种，都由 `GET /api/invalid/mine` 回：`pending` 待处理 / `removed` 已审核·已下架 /
  `noted` 已审核 / `ignored` 历史遗留（也按「已审核」显示，不再藏起来）。
- `mine.js` 新增回 `updatedAt`（审核时间）；前端 `auditStatusText()` 把它拼进状态标签。
- 因为行不再删，通知链也顺手修了个真 bug：给「本来就已下架」的 ID 重复写通知 ——
  现在通知只发给 `status='pending'` 的行（也就是这次真正被处理的那几个）。
- **不需要跑迁移**：`noted` 只是 `status` 这个 TEXT 列的一个新取值。老数据照样读。
- ⚠️ 代价（说清楚）：`invalid_reports` 表会**一直增长**（以前处理完就删行）。量级很小，
  但如果哪天想清历史，删 `status='noted'` 且很久以前的那些行即可 —— 那样上报者也就看不到更早的记录了。

**③ 后台按钮文案：我改错两次，最后按站主定的名字收口**
做 ② 的时候我**没被要求**就顺手把 `🗑️ 删除记录` 改成 `✅ 标记已审核`（6 处），
理由是「行为已经不是删了」。站主指出那属于他自己定的文案、不该动 → 我全部还原。
随后站主给了**终版命名**：这颗按钮叫 **`❌ 无效反馈`**，并给了准确含义 ——

> **「无效反馈」指的是「这条反馈本身是无效的」：ID 其实是对的，用户瞎报。**
> 不是删歌、也不是下架。

最终状态（两栏都改）：

| 位置 | 文案 |
| --- | --- |
| 「🚫 待处理上报」每行 | `🚫 确认无效并下架` + **`❌ 无效反馈`**（title：这条上报不作数，ID 其实是对的） |
| 「✏️ 信息出错管理」每行 | `✏️ 修改信息` + `🚫 确认无效并下架` + **`❌ 无效反馈`** |
| 确认框标题 | 「无效反馈（这条上报不作数）」，正文第一句就写明「ID / 信息其实是对的，是用户报错了」 |
| 完成提示 | 「❌ 已标记 N 条为『无效反馈』（ID 保留）」 |
| 面板说明 | 「确认无效就下架；是用户瞎报的就点『❌ 无效反馈』」 |

- **`🗑️ 批量删除记录` 整颗按钮已删**（站主要求）：DOM + CSS + JS 绑定一起清掉；
  单条处理不受影响。`confirmInvalidDelete()` / `pickedInvalidIds()` **保留** ——
  前者还被信息出错栏每行的「❌ 无效反馈」用着，后者还被全选/取消全选用着。
- 行为仍是**软删**（行留着、状态 `noted`），所以上报者那边看得到「✅ 已审核 + 处理时间」
  （这是 ② 的需求）；后台这一栏看到的仍是「这条从待处理里消失」。
- 元素 id 一直没动：`btn-invalid-delete`（`invalidBatchIgnore` 已随按钮一起删）。

**④【任务】更新弹窗**（站主明确要求「最后写更新弹窗」；同日又要求「包括上个弹窗的内容，整合起来」）
只弹**宝库页**（`roblox` 键）：`V2.2.1 → V2.2.2`、`theme-blue`（= 体验优化，按老规矩自己判）、
徽标 `库`、标题《上报能查到审核结果了》（站主选定）。
**整合了一次**：当天先发的是 `V2.2.0 → V2.2.1`，随后站主要求把这一整轮的改动合成一份，
于是键与弹窗内版本一起升到 `V2.2.2`（文件 version 与弹窗里那行「→ 新版本」必须永远对齐）。
正文四条只写**访客能察觉**的变化，后台那些（体检按钮挪栏/收窄范围、按钮改名「无效反馈」、
删掉批量按钮、工具栏空档）**一律不写**——这是 `updates.json` 文件头里的硬规矩。
`.verify/check-updates-20261017.mjs` 会把 BOM / 内层 JSON / 版本对齐 / 主题色 / 空行一起查（42 项）。

**⑤【任务】分类只能选、不能再写；两个弹窗都能写描述**（站主：「选择类型不能有其它，
信息出错的分类也是选择，也没有其它（自己写的），但是这 2 个功能都可以描述」）

- 「➕ 添加歌曲ID」：下拉里 **删掉「✍️ 其它（自己写）」** 与它那个手写输入框；
  下拉来源改成**只认白名单**（14 个站内分类 + `Phonk/DJ` + `🧩 玩家提供`），
  **不再从 `songDatabase` 里捞分类** —— 否则「英文歌」这种临时叫法会被带进选项。
- 新增「说明（选填）」textarea（`#submitSongNote`，≤300 字）→ `POST /api/songs/submit` 带 `note`
  → 存 `song_submissions.note` → 后台「📥 玩家投稿」每行显示「💬 玩家说明」。
  ⚠️ **不跑迁移也不会坏**：`submit.js` 先 `SELECT note ... LIMIT 1` 探列，
  没有就自动退回 4 列写法（D1 是 **prepare() 阶段**就报列不存在，靠 batch 的 try/catch 抓不到，实测踩过）。
  真要让描述落库，去 D1 Console 执行 `migrations.sql` 第 5 组那一句 `ALTER TABLE song_submissions ADD COLUMN note TEXT;`
  （重复执行报 `duplicate column name: note` 属正常）。
- 「✏️ 信息出错」：`正确的分类` 从自由输入框改成 **下拉**（`fillInfoErrCategories()`），
  同样没有「其它」；第一项是「（不确定就留空）」，预填值不在名单里会临时补一项显示原分类。
  原有的「说明（选填）」保留 —— 这就是「两个功能都能描述」。

**⑥【任务】数据合并（站主给的 5 份后台导出）+ 「英文歌」清零**

- 宝库 `data/roblox_music.json`：**4799 → 4804**，只追加导出里仓库没有的 5 个 ID；
- **未分类 → 🧩 玩家提供**（站主：「未分类的 ID 弄成玩家提供」）：老行 3 条 + 新行 4 条；
- `streetcat 106089873864442` 的 `英文歌` → **英文热门**（站主：「不要出现『英文歌』这种分类」），
  全库复查后**没有任何不在白名单里的分类**；
- 已下架 `data/admin_quarantine.json`：**174 → 228**，只追加新 ID；
- `sponsors` / `thanks` 的导出与仓库**逐项一致** → 不动；
- `thanks-players`（💡 网站创新家：Тишина、臭老鸭）只在 D1（站主已在后台加好），
  `data/thanks.json` 页面不读，无需同步。

**⑦【任务】花费数字更新**：站主给了 `¥206.60`（核对日期 `2026-10-17`）
改的还是那三处：`js/common.js` 的 `SITE_COST.amount` / `checkedAt`、
`index.html` 里 `data-site-cost` 与 `data-site-cost-date` 的兜底、本 README 第 11 节的流水。
这个数字**只有首页 hero 赞助入口右边那一处**显示，其它页面不写。

### 15）2026-10-17 第三轮：体检判据重做 + 上报列表重排 + 30 分钟规则

**①【重要】体检判据被站主的一对反例推翻，整个重做**

站主给了两个真实页面作对照：

- 无效：`create.roblox.com/store/asset/78707318606182`
- 正常：`create.roblox.com/store/asset/73387934873699`

**两个页面的服务端 HTML 完全一样**（都是 200 / 9734 字节，Next.js 单页应用），差异只在浏览器渲染后出现。
于是把 4 个接口在这两个 ID 上都测了一遍：

| 接口 | 无效 ID | 正常 ID |
| --- | --- | --- |
| `economy/v2/assets/<id>/details` | **200（说"存在"）** | 200 |
| `apis.roblox.com/toolbox-service/v1/items/details` | 404 | 200 |
| `assetdelivery/v1/asset/?id=`（完整） | 403 | 200 |
| `assetdelivery`（`Range: bytes=0-0`） | **403** | **206** |
| `thumbnails` 的 `state` | Blocked | Completed |

**旧判据的致命漏洞**：`economy ... /details` 对「**已下架 / 未通过审核**」的音频**仍然回 200**，
所以只认 404 的体检会把「页面明明打不开」的 ID 全部放过 —— 这正是站主说的「无效 ID 太多」的主因。

**新判据**：用 `assetdelivery` + `Range: bytes=0-0`（只要第 1 个字节，不下载几 MB 音频）：

| 返回码 | 判定 | 依据 |
| --- | --- | --- |
| 200 / 206 | **valid** | 真能取到音频字节（铁证） |
| 403 | **invalid** | 资产存在但拒绝访问（下架 / 未授权）← 站主说的就是这类 |
| 404 | **invalid** | 资源不存在 |
| 401 | **unknown** | 需要认证，不能判死（抽样里 2 条**在架的好歌**也是 401） |

**抽样验证（改判据前先测，避免误杀）**：
在架 20 条 → 12 条 200/206、4 条 404、2 条 403、2 条 401；
已下架 10 条 → 6 条 404、4 条 403；
另有 1 条在架 ID 是 200/200/200 但缩略图 Blocked（图片审核问题、音频能播）→ 所以**不掺 thumbnails 状态**。

**回归固化**：`.verify/verify-invalid-20261017.mjs` 里加了站主这对反例的断言
（`78707318606182` 必须判 invalid、`73387934873699` 必须判 valid）。

**②【任务】上报列表格式 = 歌名 + 时间 + 状态 + 操作**

原来「📌 我上报的」是 6 列表格（歌名/ID/时间/说明/状态/操作），手机上根本放不下。
改成**卡片行**（`.myrep-list` / `.myrep-row`）：

- 第一行：歌名（`text-overflow: ellipsis` + `title` 悬停看全名）+ 状态
- 第二行：ID + 时间 + 操作按钮
- 第三行：玩家自己写的说明（有才显示，同样省略号）

**③【任务】状态文案与 30 分钟规则**

| 后台动作 | 上报者看到 | 保留多久 |
| --- | --- | --- |
| （还没处理） | `⏳ 反馈进行中` | 一直保留，可撤回 |
| ✅ 确认无效并下架 | `❌ 反馈失败` | **永久保留**，随时能查 |
| ❌ 无效反馈 | `✅ 反馈成功` | **首次看到起 30 分钟**，超时自动不再显示 |

- 「第一次看到」的时间记在 `localStorage` 的 `myrep_seen_noted`（`{id: 时间戳}`）——
  服务端只知道「什么时候处理的」，不知道「用户什么时候看到的」；换浏览器/清缓存会重新计 30 分钟，可接受。
- 状态里**不再拼时间**：在 407px 实测，「反馈成功 · 10-17 08:55」会把歌名挤成很短一截；
  现在时间统一放副行（已处理显示**处理时间**，未处理显示上报时间），完整信息挂在 `title`。
- 弹窗通知同步：`kind='removed'` → 「反馈失败」，`kind='deleted'` → 「反馈成功（30 分钟后消失）」。

**④【任务】以小米 17（6.3"，CSS 视口 407×886）为基准适配**

`.verify/mobile-407-20261017.mjs` 用 `Emulation.setDeviceMetricsOverride` 真实切到 407×886（DPR 3）验证：
整页无横向滚动、卡片行不溢出、歌名省略号生效、**操作按钮高度 ≥ 28px**
（实测原来只有 26px，手指难点中 → 补到 `min-height: 30px`）、超长歌名（60 字）也不撑破。
截图：`.verify/shot-20261017-mobile-407.png`。

**⑤【任务】花费数字**：`¥207.83` → **`¥211.77`**（核对日期仍是 `2026-10-17`），三处一起改。

**⑥【任务】「你从哪里来」停用 → 改成收集玩家屏幕尺寸**（站主：「现在的数据我已经够了，
那个按钮和功能不用了，改成这个」）

- 按钮：`📢 告诉我们你从哪来` → **`📱 你的手机屏幕尺寸`**。
- 弹窗：不再让玩家选渠道，改成**自动测出**这台设备并展示五行
  （CSS 视口 / 物理分辨率 / DPR / 设备型号 / 上报标识）+ 隐私说明；
  `#visitSourceModal` 这个 id 保留（省得牵动一堆样式），内容整块换掉。
- 上报标识：**`视口宽x高@DPR`**，例如 `407x886@3`（小米 17 正好是这个）——
  这正是「做适配要定断点」需要的信息。
- **静默自动上报**：页面加载 2 秒后自动报一次，尺寸没变（`localStorage.screen_size_reported` 相同）就跳过。
  按钮只是让玩家自己看一眼或手动重报。
- 后端**不用改**：`/api/visit/report` 的 `source` 字段本来就能存 30 字以内的字符串，
  表结构、接口路径、限速全不动，只是含义从「渠道名」变成「尺寸标识」；
  `/api/visit/stats` 也只是 `GROUP BY source`。两处只把注释改准确了。
- 后台：「📢 访问渠道来源」→ **「📱 玩家屏幕尺寸」**（格式说明写在标题旁）。
- ⚠️ 老的渠道数据还在 `visit_sources` 表里（按旧渠道名分组），后台会混着显示；
  要清就 `DELETE FROM visit_sources WHERE source NOT LIKE '%@%';`（**没替站主动数据**，需要时自己执行）。
  （2026-11-21：这张表已随尺寸收集一起 DROP，原始数据备份见第 20 节。）
- 验收：`.verify/screen-size-407-20261017.mjs` 14/14（407×886 下视口/物理分辨率/DPR/标识全对、
  手动上报真的发到接口、自动上报确实发生、弹窗无溢出）。
- **2026-11-21 已整块删除**：站主说收集结束，按钮 / 弹窗 / 前端上报 / 后台面板 /
  `/api/visit/*` / D1 的 `visit_sources` 表全部清掉（结论与执行记录见第 20 节）。

**这一轮的验收（都是真跑，不是看代码）**

| 脚本 | 内容 | 结果 |
| --- | --- | --- |
| `.verify/syntax-check-20261017.mjs` | 6 个页面的内联 JS + js/functions 文件语法 | 12 段 + 全过 |
| `.verify/test-songs-category-20261017.mjs` | 真 import 四个接口 + 假 D1（node:sqlite）跑一遍 | 33/33 |
| `.verify/verify-invalid-20261017.mjs` | 分类兜底 / ID 口径 / `verifyOne()` 真连 Roblox | 59/59 |
| `.verify/check-updates-20261017.mjs` | 更新公告：BOM / 内层 JSON / 版本对齐 / 主题色 | 42/42 |
| `.verify/accept-20261017.mjs` | headless Edge + mock 接口，端到端点完整流程 | 67/67 |
| `.verify/check-cost-20261017.mjs` | 首页花费数字：脚本回填 + 禁掉脚本的兜底各看一遍 | 4/4 |
| `.verify/mobile-407-20261017.mjs` | **小米 17（407×886）**：无横向溢出 / 长歌名 / 触摸目标 | 8/8 |
| `.verify/screen-size-407-20261017.mjs` | 屏幕尺寸弹窗：5 项检测值 / 手动上报 / 自动上报 | 14/14 |
| `.verify/smoke-live-20261017.mjs` / `smoke-live2-20261017.mjs` | **线上真站点**冒烟（第一轮 21 项 / 第二轮 9 项） | 30/30 |

`.verify/accept-20261017.mjs` 覆盖的现场动作：点开「➕ 添加歌曲ID」→ 下拉 14 个分类都在、
默认玩家提供、选「自己写」能提交自定义分类；填 `abc` / `1234` → 警告窗（含站主指定文案）→
点「去改」**真的没有发出投稿**；填正常 ID → 真的 `POST /api/songs/submit` 且分类带对；
点无效 ID 的「🔗 试听」→ 弹「这个 ID 无效」→ 一键上报 → 信息出错弹窗预填好；
后台「✏️ 修改信息」弹窗预填 → 保存真的写到 `/api/songs/add` 并清掉上报；
「🔍 批量体检」→ 列出 1 个无效 → 确认 → 真的下架那一个（没误伤正常的）；
「📌 我上报的」三种状态各自显示对（待处理可撤回、已审核/已下架不给撤回按钮、都带审核时间）；
**闭环**：后台点「🗑️ 删除记录」→ 换到访客页再看，那一条真的变成「✅ 已审核 + 时间」；
**体检三钉**：栏位在「待处理上报」、只查这一栏的 ID、三颗按钮同行且空档 < 40px；
体检结果弹窗点「取消」→ 服务端一条 handle 请求都没收到（不动数据）。
上述页面全程 **0 条 JS 报错**。

> 验证脚本都放在 `.verify/`（已在 `.gitignore` 里，不进仓库也不部署）。
> 本地用 Node 直接跑 `verify.js` 时若报 `fetch failed ... unable to verify the first certificate`，
> 那是 Node 自带 CA 不认 Roblox 证书链，加 `--use-system-ca` 即可（Cloudflare Workers 无此问题）。

---

### 16）2026-11-07：赞助入口从微信赞赏码换成爱发电

站主原话：「我选择使用爱发电：https://afdian.com/a/HuTinJianZW 来获得赞助，请帮我把之前的微信的赞助码改成这个」。

**① 改成什么样了**

首页「🚀 开始逛逛」下面那条整条变成外链，点一下就进爱发电主页（新窗口）：

- `<a class="hero-sponsor" id="heroSponsor" href="https://afdian.com/a/HuTinJianZW" target="_blank" rel="noopener noreferrer">`
- 左边 76px 方块不再是二维码，换成「爱心（内联 SVG）+ 爱发电」字标 → 新类 `.hero-sponsor-mark` / `.hero-sponsor-mark-t`；三档尺寸跟着原断点走（桌面 76、≤600px 70、≤768px 62）。
- 第三行文案：`点我看大图 · 扫一扫就是最大的支持` → `点我去爱发电 · 新窗口打开`（320px 下也是一行，不会折成半行）。
- 标题「☕ 请我喝一杯」和「这个站是业余时间一个人做的…」原样保留；右边「共花费 / 收到赞助」两笔账与共用日期也原样保留。

**② 删掉了什么**

| 东西 | 在哪 | 说明 |
| --- | --- | --- |
| `#sponsorModal` 大图弹窗 | `index.html` | 原来点开是 320px 的 `images/sponsor-qrcode.png` |
| `sponsorQr()` IIFE | `index.html` 底部 | 给它挂 `openModal / closeModal` 的那段脚本 |
| `.sponsor-modal-content` 两条规则 | `css/style.css` | 只服务那个弹窗，已无元素使用 |

**③ 没动的**

- 两张二维码图 `images/sponsor-qrcode.png`（约 39KB）、`images/sponsor-qrcode-small.png`（约 4KB）**留在仓库里没删**，只是不再被任何页面引用 —— 想彻底清掉就 `git rm` 这两个文件。
- `data/updates.json` **没有加更新弹窗**（第六节硬规矩：弹窗只有站主明确要求才加）。
- 鸣谢页、后台、接口、数据口径（`👑 赞助者` / 金额存 `platform` 字段）全都没动。

**④ 为什么直接外链、不再放二维码**

爱发电是网页，点一下就进去；二维码只在「拿手机扫电脑屏」时用得上，反而多一次点击，还得多维护一张图。手机上点外链和扫码的落点完全一样（都是浏览器打开爱发电主页）。

**⑤ 验收（真跑，不是看代码）**

`.verify/_shot-afdian-20261107.mjs` —— 本地 mock 服务器 + headless Edge 实测 **17/17**：

- 是 `<a>` 外链、地址 = `https://afdian.com/a/HuTinJianZW`、`target="_blank"`、`rel` 含 `noopener noreferrer`、链接无下划线；
- 图标位 76×76（手机 70×70）、内联 SVG 真的渲染出来、字标是「爱发电」；
- 页面里 `img[src*="sponsor-qrcode"]` 数量 0、`#sponsorModal` 不存在；
- 两笔账仍在（`¥270.96` / 按数据现算的「收到赞助」）；
- 1440×900 与 390×844 都**没有横向溢出**；
- 未捕获 JS 报错 **0 条**、`Log.error` **0 条**。

`.verify/_matrix-afdian-20261107.mjs` —— 9 个宽度（320 / 360 / 390 / 480 / 600 / 601 / 768 / 900 / 1440）逐档量：**全部无横向溢出、卡片不塌、文案不被裁**。
`.verify/syntax-check-20261017.mjs index.html thanks.html` 4 段内联脚本全过；`node --check js/common.js` 通过。

截图在 `.verify/shots-20261107/`：`index-desktop-1440.png`、`index-desktop-1440-dark.png`、`index-mobile-390.png`、`index-mobile-320.png`。

**⑥ 回退办法**

`git revert` 这一次提交即可；或按文件里留的注释手动恢复（`index.html` 的样式注释、赞助卡注释、脚本处注释，以及 `css/style.css` 的注释里都写了原样代码；完整旧版：`git show e22b59f:index.html`）。二维码图一直留在 `images/` 里，恢复时不用找回任何素材。

---

### 17）2026-11-07：赞助权益说明（最终版）上架

同一天的第二件事。站主贴了一份《赞助权益说明（最终版）》，原话是「赞助权益说明（最终版，直接贴）」——
既然是「直接贴」，就**逐字**搬到站点上，一个字没改（只做了分段和列表符号这类排版）。

**① 新增了什么**

- 新页面 `sponsor.html`（干净 URL `/sponsor`）：顶部 hero + 五张条款卡片，版式沿用法律页那套（金色竖条标题、卡片、只用 `css/style.css` 的变量，深浅主题自动跟随）。
- 首页赞助卡**正下方**多了一行小字入口：`📄 赞助前先看《赞助权益说明》`（`.hero-sponsor-terms`，距卡片 10px）。**没放进卡片里** —— 整张卡片本身是爱发电外链，链接套链接会互相抢点击。
- 条款页底部给了两颗按钮：`☕ 去爱发电支持`（外链、新窗口、`target="_blank" rel="noopener noreferrer"`）和 `🏠 回到首页`。

**② 条款正文（五节，逐字）**

| 节 | 内容要点 |
| --- | --- |
| 一、赞助档位与对应权益 | 自定义金额=鸣谢；5 / 10 元档=鸣谢 + 专属社区；25 元档=再加 1 个功能；50 元档=再加 3 个功能或 1 个页面；说明 5 条（只 25 / 50 档有需求权益、每单计 1 次不按月累加、多单可叠加、其余档位与自定义金额不产生次数、自定义金额只含鸣谢） |
| 二、可以提出什么需求 | 25 档 1 个功能；50 档 3 个功能或 1 个页面；5 / 10 档与自定义金额不含提需求权益；「与你自己有关」的定义；范围上限（页面 = 常规静态或简单交互，不含用户系统 / 支付 / 数据库后台） |
| 三、具体做法，以及无法完成时的处理 | 付费当期提需求；7 天内答复；做不到可选择全额退款或换成等量需求；退款 7 天内原路退回 |
| 四、添加网站功能 · 注意事项 | 功能 vs 内容；本站能直接做的；目前没有 / 会超范围的；提需求时带 5 项；三种最常见的打回 |
| 五、其他约定 | 以答复「能做」并给出方案为确认点；确认后变更算新需求；调整不额外消耗次数；不承诺固定交付日期；按提出顺序处理 |

⚠️ 上面只是给人看的索引，**正文以 `sponsor.html` 里的原文为准**；改条款就改那一页，别在两处各写一份。

**③ 为什么单独开一页**

条款要长期挂着、随时能被查到（付款前、付款后、有争议时都要看这一页），塞进弹窗或首页会把首屏挤乱；单独一页还能被搜索引擎收录、以后改版也有据可查。

**④ 验收（真跑）**

`.verify/_check-sponsor-20261107.mjs` —— 本地 mock 服务器 + headless Edge 实测 **16/16**：

- **逐字校验**：把站主原文去掉空白后，必须能在页面正文里**连续找到**（实测 ✓）——少一个字、多一个字、标点被换掉都会失败；
- 五个小节标题 + 顶部两条档位胶囊完全一致；导航五项、页脚法律三行、主题开关自动注入都在；
- 底部「去爱发电支持」= `https://afdian.com/a/HuTinJianZW` + `target="_blank"` + `rel` 含 `noopener`；
- 桌面 1440 / 手机 390 / 最窄 320 **都无横向溢出**、卡片不塌；
- 首页那条入口 `href="sponsor"`、就在赞助卡下方 10px；
- 未捕获 JS 报错 **0 条**。

`.verify/syntax-check-20261017.mjs sponsor.html index.html` 4 段内联脚本全过。
截图：`.verify/shots-20261107/sponsor-desktop-1440.png`、`sponsor-mobile-390.png`、`sponsor-mobile-320.png`、`index-sponsor-terms-1440.png`。

**⑤ 回退办法**

删掉 `sponsor.html` + `index.html` 里那条 `.hero-sponsor-terms`（连同它上面那段注释、两条 CSS 规则一起删）；README 里删掉目录结构那一行、第六节那一行、本节即可。本页不参与接口与数据，删掉不影响任何页面。

**⑥ 同日删除（2026-11-07 晚些时候）**

站主原话：「还有把那个赞助的说明删除了，不用了」。于是：

- `sponsor.html` **整页删除**（`git show 58b4ad9:sponsor.html` 可取回删除前最后一版）；
- 鸣谢页赞助弹窗里的「📄 看完整条款」、赞助卡下方「赞助权益说明」链接、`/support` 右栏那句「详见《赞助权益说明》」全部去掉；
- `functions/api/updates.js` 的 `RETIRED_PAGES` 加上 `'sponsor'`，旧公告行不再对外提供。

本节（①～⑤）**只作历史留档**；现行档位口径只写在鸣谢页的赞助弹窗里。

---

### 18）2026-11-07：建议 / 反馈整块下线（页面 + 接口 + 后台 + D1）

站主原话：「建议和反馈的页面删除了！包括跟 D1，后台有关的内容」。

**① 删掉了什么**

| 位置 | 内容 |
| --- | --- |
| 页面 | `suggest.html`、`feedback.html`（整文件删除） |
| 接口 | `functions/api/suggest/submit.js`、`functions/api/feedback/submit.js`、`functions/api/inbox/list.js`、`functions/api/inbox/action.js`（连目录一起删） |
| 后台 | `admin.html` 的「📬 建议/反馈」一级标签 + `#panel-inbox` 整块面板；`js/admin.js` 的收件箱整段（inboxState / renderInbox / inboxAction / loadInbox / 子标签切换 / window.loadInbox）+ 切标签时的懒加载分支 |
| 导航 | 首页 / 鸣谢 / 法律 / 赞助说明 四个页面的 `<li>建议</li>`、`<li>反馈</li>` 全删 |
| 本地预览 | `js/common.js` 的 `initLocalFileLinks` 映射里 `suggest` / `feedback` 两条去掉 |
| 公告数据 | `data/updates.json` 删掉 `suggest` / `feedback` 两个键；`functions/api/updates.js` 的退休名单改成 `['feedback', 'suggest']` |
| D1 | `migrations.sql` 第 6 组：`DROP TABLE IF EXISTS suggestions;` / `site_feedback` + 清 `page_updates` 里两条公告行 |

**② 顺带修掉一个真 BUG**

这轮验收跑语法检查时撞见：`admin.html`、`roblox_music.html` 头部「主题引导」脚本里，cookie 兜底那段 `catch (e) {` 少写了一个 `{}` 和一层 `}` —— **整段内联脚本是语法错误、根本不会执行**（那两页首屏可能闪白 / 主题不生效）。已修成 `} catch (e) {}` 并补齐 `}`，两页现在都能正常跑（见验收里的内联脚本全过）。

**③ 没动的**

- `legacy/2026-08-25/` 里旧站快照（含当年那份 `feedback.html`）是「时光机」展品，首页那张卡还指着它，**没删**；要一起清掉说一声。
- 2026-09 那版老 `feedback` 表**默认不删**（早无代码读写，属历史数据）。确认不要了，手动执行 `migrations.sql` 第 6 组末尾注释里的 `DROP TABLE IF EXISTS feedback;`（先导出）。
- `functions/api/thanks.js` 里给老反馈留的 `feedback_id` 字段保留（只是字段，不影响任何页面）。

**④ 验收（真跑）**

`.verify/_check-removal-20261107.mjs` —— 本地 mock 服务器 + headless Edge，**24/24**：

- 7 个页面（首页 / 鸣谢 / 法律 / 赞助说明 / 宝库 / 404 / 后台）**都没有指向 `suggest` / `feedback` 的 `<a>`**；
- 后台标签只剩 `panel-cards / panel-thanks / panel-stats`，`#panel-inbox`、`#inboxList` 不存在；
- 全局没有 `window.loadInbox`；三个接口目录确实已从文件系统消失；
- 全部页面 **0 条未捕获 JS 报错**；
- 内联脚本语法检查 **16/16 段全过**（含上面修好的两段）。

**⑤ 需要站主手动做的一步**

D1 里那两张表不会因为删代码自己消失 —— 去 Cloudflare → D1 → Console 跑 `migrations.sql` 第 6 组那三行（`DROP TABLE IF EXISTS suggestions;` / `DROP TABLE IF EXISTS site_feedback;` / `DELETE FROM page_updates WHERE page_key IN ('suggest','feedback');`），跑完数据才算清干净。

**⑥ 回退办法**

`git revert` 这次提交；被删文件都在 git 历史里（`git show <上一个提交>:suggest.html` 可取回）。D1 两张表如果还没 DROP，代码回退后照常能用；已经 DROP 的只能靠之前的导出备份恢复。


### 19）2026-11-07：赞助登记（2027-01-01 已整块删除，以下为历史记录）+ 赞助卡挪到鸣谢页

站主两句话：「赞助页面弄成点击那个『请我喝一杯』小卡片然后弹出」、
「赞助的小卡片不要太明显，比如将它放到鸣谢名单，赞助者的上面」。

**① 为什么要有「登记」这一步**

爱发电**没有对外的订单回调接口**，网站收不到「谁赞助了」的通知。所以流程改成：
赞助者自己填「昵称 + 爱发电订单号」→ 存进 D1 等站主核对 → 站主在后台点「✅ 确认入账」，
才会写进 `thanks` 表、出现在鸣谢页。**没确认之前不会公开任何信息**（连昵称都不会）。

**② 新增了什么**

| 位置 | 内容 |
| --- | --- |
| D1 表 | `sponsor_regs`（昵称 / 订单号 / 对站主说的私信 / 对大家说的公开留言 / 访客自报金额 / 状态 / 实收金额 / thanks_id / 时间）；`order_no` 唯一索引，一张订单只能登记一次；`status` 索引给后台排序用 |
| 接口 | `functions/api/sponsor/register.js`（公开 POST，同源检查 + 每 IP 10 次 / 10 分钟限速 + 可选 Turnstile；重复订单号回 409）<br>`functions/api/sponsor/list.js`（后台 GET，要登录；返回列表 + 待核对 / 已入账 / 已无效三个统计）<br>`functions/api/sponsor/handle.js`（后台 POST，要登录 + 同源；confirm / reject / restore / delete） |
| 页面 | `support.html`（干净 URL `/support`）：表单 + 「怎么找订单号」说明；成功后表单收起、显示「登记好了」 |
| 后台 | 鸣谢名单 → 新子标签 **「✅ 赞助登记」**：三张统计卡 + 列表 + 确认弹窗（实收金额 + 公开感谢语）+ 刷新 |
| 鸣谢页 | 「👑 赞助者」名单上面多了一条细线赞助卡（见 ③） |

确认入账时写进 `thanks` 的规矩和老后台完全一样：类别固定 `'👑 赞助者'`、
**金额写在 `platform` 字段**（`¥25.00` 这种格式）、感谢语写在 `message`；
写成功后才把登记标成 `confirmed` 并记下 `thanks_id`。插入失败会回滚，不会出现「名单里有人、登记里没记」的半截状态。

**③ 赞助卡挪到鸣谢页（站主说「不要太明显」）**

- 首页 hero 那块赞助卡**整个删掉**，首页现在没有任何赞助入口。
- 鸣谢页「👑 赞助者」分组上面是一张**方正的白色赞助卡**（圆角 0，站主 2026-11-07 晚要求），
  文案是「喜欢这个站？请我喝一杯 / 赞助走爱发电 · 点我去爱发电支持」；
  下面一行小字是「共花费 ¥283.03 · 收到赞助 ¥xx · 截至 2026-11-07」。
  金额仍由 `js/common.js` 的 `fillSiteCost` / `fillSponsorTotal` 回填，HTML 里只是没脚本时的兜底。
- 点卡片打开 `#sponsorEntryModal`：只列**所有赞助者（不分金额）都有的两条权益**（加入感谢名单公开鸣谢 / 加入专属社区），
  加「☕ 去爱发电赞助」外链、「✅ 我赞助过了，去登记」→ `/support`、关闭。

**④ 验收（真跑）**

- 单测 `.verify/_test-sponsor-20261107.mjs`：node:sqlite 假 D1 直接调三个接口，**26/26** ——
  正常登记 / 重复订单 409 / 订单号格式 / 昵称尖括号抹除 / 未登录 401 / 统计 /
  确认写 thanks 且金额 ¥25.00 / 重复确认 409 不重复插 / 自定义金额必填 /
  全角「￥88.5」→「¥88.50」/ reject·restore·delete / 删除登记不影响已入账的鸣谢 / 404 / 400。
- 端到端 `.verify/_e2e-sponsor-20261107.mjs`：本地 mock 服务器 + headless Edge，**26/26** ——
  鸣谢页赞助卡位置（在赞助者上面）、金额与日期回填、弹窗开 / 关、390px 与 320px 无横向溢出；
  `/support` 非法订单号被拦、合法登记真的进了后端；后台列表 / 统计、确认弹窗默认金额、
  确认后统计变化、**鸣谢名单里真的多出这个人的名字**；首页确认没有赞助入口；**0 条 JS 报错**。
- 截图在 `.verify/shots-20261107/`（`card-*`、`e2e-*`）。

**⑤ 需要站主手动做的一步**

D1 里还没有 `sponsor_regs` 表，代码部署后**必须**去 Cloudflare → D1 → Console 跑 `migrations.sql` 第 7 组
（`CREATE TABLE IF NOT EXISTS sponsor_regs ...` + 两条 `CREATE INDEX`）。跑之前 `/support` 提交会报
「table missing」，后台登记面板也会提示表不存在；跑完就正常，重复跑不会报错。
表结构已含 `public_message` 列；如果你早先建过旧表，先跑 `ALTER TABLE sponsor_regs ADD COLUMN public_message TEXT;` 再跑索引。

**⑥ 档位口径（2026-11-07 晚已由站主拍板）**

1. 站主已把所有档位权益弄成一样，页面不再写档位数字：点赞助卡直接跳爱发电，`/support` 只填金额（选填）。
2. 「每个订单计 1 次权益」的口径保留；站主核对订单时按爱发电实际到账填金额。

**⑦ 回退办法**

`git revert` 这次提交（含 `support.html`、`functions/api/sponsor/*`、后台面板、鸣谢页赞助卡）；
`sponsor_regs` 表不删也不影响旧功能，想彻底清掉再跑 `DROP TABLE IF EXISTS sponsor_regs;`（先导出）。

**⑧ 同日第二次返工：卡片恢复原样式 + 更新弹窗**

站主原话：「不是，样式跟以前一样，但是是移动到鸣谢名单里面去了！」「然后最后搞个更新弹窗，综上所述！」。

- `thanks.html` 的赞助卡从「细线低调版」改回首页 hero 原来的整张卡样式（`.thanks-sponsor-card`：白底、76px 爱发电标、两笔账；≤768px 金额换行，≤600px 两栏网格），位置仍在 `#panelSponsors` 内、`#sponsorGroups` 之前。
- 更新弹窗：`data/updates.json` 的 `index` 与 `thanks` 两个键升到 `V3.3.0` / `2026-11-07`，正文汇总本轮改动（爱发电、`/support` 登记、卡片搬家、删赞助说明、删建议反馈、累计花费 ¥283.03）。访客浏览器按 `pageVersion_<页面>` 里上次看到的版本号决定弹不弹；想重新弹给所有人就改 `version`。

**⑨ 同日第三次调整：点卡片直接跳爱发电 / 取消档位改金额 / 私信与公开留言**

站主原话：「我把不同的挡位的不同的权益都弄成一样的了，所以点击按钮就跳转！」「赞助挡位不用填写」
「想对站主说的话（选填），再加一个想对大家说的话（选填）（这个是展示在鸣谢页的）」「赞助挡位改成赞助金额」。

- 鸣谢页赞助卡：按钮 HTML/样式一字未改（站主强调「按钮跟以前一样」，仍是方正白卡），只是点击后 `window.open` 直接打开爱发电；`#sponsorEntryModal` 与 `.sponsor-entry-*` 样式整段删除。
- `/support`：删掉「赞助档位」下拉，改成「赞助金额（元，选填）」数字输入（`#regAmount`）；原有留言改名「想对站主说的话」（私信，不公开），新增「想对大家说的话（选填）」文本框（`#regPublicMessage`，最多 200 字，确认后显示在鸣谢页）。
- 后端：`sponsor_regs` 新增 `public_message` 列；登记时 `amount` 自报金额可空（服务端统一成 `¥x.xx`）；确认入账时公开留言优先取 `public_message`，私信永不写入 `thanks`。
- 单测与 E2E 同步改成新口径；E2E 用拦截 `window.open` 的方式验证跳转地址，并断言鸣谢页只出现公开留言。

**⑩ 同日第四次调整：弹窗加回（两条通用权益）+ 卡片改方正 + D1 迁移已执行**

站主原话：「小卡片弄成方正的！」「点击按钮后，搞个弹窗，里面有『加入感谢名单，公开鸣谢』『加入专属社区』这 2 个所有赞助者（不分金额大小）都有的功能，然后在弹窗里面弄个登记按钮」「D1我不是给您API了吗？」。

- `.thanks-sponsor-card` / `.thanks-sponsor-mark` 圆角全部改成 0；因为全站「按钮胶囊化」规则带 `!important`，所以在 `thanks.html` 里用 `#thanksSponsorBtn { border-radius: 0 !important; }` 压回来（没有改公共 `css/style.css`，避免和另一个会话的改动混在一起）。
- `#sponsorEntryModal` 加回：内容只有两条所有赞助者（不分金额）通用的权益——加入感谢名单公开鸣谢、加入专属社区；再加「☕ 去爱发电赞助」外链、「✅ 我赞助过了，去登记」→ `/support`、关闭。点卡片走 `openModal`，不再直接跳转。
- D1 第 7 组已由 AI 用 Cloudflare API 直接执行（账号/库 ID 在 `.verify/cf-targets.json`，令牌在 `E:\.dsh\.credentials.yaml` 的 `refs.CLOUDFLARE_API_TOKEN`）：`sponsor_regs` 表 + 两条索引已建，`page_updates` 里的 sponsor 旧公告行已清。线上 `POST /api/sponsor/register` 实测返回 `{"ok":true}`，测试行随后已删除。
- 验收：单测 26/26；E2E 26/26（新增「卡片圆角为 0」「弹窗两条权益」「去登记入口」断言），0 条 JS 报错。

---

### 20）2026-11-21：关于我 / QQ 群卡片 / 无效 ID 自动审核 / 删掉手机尺寸收集 / V3.4.5

站主一次列了 5 件事（原话见下），这一轮全部落地：

> 1. 公告删除，改成关于我的，我只能周末处理网站所有事情，主要是周六，其余时间需要学习
> 2. 将QQ群的二维码直接放在网站主页右侧，弄个卡片，点进去是二维码
> 3. 后台的无效音乐ID的体检功能，弄成自动的，每提交一个无效ID反馈，自动审核是否真的无效，若审核不出来，即不确定的，就留在待处理
> 4. 手机尺寸的收集结束了，关于它的按钮，页面，后台，D1数据库等统统删除，结论如下……
> 5. 最后弹出更新弹窗，版本号 +0.1.5

**① 公告 → 关于我**

- `index.html` 顶部那条「📢 公告」整块删除，原位置换成静态的「🌸 关于我」：
  「网站上的所有事情，我只能周末处理，主要是周六；其余时间要学习。」
- `js/common.js` 里的 5.5 节「全站必读公告弹窗」整段删除（含 `SITE_NOTICE_*`、
  `showSiteNotice` / `openSiteNotice`、`noticeGate`），`css/style.css` 的
  `.preview-notice-*` / `.site-notice-*` 样式一并清掉。
- 首页不再有公告入口；版本更新弹窗不受影响（现在直接弹，不再等公告闸门）。

**② QQ 群卡片**

- 首页右侧新增 `.qq-side`：宽屏固定在右侧中间，卡片里直接露出二维码缩略图；
  窄屏（<1360px）收成右下角小按钮，避免挡正文。
- 点击打开 `#qqGroupModal`：完整二维码 + 群号 `1125311966`，手机可长按识别。
- 图片仍用仓库里的 `images/qq-group-zmist.jpg`；原来塞在公告弹窗里的群卡片随公告一起删除。

**③ 无效 ID 上报自动审核**

- 访客提交 `type='invalid'` 上报后，`functions/api/invalid/report.js` 用
  `context.waitUntil()` 在响应发出后跑 `functions/api/invalid/_audit.js`，不拖慢提交。
- 判据（**只有明确的才自动结案**）：
  - `assetdelivery` 200/206 → **明确能播** → 自动标 `noted`（不留在待处理）；
  - `assetdelivery` 404 且 `economy` 404 → **明确不存在** → 自动下架；
  - `assetdelivery` 403 且 `economy` 200 → **存在但取不到音频**（下架/未授权）→ 自动下架；
  - 其它（401 / 429 / 5xx / 超时 / 两边说法对不上）→ `unknown`，**原样留在「🚫 待处理上报」**。
- 安全阀：先拿两首长期在架的对照 ID 探一次上游；探不通就只做「明确能播」的判定，
  403 这类需要二次确认的一律留人工，避免 Roblox 抽风时批量误杀。
- 下架 / 驳回的 SQL 抽到 `functions/api/invalid/_actions.js`，后台手动操作与自动审核共用一套。
- 后台那颗按钮保留为「🔍 复检待处理」（自动审核没结论的可以再问一遍），文案已同步。

**④ 手机尺寸收集全部删除（含 D1）**

- 宝库页：删掉「📱 你的手机屏幕尺寸」按钮、`#visitSourceModal` 弹窗、设备识别 / 型号对照 /
  静默自动上报整段脚本。
- 后台：删掉「📱 玩家屏幕尺寸」面板、两条 KPI 卡与 `loadSourceStats()`；数据统计只剩热度汇总。
- 后端：删掉 `functions/api/visit/report.js`、`stats.js` 整个目录；`schema.sql` 不再建 `visit_sources`。
- 静态数据：删掉 `data/device-models.json`。
- D1：新增 `d1-drop-visits.sql`；站主这次已用 Cloudflare API 直接执行（2026-11-21）：
  先把 **655 行**导出到 `归档\2026-11-21-095043-织雾满穗-关于我与清理\visit_sources-export-2026-11-21.json`，
  再 `DROP TABLE visit_sources`，线上库里已确认没有这张表。
- **收集结论（留档）**：最常见宽度 **360px**；最小宽度 **320px（HarmonyOS / K）**、**768px（iPad）**。
  以后改断点按这三个数来，不需要再收数据。

**⑤ 更新弹窗**

- `data/updates.json` 的 `index` 升到 **V3.4.5**（V3.3.0 + 0.1.5，2026-11-21），
  标题「关于我 + QQ 群」，主题 `theme-blue`，正文就是上面这五条改动。
- 访客浏览器里的 `pageVersion_index` 与新版不一致时弹一次；想重新弹给所有人就再改 `version`。

**⑥ 需要站主做的事**

- 代码推上去后 Cloudflare Pages 会自动部署；D1 的表这次已经由 AI 用 API 删掉了，**你不需要再跑 SQL**。
- 如果你以后重建库，`schema.sql` 里已经没有 `visit_sources`，不用跑 `d1-drop-visits.sql`；
  只有老库才需要它。
- **回退**：本次改动前的文件备份在
  `归档\2026-11-21-095043-织雾满穗-关于我与清理\`；
  D1 的原始尺寸数据备份在同一个目录的 `visit_sources-export-2026-11-21.json`。

### 21）2026-11-21：书卷（整站按「一本书」重排）/ 设置面板 / V3.6.0

站主原话：「整个网站，包括后台等内容，进行整体的优化……以美观为主」「做成一本完整的书」
「把亮暗切回的按钮放到设置里面去」「第几章那些东西的占比小一些」「有了目录就不要导航栏的那些东西了」。

**① 书卷层 `js/book.js`（新增）**

- 每页一章：题签「第一章 · 雾起」—— 一行小字 + 朱砂小印，39px 高，不抢正文；
  章名表 `CHAPTERS`、目录表 `TOC`，加一章只改这两处。
- 板块自动编幕：`main .section-head` 依次加「第一幕 / 第二幕」；某块不想编号加 `data-no-act`。
- 目录抽屉：导航「目录」拉出全书四章（原五章，`/support` 删除后剩四章），当前章朱砂高亮；「上次读到第 N 幕」记在目录里。
- 章末翻章：上一章 · 目录 · 下一章（`buildPager`）；左下角「← 返回第一章 · 雾起」（`buildBackLink`）；
  后台也有一枚题签「案牍 · 掌灯」。

**② 导航：撤掉「首页 / 鸣谢 / 法律」**

- `book.js` 初始化时清空 `.navbar .nav-links`，只留「目录 + 设置」，品牌 logo 回首页。
  属渐进增强：JS 没跑起来时旧链接仍在，不会走丢。

**③ 设置面板（原小太阳）**

- 主题（亮 / 暗 / 跟随系统）、动效（完整 / 轻柔 / 关闭）、宣纸颗粒（开 / 关）、字号（标准 / 大一号），
  每项都有文字说明与实时小样（色板 / 三点动画 / 颗粒瓦片 / 「字」）。
- 偏好存 `zm_prefs`；主题仍镜像旧 key `zm_theme`（各页 head 内联脚本靠它首屏不闪）；
  老访客只存过 `zm_theme` 的，第一次运行会自动迁进 `zm_prefs`。
- `common.js` 两处小改：`applyTheme` 跳过设置钮的图标改写；`applyLiteMode` 先看 `window.__ZM_FX_LOCK`，
  用户手动选过档位就不再被设备自动降级覆盖。

**④ 404 页（独立页）**

- 不加载 `common.js` / `style.css`：自带「外篇 · 迷途」题签与最小设置（主题三选），偏好与别处共用。

**⑤ 更新弹窗**

- `data/updates.json` 五个页面键（index / roblox / thanks / law / support）全部升到 **V3.6.0**，
  标题「书卷」，主题 `theme-purple`（重大改版），角标「卷」；正文 6 行 ——
  桌面卡片只装得下 6 行，超过会被裁掉（手机纵向弹窗是滚动列表）。

**⑥ 验证**

- CDP 实测：5 个页面题签 39px、目录 / 设置 / 翻章全部就位、0 JS 报错；移动端 390 宽无横向溢出。
- 对比度审计 7 页 × 2 主题 **0 失败**；弹窗桌面 / 手机两种形态都实拍确认。


### 22）2026-11-23：功能建议（首页按钮 + 章节 / 卡片分类 + 后台面板 + V3.7.0）

站主原话：「现在网站要开始收集玩家们的功能建议，任何的」「将『分享本站』的按钮改成这个按钮，
按钮颜色换成护眼的金色」「建议里面可以选择分类，如：第一章 · 雾起（这里再次分类，多一个【卡片】，
像『Roblox ID 宝库』『时光机』那种卡片）第二章 … 第五章」「更新弹窗，标题等全都由你自己写」。

**① 首页按钮**

- 原来那颗 `🔗 分享本站`（`.zb-invite` / `data-invite`）改成 `💡 功能建议`（`.zb-suggest` / `data-suggest`）；
  分享弹窗代码仍留在 `js/common.js` 的 0.7 节，只是首页不再有入口。
- 颜色改成一套低饱和暖金（`--suggest-gold-*`）：浅色淡金底 + 深褐字（对比度 6.95~8.81:1），
  深色浅金 → 深金 + 墨字（7.01~10.95:1）。没动全站 `--gold`，避免影响其它金色元素。
- 类名 / 属性继续避开 `share`：电脑上的广告拦截插件会按 `share` 把按钮整块隐藏。

**② 弹窗（`js/common.js` 0.8 节）**

- 字段：`分类 · 第几章`（第一章 · 雾起 / 第二章 · 拾穗 / 第三章 · 立规 / 第四章 · 结草，
  外加「整站 / 不确定」）→ `具体位置`（第一章多一层【卡片】，从首页 `#contentGrid` 的实际卡片读：
  Roblox ID 宝库 / 怀旧版 · 时光机；有 `.section-head` 的章节再列出「第X幕 · 标题」）
  → `你的名字`（≤40 字，昵称即可）→ `建议内容`（≤500 字，保留换行）。
- 打开时默认落到「你正在读的章 / 幕」；切章节会异步读取对应页面的真实卡片 / 幕，失败就只留
  「整章 / 不确定」，不挡提交。提交成功把表单换成「🌸 建议收到啦」，只清正文、名字留着方便再提一条。
- 手机宽度单列排布；弹窗内容超出时可滚动（`.modal-content` 本来就有 `max-height + overflow`）。

**③ 后端与 D1**

- 新增 `functions/api/suggestions/submit.js`（公开）：
  同源校验 → IP 限速 10 分钟 6 条 → Turnstile（配了才校验）→ 字段长度 / 非空校验 → 抹掉尖括号 →
  写 `feature_suggestions`。IP 只在内存里做限速，**不落库**。
- 新增 `feature_suggestions` 表（`name / chapter / category / content / status / created_at`）。
  表名故意不用 2026-11-07 删掉的旧 `suggestions`，避免老库同名表结构不一致。
- 后台接口：`GET /api/suggestions/list`（登录后，返回列表 + `total/unread`）、
  `POST /api/suggestions/handle`（`read` / `unread` / `delete`，均需登录 + 同源）。
- **表会自动建**：`functions/api/suggestions/_schema.js` 在第一次提交 / 后台第一次打开面板时执行
  写死的 `CREATE TABLE / INDEX IF NOT EXISTS`；部署后访问一次 `/api/suggestions/health` 也能主动建表并自检。
  手动兜底仍是 `d1-add-feature-suggestions.sql`（可重复执行），完整增量说明在 `migrations.sql` 第 8 组。

**④ 后台「💡 功能建议」**

- `admin.html` 新增第 3 个一级标签，面板里有「共收到 / 未读」两张卡、🔄 刷新、每页 100 条分页。
- 每条显示：名字、未读 / 已读、章节 · 定位、北京时间、正文（`white-space: pre-wrap` 保留换行）、
  「✅ 标记已读 / ↩️ 标为未读」「🗑️ 删除（二次确认）」。没有回复入口 —— 表里刻意不收联系方式。

**⑤ 更新弹窗**

- `data/updates.json` 五个页面键全部升到 **V3.7.0**（2026-11-23），标题「建议箱」，主题 `theme-blue`
  （体验更新），角标「笺」，版本行「V3.6.0 → V3.7.0」，正文 6 行。
- `js/book.js` 的 `BOOK_VERSION` 同步 3.6.0 → 3.7.0（页脚藏书印）。

**⑥ 隐私说明**

- 五个页面页脚 + `law.html` 的「本站的做法」统一改成：
  「浏览器本地只存一个随机 ID；『💡 功能建议』只保存你自愿填写的昵称与建议内容，
  服务端不保存 IP，也不收集手机号等其它个人信息」。

**⑦ 验证（本机实测）**

- 真 SQLite + 真 handler：提交落库、换行保留、尖括号被抹掉、缺名字 / 缺正文 400、坏来源 403、
  同 IP 第 7 条 429、未登录列表 401、登录后列表 / 标已读 / 删除全部通过。
- Edge headless（CDP）实测：按钮文案与颜色、弹窗 6 个分类项、第一章 3 张卡片 + 2 幕、
  提交成功、手机 390 宽无横向溢出、更新弹窗「建议箱」正常弹出、后台列表 / 已读 / 删除 /
  二次确认全部通过；页面无本次改动引入的 JS 报错。
- 截图留在 `qa/suggest-modal-desktop.png`、`qa/suggest-modal-light.png`、`qa/suggest-modal-mobile.png`、
  `qa/admin-suggestions.png`、`qa/update-modal-desktop.png`（`qa/` 不进站点、不参与部署）。

**⑧ 需要站主做的事 / 回退**

- 代码推上去后 Pages 自动部署；**不需要手动跑 D1 SQL**：部署完成后访问一次
  `https://zhiwumansui.pages.dev/api/suggestions/health`，看到 `{"ok":true,"table":"feature_suggestions"}` 就说明表已就绪。
  如果以后再建新库，也可以手动跑 `d1-add-feature-suggestions.sql` 兜底。
- 回退：改动前的 7 个文件备份在
  `归档\2026-11-23-000049-首页建议按钮\`；只撤入口就把 `index.html` 那颗按钮改回
  `<button class="btn zb-invite" data-invite>🔗 分享本站</button>` 即可（CSS / JS 都不用删）。


### 24）2027-01-01：删除网站设置 / 赞助登记 / 临界游戏 + 投稿自动审核 + 音频发布日期

- **删除网站后台「⚙️ 网站设置」**：`admin.html` 标签与面板、`js/admin.js` 设置逻辑、`js/site-settings.js`、
  `functions/api/settings.js`、D1 `site_settings` 表、各页 `data-site-setting*` 属性全部移除；
  页面恢复 HTML 里写死的文案与联系方式（费用数字仍由 `js/common.js` 的 `SITE_COST` 回填）。
- **删除「赞助登记」**：`support.html`、`functions/api/sponsor/*`、后台「✅ 赞助登记」面板与确认弹窗、
  D1 `sponsor_regs` 表全部移除；首页赞助弹窗去掉「去登记」，`_redirects` 加 `/support /thanks 301`。
  赞助入口（爱发电）、赞助者底档与鸣谢名单保留。
- **删除卡片游戏《临界 · 紧急调度》**：`emergency/` 整个目录、首页入口卡片、书卷层卡片映射、
  `_headers` 的 `/emergency/` 规则移除；`_redirects` 加 `/emergency / 302` 与 `/emergency/* / 302` 到首页。
- **玩家投稿自动审核**：新增 `functions/api/songs/_submission_review.js` 与 `_submission_store.js`；
  与「无效处理」共用 `invalid/verify.js` 的 `verifyOne` 判据（403/404 无效，200/206 有效，其余 unknown）；
  提交接口同步返回审核结果并在弹窗展示通过 / 退回 / 待人工数量（不做矿车与人为延时）。
  已存在 `songs_extra` 的 ID 不覆盖歌名分类，只清投稿行；隔离区 ID 不通过。
- **代码 / 仓库清理**：去掉矿车巡检的 CSS / HTML / JS；`invalid/_actions.js` / `_audit.js` 改名为
  `_invalid_actions.js` / `_invalid_audit.js`；删除未被引用的品牌设计稿 / 二维码 / 旧 SQL 文件。
- **纠错（原「信息」）**：玩家端入口改名「✏️ 纠错此ID / 纠错组ID」，「我的上报」标签「✏️ 纠错」；
  后台「✏️ 纠错管理」「✏️ 修改歌曲」。只改歌名 / 分类，弹窗里「涉及的 ID」只显示 ID（不带日期）；
  发布日期 / 收录日期只在宝库显示，不在纠错里修改。
- **音频发布日期**：`songs_extra` 新增 `published_at` 列（`migrations.sql` 第 11 组）；
  静态主库 + D1 的日期放在 `data/roblox_music_dates.json`（id → [官方发布日, 本站收录日]）；
  前台每个 ID 下方显示「发布 YYYY-MM-DD · 收录 YYYY-MM-DD」，拿不到官方日期显示「未知」。
  `/api/songs/list` 与 `/api/songs/export` 返回 `createdAt` / `publishedAt`，导出文件名保持原样：
  `admin_quarantine-时间.json` / `roblox_music-时间.json` / `sponsors-时间.json` / `thanks-时间.json` / `thanks-players-时间.json`。
- **备份**：`E:\.dsh\归档\2027-01-01-131909-织雾满穗-五项改版\before.zip`（git HEAD）+ `d1-before.json`。
