# SportsMeet — Agent 指南

> 面向所有 AI 协作工具的项目事实源(Claude Code 读 `CLAUDE.md`,其内容仅 `@AGENTS.md`)。
>
> **文档分两层**:本文件 = 每次会话都加载的核心(定位、术语、结构、不变量一句话摘要);[docs/agents/](docs/agents/) = 按主题拆分的**细则**。**改动某主题的代码前,必须先读 §5 路由表指向的细则**。代码结构、术语或不变量变化时,在同一改动里同步更新本文件与对应细则(§6)。

---

## 1. 项目概览

SportsMeet 是一款开源的**单机离线**田径与校园运动会编排软件:一台电脑完成「赛事 → 报名 → 编排 → 秩序册 → 录入成绩 → 排名 → 成绩册」全流程。

- **框架**:[mygo](https://github.com/egoist/mygo)(网页界面模式),深度使用其绑定、事件、SQLite 插件、对话框、打包与自动更新,不为替换框架做抽象层(用户要求)。
- **技术栈**:Go(版本以 `go.mod` 为准,本机较旧时 Go 自动下载对应工具链;业务全部在 Go)+ Bun + Vite + TypeScript + React 前端(跑在系统 WebView 中)。mygo 版本见 `go.mod` 与 `package.json`(`mygo-cli` / `mygo-runtime` 同版本)。
- **Go 模块**:`github.com/stmtc233/sportsmeet`;应用标识 `io.github.stmtc233.sportsmeet`。
- mygo 自带的 agent 技能在 `.agents/skills/`(`mygo install-skills` 更新),改 mygo 相关代码前可参考。
- **平台**:macOS 12+、Windows 10/11、Linux(amd64 / arm64)。
- **定位边界**(用户要求):只做单机;**唯一的对外接口是 MCP**(仅本机)。出网只有 mygo 自动更新。导入导出使用开放的交换格式([docs/interchange-format.md](docs/interchange-format.md));其他系统(如计时系统)写回成绩用成绩交换格式([docs/results-format.md](docs/results-format.md));打印样式可单独导出为样式文件([docs/print-style-format.md](docs/print-style-format.md))。

## 2. 术语 —— 必须严格区分,不得自创同义词

| 术语 | 代码标识 | 含义 |
|---|---|---|
| **赛事** | `meet` | 一次运动会 |
| **参赛单位** | `unit` | 学校 / 班级 / 代表队,运动员的所属 |
| **运动员** | `athlete` | 属于赛事,各项目共用 |
| **组别** | `CompetitionGroup` / `groupId` | 赛事内统一管理的参赛分类，常用于年级；单位可多组，运动员默认一组 |
| **性别认同** | `GenderIdentity` / `genderIdentity` | 可选个人资料：男 / 女 / 非二元 / 其他 / 不愿透露；未填与不愿透露分开，不决定参赛资格 |
| **参赛类别** | `CompetitionGender` / `competitionGender` | 运动员的默认报名类别（男子 / 女子 / 未指定）；项目与全能为男子 / 女子 / 混合，兼容字段仍叫 `gender` |
| **项目** | `event` | 一个单项 = 参赛类别(男子 / 女子 / 混合)+ 项目名(`discipline`)+ 可选组别引用(`groupId`) |
| **项目类型** | `EventKind` | `track` 径赛计时 / `relay` 接力 / `distance` 远度 / `height` 高度 / `count` 计次 / `score` 计分 |
| **队伍** | `team` | 属于一个队伍项目；接力队成员按棒次（`leg`）顺序排列 |
| **全能** | `combined` | 统一报名、汇总多个个人分项积分的比赛 |
| **分项** | `component` | 全能拥有的一个项目，有独立编排与原始成绩 |
| **积分** | `points` | 分项成绩按计分表换算的全能积分 |
| **团体总分** | `TeamScoring` | 项目最终名次换算团体得分，按参赛单位汇总 |
| **报名** | `entry` | 运动员或队伍进入某项目 |
| **报名登记表** | `entryform` | 下发给参赛单位填写、交回后导入的 xlsx;与打印的「报名表」(已有报名的名单)不同 |
| **轮次** | `round` | 预赛 / 次赛 / 半决赛 / 决赛;单轮项目只有一个轮次 |
| **组** | `heat` | 轮次中的一组(径赛一组一次起跑,田赛一组一起比) |
| **位置** | `slot` | 组内的起跑道次(分道项目)或顺序(不分道项目、田赛) |
| **成绩** | `result` / `mark` | 位置上的成绩;`mark` 为整数,计时毫秒、田赛毫米、计次次数、计分按小数位缩放 |
| **编排** | arrange | 把报名者排进组和位置;不用来指整个系统 |

「组」不叫「组次」;「项目」不叫「比赛项」。

## 3. 目录结构

```
SportsMeet/
├── AGENTS.md / CLAUDE.md / README.md / CHANGELOG.md(发布说明) / LICENSE(MIT)
├── main.go                  ← mygo 入口:窗口、Bind 各服务、MCP 开关、更新窗口;数据打不开时弹窗说明后退出
├── cmd/example-meet/        ← 将软件自带的完整示例赛事输出为 .meet.json（不读写用户数据库）
├── go.mod
├── mygo.config.ts           ← 应用名、标识、版本(唯一来源,Go 经 `mygo.App.Version()` 读取)、打包、更新来源与公钥;bindings 输出 src/mygo.ts
├── package.json · vite.config.ts · tsconfig.json · index.html
├── public/licenses/         ← 随前端构建复制的第三方图标许可
├── resources/
│   ├── icon.png             ← 1024×1024「跑道 S」应用图标
│   └── brand/               ← 品牌矢量母版、SVG / PNG / WebP / JPG / PDF / ICO / ICNS、视觉规范与交付包
├── internal/
│   ├── domain/              ← 实体、枚举、项目配置与全能规则、报名限制计数、独立的性别认同与参赛类别、时间规则与项目排序(纯数据 + 校验,无 IO)
│   ├── store/               ← SQLite 访问(mygo sqlite 插件,库文件 sportsmeet.db 在 mygo.PathUserData,迁移前的副本在同目录 backups/)
│   │   ├── migrations/      ← NNNN_名称.sql,嵌入二进制,启动时按序执行
│   │   ├── schema.sql       ← 当前完整结构快照
│   │   ├── read.go          ← 完整 / 日程轻量读取、项目范围与参与者查询
│   │   ├── overview.go      ← 项目计数、报名人数、报名限制计数与运动员索引查询
│   │   └── print_styles.go  ← 打印样式、版本、前置页与图片(样式与赛事两类图片)的查询与语句;图片列表默认不读数据
│   ├── arrange/             ← 自动编排(deal.go 快速选组、排道)、组序号、组指纹、晋级判定、运动员时间冲突检查;纯函数
│   ├── scoring/             ← 成绩解析与格式化、逐次汇总、排名、全能积分与总排名、团体计分与单位排名
│   ├── interchange/         ← 交换格式编解码与校验、与已有赛事的匹配;encode.go 逐记录输出 JSON,复用 scoring 校验逐次汇总;results.go 成绩交换格式的解码与校验;frontpages.go 前置页与赛事图片(v11)的校验
│   ├── entryform/           ← 报名登记表 xlsx 的生成与读取(纯计算,不碰 mygo)
│   ├── examplemeet/         ← 内置虚构赛事的确定性生成：1152 人、3 组别、93 个项目（含 18 个全能分项）、6 项全能、180 队；复用排名与晋级纯函数
│   ├── printstyle/          ← 打印样式的纯计算部分:版面参数与校验、CSS 与 HTML 清洗、CSP、前置页 Markdown、模板编译与限制、图片校验与 `asset:` 解析、样式文件编解码;不依赖其他包
│   ├── report/              ← 报名表 / 秩序册(含代表队名单、竞赛日程表)/ 成绩册(含团体总分表)/ 检录单 / 成绩记录表(HTML 模板);号码布待实现
│   │   ├── render.go        ← 样式(`Style`)与文档组装:head 顺序、封面 / 前置页 / 正文、清洗与图片解析
│   │   ├── source.go        ← 写样式的人读的内置模板源码、数据类型、CSS 变量与类名清单(由代码与样式表生成)
│   │   ├── sample.go        ← 各报表的样例数据,模板保存时在它上面试运行
│   │   └── base.css · default.css ← 页面与预览的必需规则 / 默认外观(读版面参数生成的 CSS 变量)
│   ├── service/             ← 唯一写入口:写锁、校验、操作日志(写入与只读查询)、变更通知;含项目预设、全能与计分规则、表格导入、报名限制提示、按运动员报名、报名登记表的导出与导入、各单位与组别的报名进度、总览的工作流汇总与侧栏角标、赛事设置、全赛事轮次表与批量自动编排、编排保存、排时间(单轮次 / 多轮次)、竞赛日程与冲突、成绩、并列裁定与实际开赛时间、检录单、成绩记录表、导入导出
│   │   ├── meet_template.go ← 沿用已有赛事的项目与赛制新建赛事，独立映射组别、全能与计分规则,并带上选用的打印样式、前置页与赛事图片
│   │   ├── print_style*.go  ← 打印样式的增改复制删除、版本与恢复、图片、样式文件导出导入;写入直接生效
│   │   ├── front_pages.go   ← 赛事前置页(Markdown)的增改删与排序
│   │   ├── print_render.go · print_data.go ← 合成渲染用的样式与带警告的渲染、报表数据与内置模板、接口说明 `PrintGuide`
│   │   ├── print_content_import.go ← 交换格式里前置页与图片的导入规划
│   │   ├── group*.go        ← 组别目录、归属建议与调整、运动员随单位组别联动、分组团体榜与打印
│   │   └── team_scoring*.go ← 团体总分查询、规则保存（MCP 另有预览确认）与界面数字输入解析
│   ├── mcp/                 ← MCP 服务与监听生命周期(仅 127.0.0.1,默认开启);print_tools.go 是打印样式、前置页、图片与报表数据的工具
│   ├── layers/              ← 分层测试:各包允许的依赖、纯计算包不碰 mygo、bind / mcp 不越过 service
│   └── bind/                ← 给前端的 mygo 服务 + `dataChanged` 事件(薄层,只转调 service,另加文件对话框与打印窗口);print_styles.go 是打印样式、前置页与选用样式的绑定
├── src/                     ← 前端(React)
│   ├── main.tsx · App.tsx   ← 入口;外壳(按阶段分组的侧栏 + 页面切换)
│   ├── mygo.ts              ← `mygo generate` 生成物,勿手改
│   ├── app/                 ← nav.tsx(页面路由状态、离开前确认、返回来源页)、ErrorBoundary.tsx(页面渲染出错时的退路)、app.css(外壳与页面布局,只用 token)
│   ├── design/              ← tokens.css、components.css、`St*` 组件、icons.ts、motion.tsx(滑动底板、进入范围、变化强调);经 index.ts 统一导出
│   ├── features/            ← meets/ overview/(总览:赛前 / 比赛 / 赛后三段工作流与下一步、按小时列出当天轮次与状态的赛程、可跳转的赛事结构图、赛事信息) setup/(赛事设置:赛事信息、报名限制、团体总分、编排与打印设置、选用打印样式、前置页与赛事图片、赛事文件) entries/(报名:组别 → 单位的树与运动员名单,登记表下发与回收、报名进度) groups/(赛事组别) units/ athletes/(含运动员对话框里的报名项目) events/(项目列表,含全能) event/(项目工作区:报名、队伍、组时间显示)combined/(全能)arrange/ rounds/(侧栏「编排」与「成绩」两页:全赛事轮次表、批量自动编排)schedule/(竞赛日程)results/ reports/(打印,`kinds.ts` 是分组的报表种类,`open.ts` 从其他页面按范围打开,样式警告条与按纸张分页) team-scoring/(团体总分) exchange/ ai-mcp/(AI/MCP 独立页、连接配置与支持的 Agent) settings/(应用设置:通用 / 打印样式 / 操作日志 / 关于;`print-styles/` 是样式的版面参数、图片、版本与导入导出) about/
│   └── lib/                 ← coalesce.ts(事件刷新合并)、useData.ts(读取与按键缓存)、viewState.ts(滚动位置与切换状态记忆)、action.ts、optimistic.ts(设置控件立即显示、依次保存)、errors.ts、labels.ts、wallTime.ts(日期 / 时刻输入拆合)
├── .agents/skills/          ← mygo 自带的 agent 技能
├── tests/ui/                ← Playwright 页面冒烟测试(模拟 mygo 桥接)
├── playwright.config.ts      ← 宽窄窗口与浅深色页面验证
├── scripts/check-design-system.sh   ← 前端棘轮检查(设计系统 + 绑定引用);基线 design-system-baseline.txt
├── scripts/generate-brand.mjs       ← 从品牌母版导出资源,同步应用与官网图标
├── scripts/website-downloads.mjs    ← 生成要发布的官网:复制 website/,把下载区换成最新 release 的链接;同名测试验证 Linux 架构匹配
├── website/                 ← 静态官网(index.html + styles.css,无构建;下载区在发布时替换)与使用文档 docs.html + docs.css;assets/ 里是应用界面截图(浅色 / 深色各一张,README 同样引用)与图标
├── .github/workflows/check.yml      ← CI:`bun run check`、绑定生成物比对、页面冒烟测试
├── .github/workflows/release.yml    ← 发布 release 后打三个系统的安装包、便携包与签名的更新文件,上传到该 release
├── .github/workflows/pages.yml      ← 发布工作流成功后或官网有改动时,把官网发布到 GitHub Pages
├── docs/
│   ├── brand-guidelines.md             ←「跑道 S」品牌设计规范与资源索引
│   ├── interchange-format.md          ← 交换格式规范(事实源)
│   ├── results-format.md              ← 成绩交换格式规范(事实源),schema/results-v1.schema.json · results-v2.schema.json · examples/sample-results.json · examples/sample-results-v2.json
│   ├── print-style-format.md          ← 打印样式文件、报表数据与排版约定规范(事实源),schema/print-style-v1.schema.json · examples/sample-print-style.smstyle.json
│   ├── schema/interchange-v1.schema.json · interchange-v2.schema.json · interchange-v3.schema.json · interchange-v4.schema.json · interchange-v5.schema.json · interchange-v6.schema.json · interchange-v7.schema.json · interchange-v8.schema.json · interchange-v9.schema.json · interchange-v10.schema.json · interchange-v11.schema.json · interchange-v12.schema.json
│   ├── examples/sample-meet.json
│   ├── performance.md · performance-results.json · performance-optimized-results.json ← 优化与压测对比
│   └── agents/                        ← 专题细则(§5)
├── testdata/interchange/              ← 编解码黄金文件
├── testdata/report/                   ← 报表黄金文件:默认样式的输出(default-*.body.html)与报表数据(data-v1.json)
└── testdata/print/param-rules.json    ← 版面参数范围的黄金文件,前端单测与页面测试读它
```

分层与数据流:

```
前端 src/ ──(mygo 绑定,src/mygo.ts)──▶ internal/bind ──▶ internal/service ──▶ store / arrange / scoring
MCP 客户端 ──(HTTP 127.0.0.1)──────────▶ internal/mcp  ──▶ internal/service
service 写入成功 ──▶ mygo 事件广播 ──▶ 前端合并后重新读取
```

## 4. 构建

```sh
bun install
bun run dev                          # mygo dev,打开应用窗口并热更新
bun run build                        # mygo build,产物在 build/<平台>/
bun run generate                     # 改了 Go 绑定后更新 src/mygo.ts
bun run brand:generate               # 从矢量母版导出品牌资源与应用 / 官网图标
bun run check                        # 提交前跑这一条:go vet、Go 单测、类型检查、前端与脚本单测、前端棘轮
bun run test:ui                      # 先 bunx playwright install chromium
```

`bun run check` 里的各项也可单独跑:`go test ./...`(含真实 SQLite)、`bun run test:web`、`bun run test:scripts`(官网发布脚本)、`bun run typecheck`、`scripts/check-design-system.sh`。CI 在此之外还比对 `src/mygo.ts` 与重新生成的结果,并跑页面冒烟测试。

本地只需验证能否打包时用 `bunx mygo build -skip-dmg -skip-notarize -skip-installer`。

发布:改 `mygo.config.ts` 的 `version` 并提交,在 GitHub 上发布标签为 `v<版本>` 的 release,`release.yml` 随即打包并把文件传到该 release;标签与版本不一致时工作流报错。每个系统一份安装包、一份便携包(解压即用,数据同样在用户数据目录):

| 系统 | 安装包 | 便携包 |
|---|---|---|
| macOS(通用) | `.dmg` | `-darwin-universal-portable.zip`(内含 `.app`) |
| Windows(amd64) | `sportsmeet-setup-….exe` | `-windows-amd64-portable.zip` |
| Linux(amd64) | `.deb`、`.rpm` | `-linux-amd64.tar.gz` |
| Linux(arm64) | `…_arm64.deb`、`….aarch64.rpm` | `-linux-arm64.tar.gz` |

发布说明写在 `CHANGELOG.md` 的 `## <版本>` 下;mygo 打包时将对应内容写入签名更新文件,GitHub release 使用同一份说明。

macOS 发布使用 Apple Developer ID Application 证书签署 `.app` 和 `.dmg`。mygo 先公证 `.app` 并附上凭据，再将它打入安装包、便携包与更新包，`.dmg` 也单独公证。GitHub Actions 从 `MACOS_CERTIFICATE`（Base64 编码的 `.p12`）、`MACOS_CERTIFICATE_PASSWORD`、`APPLE_ID`、`APPLE_TEAM_ID` 和 `APPLE_APP_PASSWORD`（应用专用密码）加载凭据。手动重建 macOS 包时，标签须包含 `mygo.config.ts` 中的签名配置。

同一次打包还上传各平台的更新文件:`update-<平台>.json`、`sportsmeet-<版本>-<平台>.tar.gz`、增量包、`install.sh` 与 `SHA256SUMS`。已安装的应用从最新 release 读 `update-<平台>.json`,所以 mygo 生成的文件不改名、不从 release 里删。

测试版的版本写成 `0.1.0-beta.1` 这样并勾选预发布:应用默认只检查正式版，用户可在「关于」开启「接收测试版」，选择持久保存；更新渠道规则见 [frontend.md](docs/agents/frontend.md)「设置页」。

更新用一对密钥签名:公钥在 `mygo.config.ts` 的 `updates.publicKey`,私钥是仓库的 Actions 密钥 `MYGO_UPDATER_PRIVATE_KEY`。换密钥后已安装的应用收不到更新,私钥要另行备份。

`resources/brand/` 是设计资料,经 `resourcesExclude` 不进安装包。

官网:`release.yml` 成功后,`pages.yml` 把 `website/` 发布到 GitHub Pages,下载区(`index.html` 里 `downloads:start` 与 `downloads:end` 之间)换成最新正式版的链接,还没有正式版时用最新的测试版;仓库里的 `index.html` 保持「即将发布」。链接按文件名匹配,改 `release.yml` 的文件名时同步改 `scripts/website-downloads.mjs`。本地预览:`gh api repos/stmtc233/SportsMeet/releases > /tmp/r.json && node scripts/website-downloads.mjs /tmp/r.json /tmp/site`。

Linux 下载链接按架构匹配 `.deb`、`.rpm` 与便携包;release 没有 ARM64 文件时只列 x86-64,有任一 ARM64 文件时要求三种包齐全。Linux 两种架构可在本机交叉打包:`bunx mygo build -platform linux/amd64,linux/arm64`。

---

## 5. 关键不变量与「改动前必读」

### 5.0 路由表

| 改动涉及 | 先读 |
|---|---|
| `internal/domain/`、`internal/service/`、`internal/scoring/`、报名 / 组 / 成绩 / 排名 / 晋级 / 删除 / 操作日志 | [domain.md](docs/agents/domain.md) |
| `internal/arrange/`、`src/features/arrange/` | [arrange.md](docs/agents/arrange.md) + [domain.md](docs/agents/domain.md) |
| 全能、分项、计分表、`src/features/combined/`、`internal/service/combined*.go` | [combined.md](docs/agents/combined.md) + [domain.md](docs/agents/domain.md) |
| 赛事组别、归属、按年级分榜、`internal/service/group*.go`、`src/features/groups/` | [groups.md](docs/agents/groups.md) + [domain.md](docs/agents/domain.md) |
| 团体总分、按单位计分、`src/features/team-scoring/`、`internal/service/team_scoring*.go` | [team-scoring.md](docs/agents/team-scoring.md) + [domain.md](docs/agents/domain.md) |
| `internal/mcp/` | [mcp.md](docs/agents/mcp.md) |
| 打印样式、前置页、赛事图片、`internal/printstyle/`、`internal/report/` 的样式与清洗、`src/features/settings/print-styles/` | [print-style.md](docs/agents/print-style.md) + [print-style-format.md](docs/print-style-format.md) + [mcp.md](docs/agents/mcp.md)「打印样式」 |
| `internal/interchange/`、导入导出、成绩文件导入(`service/results_import.go`) | [interchange-format.md](docs/interchange-format.md) + [results-format.md](docs/results-format.md) + [mcp.md](docs/agents/mcp.md)「导入」 |
| `internal/store/`、迁移、查询性能 | [storage.md](docs/agents/storage.md) |
| `src/` 代码结构、事件刷新、设置页、`internal/report/` 打印 | [frontend.md](docs/agents/frontend.md) |
| `src/design/`、新增或改写任何页面 UI、`scripts/check-design-system.sh` | [design-system.md](docs/agents/design-system.md) |
| 品牌标识、应用与官网图标、`resources/brand/` | [brand-guidelines.md](docs/brand-guidelines.md) + [design-system.md](docs/agents/design-system.md) |
| 新增或修改任何用户可见文案(界面、打印模板、错误提示)、写提交信息 | [copywriting.md](docs/agents/copywriting.md) |

### 5.1 全局

- **所有写操作只经 `internal/service`**:前端绑定与 MCP 共用同一组方法和校验,`bind/`、`mcp/` 不直接碰 `store/`;否则会绕过校验,界面也收不到变更事件。
- **包的依赖方向由 `internal/layers` 的测试把关**:新增包或新增依赖时,在它的分层表里登记并同步 §3。
- **业务规则只在 Go**:成绩解析与格式化、排名、晋级、项目名称组成、时间的校验与显示都在 Go,前端只调用(→ domain.md)。
- **打印的是预览排好的纸面**(纸张与边距来自打印样式):表格断开处的「续下页」/「（续）」与页眉页码由前端分页时画上并随之印出,不让 WebView 自己给 Go 的连续文档分页(→ frontend.md「打印」)。
- **打印样式是软件全局的,赛事选用其一**(用户要求):自定义 CSS、插槽与报表模板只由 AI 经 MCP 写,界面只改版面参数、图片、版本、导入导出,前置页属于赛事、可在界面编辑(→ print-style.md)。
- **自定义内容必须清洗,文档带 CSP**:CSS 与 HTML 只放行白名单、不联网不跑脚本;不为某个样式放宽,放宽的是整个应用的安全边界(→ print-style.md「安全」)。
- **新版本检测与安装用 mygo 的更新窗口**:默认检查正式版，「关于」可选择接收测试版并打开仓库；不能自更新时提供发布页入口，这是应用唯一的出网(→ frontend.md「设置页」)。
- **`src/mygo.ts` 是生成物**,不手改。
- **前端只有 `src/lib/` 与各 feature 的 `controller` / `data` 文件调用 Go**,其余文件只从 `src/mygo.ts` 引入类型;棘轮把关(→ frontend.md)。
- **页面只用 `src/design/` 的 `St*` 组件、token 与统一图标**;`scripts/check-design-system.sh` 棘轮把关,基线只减不增(→ design-system.md)。
- **共享控件支持键盘与读屏**：下拉框与分段控件管理焦点，表格提供原生行操作按钮、具名勾选与完整行号，字段错误关联输入并在提交失败后聚焦，文字和焦点遵守对比度要求，读屏专用文本不撑出整页滚动条（→ design-system.md）。
- **数字一律等宽**,界面与打印模板都设 `tabular-nums`(→ design-system.md)。
- **圆角用 `superellipse(1.78)` 平滑轮廓**,胶囊、圆形与开关显式 `round`(→ design-system.md)。
- **动效只用 `--st-motion-*` token**,只动透明度、位移与颜色(棘轮把关),不推迟下一次点击;悬停立即切换,只有新加入的内容播进入动画;对话框只有进入动画,录入格不加动画,减少动态效果时归零(→ design-system.md「动效」)。
- **总览是赛事的第一页**:侧栏第一项,进入赛事默认打开;工作流分赛前 / 比赛 / 赛后三段,各步骤的完成判定、下一步、赛程(按小时分行、轮次状态、已过开始时间、下一场与「现在」)与赛事结构只在 Go(`service.Overview`),前端只显示,步骤行、打印入口、赛程的轮次与结构图的节点跳到它所在的页面与位置(→ frontend.md「总览」)。
- **侧栏按阶段分组**(赛前:赛事设置、项目、报名、日程、编排 / 比赛:成绩、团体总分 / 输出:打印),入口旁的角标由 Go 的 `Overview.badges` 给出;日程的「待排」与「冲突」分别显示。项目与全能工作区返回进入它的页面,返回目标只由 `nav.tsx` 的 `go` 自动记录(→ frontend.md「导航」)。
- **先定赛程、晋级后编排**：全部已创建轮次都计入排时间待办，与报名、组和晋级名单无关；有组时全部组都有生效时间才完成。总览区分「首轮编排」与「晋级编排」，后者按实际晋级者是否全部排入判断；轮次时间与编排状态独立，晋级编排保留赛前轮次时间（→ frontend.md「总览」、arrange.md「竞赛日程」）。
- **切页不跳动**:读取结果按键缓存、回到页面先显示上次结果;滚动位置与页内选择经 `lib/viewState.ts` 记住;读取中不显示空列表占位(→ frontend.md「视图状态」、design-system.md「交互约定」)。
- **品牌标识为「跑道 S」**,母版在 `resources/brand/source/`,运行 `bun run brand:generate` 统一导出各格式并同步应用与官网图标(→ [品牌规范](docs/brand-guidelines.md))。
- **界面文字默认不写**:删掉后用户仍能操作、看懂状态的字就不加(→ copywriting.md)。

### 5.2 领域与编排 → [domain.md](docs/agents/domain.md) · [arrange.md](docs/agents/arrange.md)

- 赛事列表可「创建示例赛事」：按需创建完整虚构赛事的独立副本，不在启动时自动写入；经 service 复用交换格式校验与 ID 映射，一个事务、日志和通知完成（→ domain.md「内置示例赛事」）。
- 新建赛事可沿用已有赛事的组别、项目配置、轮次与晋级规则、全能及计分规则，全部引用独立新建，不带参赛数据和时间；选用的打印样式、前置页与赛事图片一并沿用（→ domain.md「沿用项目与赛制新建赛事」）。
- 前置页（Markdown）与赛事图片属于赛事、不属于样式，换样式不丢；赛事选用的样式只由 `SetMeetPrintStyle` 改，`SaveMeetSettings` 不碰它；使用中的样式被删除时赛事读作默认样式（→ print-style.md）。
- 项目 = 一个单项,必带参赛类别与项目名、必属于赛事;男女、不同距离不得混在一个项目。
- 运动员的性别认同与参赛类别独立，所有报名匹配和提示只看参赛类别；改任一字段不动已有报名、编排与成绩。旧性别迁移为参赛类别，性别认同留空；默认打印与成绩交换不输出性别认同，完整赛事交换 v12 保留两字段（→ domain.md）。
- 运动员属于赛事,经报名进项目;排进位置即自动报名,取消报名不动已排位置;运动员对话框可一次设定其个人项目报名;学号 / 号码布赛事内唯一。
- 报名登记表每单位一份 xlsx(有组别时可每组别一份,每行填参赛单位)、格式固定:个人项目写全名只打 √,接力与集体项目按队填;导入不用对应列,同一张表重复导入不新建,单位已有的队伍不改;入口是侧栏「报名」页,同页的树按组别与单位列出报名进度;只在界面导入,AI 读文件后经 MCP 写入(→ domain.md「报名登记表」)。
- 报名限制(每人限报项数、单位每项限报人数 / 队数)只提示不拦截;个人项目与全能各计一项,队伍项目不计个人项数,计数是 `domain` 纯函数(→ domain.md「报名限制」)。
- 成绩 `mark` 存整数(计时毫秒、田赛毫米、计次次数、计分按精度缩放),并列同名次、下一名顺延。
- 高度按试跳格录入，单键记一次、光标留在本格(用户要求),Go 预览标出下一跳；Go 预览与校验顺序及跨高度连续失败；过程保存后由「结束录入」确认整组，全部位置确认后才计算晋级，草稿跨轮次保留(→ domain.md、frontend.md)。
- 位置在分道与分道后抢道项目中表示起跑道次,在不分道项目和田赛中表示顺序;同一轮次里一人只占一个位置,组名只存自定义名称。
- 常用项目预设只提供初始配置;起跑方式、跳跃 / 投掷与建议棒数独立保存,已有数据不按项目名推断。
- 有成绩的组锁定,不能删除、不被自动编排覆盖;判定只有 `HeatFacts.KeepReason` 一处。
- 编排页草稿一次保存,每组带指纹、只提交改过的组;数据按指纹合并,位置规则变化时重建草稿,不弹冲突框。
- 自动编排只排未分组的人、只追加新组;随机带 `seed` 可复现。
- 侧栏「编排」页可勾选多个轮次一次自动编排,各项目按自己的每组人数,预览后提交,只追加新组(→ arrange.md「批量自动编排」)。
- 逐组排时间只改选中轮次(一个,或按请求顺序连排的多个,顺序可调、可留轮次间隔)未比赛的组,间隔同时写为预计用时,界面与 MCP 共用预览和确认提交,数据变化须重新预览。
- 日程页批量排时间默认设置轮次开始时间，空轮次也可选；`ScheduleRequest.mode=rounds` 只改轮次时间，`intervalMinutes` 为相邻轮次开始时间间隔。逐组模式留空或 `heats`，沿用上一条规则；两种模式都先预览后保存（→ arrange.md「排时间」）。
- 同一运动员两组时间重叠或间隔不足最短休息时间(赛事设置)即为冲突,只提示不拦截任何保存(用户要求);队伍展开为队员,全能分项参与,检查是 `arrange` 的纯函数;编排页按草稿(含未保存改动)经 Go 只读入口计算(→ arrange.md「冲突检查」)。
- 日程人数:有组的轮次是排进组的人数,还没有组的首个轮次是报名人数,队伍按队员计;秩序册日程表只印已安排时间的轮次(→ arrange.md「竞赛日程」)。
- 轮次有开始时间,组只存单独指定的时间与预计用时;组的生效时间 = 单独时间,没有则沿用轮次,显示、排序、打印都用生效时间,结束时间 = 生效时间 + 预计用时(→ domain.md「时间」)。
- 轮次开始时间直接写入、不进组指纹与草稿;时间不在赛事日期内只提示不拦截,判断只在 service,界面与 MCP 共用。
- 组的实际开赛时间在第一次写入成绩时自动记录,可手动修改或清除;不进组指纹、不影响锁定,清空成绩不清它(→ domain.md「时间」)。
- 报名表按项目列出全部报名者，未编排也可打印；队伍含有序成员，全能只印统一名单（→ frontend.md「打印」）。
- 秩序册的代表队名单按参赛单位、参赛类别、号码列出运动员,只打印部分项目时只列这些项目的参赛者(→ frontend.md「打印」)。
- 秩序册可选紧凑排版:个人项目的运动员并排、一行排到放不下为止,每人一块不换行,栏宽由 Go 估算对齐,队伍项目仍用表格(→ frontend.md「打印」)。
- 检录时间 = 生效计划时间 − 检录提前时间(赛事设置,默认 20 分钟,0 不显示),不存储,只印在检录单上。
- 成绩记录表每组一张空白表供裁判手写,栏目由项目类型与已保存的配置决定,不印已录入的成绩(→ frontend.md「打印」)。
- 每个项目有一个决赛,之前可加预赛、次赛、半决赛各至多一个,各带晋级规则;名次与 `Q` / `q` 在每次写成绩时由 Go 重算并存储,晋级只读成绩。
- 并列由裁判在界面裁定先后,裁定随成绩存储、只在全组都有裁定时生效,同一份裁定决定组内名次、`Q` / `q` 与总排名,成绩一改即失效;MCP 不能裁定(用户要求,→ domain.md「并列裁定」)。
- 队伍按队报名、编排和录成绩;同一项目一人只属一队,已有比赛记录的队伍锁定名单(→ domain.md)。
- 全能拥有独立分项并统一报名,积分与总排名由原始成绩和保存的计分表计算,规则修改须预览确认(→ [combined.md](docs/agents/combined.md))。
- 时间分日期、计划时间(本地到分钟、无时区,用户要求)、记录时间(毫秒,按本机时区显示)三种,校验、运算与显示只在 `domain` 的时间规则(→ domain.md「时间」)。
- 项目列表按显示日子(最早计划时间的日子,没有时间才用项目日期)→ 最早计划时间 → 创建顺序排列,全能分项保持原顺序;导出保持创建顺序。
- 组别在赛事内统一管理，在「报名」页的「组别 → 单位」树里增改排序删除，组别下拉可就地新建；项目与全能按 `groupId` 引用；界面改组别、删除组别直接生效，只改引用与显示名称，报名、编排与成绩不变（→ [groups.md](docs/agents/groups.md)）。
- 运动员的组别跟着单位：始终是单位组别之一，单位只有一个组别即归入它；单位改组别时运动员随之调整，运动员选单位没有的组别时单位一并加入，各写入口同一事务联动（→ groups.md「实体与归属」）。
- 团体总分按已完成的决赛总排名或全能总排名计分、按组别内的参赛单位分别汇总，接力按队计一次、分项不重复计分，总分相同直接并列（用户要求）；界面保存规则直接生效，MCP 须预览确认（→ [team-scoring.md](docs/agents/team-scoring.md)）。
- 团体总分可切换为奖牌榜（`mode=medals`）：第 1、2、3 名得金、银、铜牌，并列同得，单位按金牌优先（或奖牌总数优先）排序、同数并列，与积分共用项目完成口径、分组榜与打印（→ team-scoring.md「奖牌榜」）。
- 每个写操作写操作日志(来源 `ui` / `mcp` / `system`),日志失败不影响业务;设置页只读查看,分页读取。

### 5.3 MCP → [mcp.md](docs/agents/mcp.md)

- 默认开启（用户要求），独立「AI/MCP」入口在开启时高亮；只监听 `127.0.0.1`，使用独立令牌并拒绝非本机 `Origin`。
- MCP 沿用项目与赛制新建赛事走 `preview_create_meet → create_meet`，确认指纹覆盖来源定义与赛事列表，同一确认只能新建一次（→ domain.md）。
- MCP 可以写成绩(用户要求):空位直接写,覆盖已有成绩须预览确认;名次由 `scoring` 重算,不能直接指定。
- 批量改动与删除走「预览指纹 + `confirmed=true`」,提交时持 service 写锁重算比对，再事务写入;有成绩的数据 MCP 不能删。界面不走这套确认,只对删除弹确认框。**例外(用户要求)**:打印样式、前置页与图片的写入与删除(界面与 MCP 都是)直接生效、不预览确认,靠每个样式最近 30 个版本回退(→ print-style.md)。
- 日程与冲突只读查询(`get_schedule`、`list_conflicts`);多轮次连排扩展 `preview_schedule` / `schedule_heats` 的 `rounds`,原单轮次参数照常可用;`set_heat_time` 带组指纹逐组改时间,不动位置与成绩。
- 打印样式相关工具(`save_print_style`、`render_report` 带 `warnings` 与 `draft`、`get_report_data` 等)见 mcp.md「打印样式」;接口说明 `guide` 由代码与样式表生成。
- 不内置云模型。

### 5.4 数据与交换格式 → [storage.md](docs/agents/storage.md) · [interchange-format.md](docs/interchange-format.md)

- 单一写连接 + 固定 4 个只读连接;service 持写锁完成「读 → 校验 → 一批写入」,不在 service 之外写库;列表查询次数不随组数增长。
- 迁移只追加,已发布的迁移文件不再修改;同步 `schema.sql`。
- 已有数据的数据库在迁移前先复制到 `backups/`,复制失败就不迁移。
- 外键所在的列都建完整索引；运动员的规范化检索键按 `domain.NormalizeText` 维护，号码布 / 学号的唯一性只由 service 校验，不建唯一索引。
- 交换格式改字段即 bump `version`;读取方能读所有已发布版本,写出总是最新版本。v12 拆分运动员参赛类别与性别认同，兼容读取 v1–v11 的旧性别；v11 起带前置页与赛事图片,打印样式本身不进交换格式、有自己的样式文件与版本(→ print-style-format.md)。
- 图片以 BLOB 存在 `print_style_assets` 与 `meet_assets`;列表查询只读名称、类型、大小与指纹,不读数据,渲染才读且仅当内容引用了 `asset:`(→ storage.md)。
- 成绩交换格式按组 ID 与运动员 / 队伍 ID 写回计时项目成绩,ID 不在组内时按学号 → 号码布 → 姓名在组内核对;成绩文件 v2 可附已有下一轮的晋级编排，复用轮次与稳定组 ID、不同编排拒绝覆盖；名次与晋级标记仍按界面录入的同一套规则重算涉及的轮次,只增改不删成绩;版本号与交换格式各自独立(→ results-format.md)。

### 5.5 文案与提交 → [copywriting.md](docs/agents/copywriting.md)

- 文案只写用户要知道的结果与下一步;标题 / 按钮 12 字,副标题一行 20 字,对话框 2 句 60 字,提示条 15 字。
- 中文全角标点,数字、成绩、时间保留半角;引用界面名称加「」。
- 回复用户一律用中文(用户要求)。
- 用户没确认就不提交(用户要求);提交信息 `type(scope): 摘要`,正文 3–8 条,最后一条注明同步的文档。

### 5.6 未实现与后续计划

当前已实现:沿用已有赛事的项目与赛制新建赛事、总览(赛前 / 比赛 / 赛后三段工作流与下一步、按小时列出当天轮次与状态的赛程、可跳转的赛事结构图、赛事信息)、基础数据(赛事、参赛单位、运动员含表格导入、项目含 35 个预设与自定义配置、按单位或按运动员报名与报名限制提示)、编排(预赛 / 次赛 / 半决赛 / 决赛、自动编排、手动调整、草稿保存、全赛事批量自动编排、排时间与多轮次排时间)、比赛日按时间排列的成绩页与「下一场」、竞赛日程页与运动员时间冲突提示、秩序册代表队名单与竞赛日程表、统一的时间规则(项目按时间排序、组与成绩修改时间显示、报表打印时间)、计时 / 田赛 / 计次 / 计分成绩录入与排名晋级、并列名次的人工裁定、普通队伍项目、全能分项与积分总排名、赛事统一组别与批量归属整理、按组别分榜的团体总分与规则预览确认及打印、报名登记表下发与回收导入、报名表、秩序册、成绩册、检录单与成绩记录表打印、组的实际开赛时间、交换格式导入导出、赛事设置(编排与打印选项按赛事保存)、打印样式(版面参数、自定义 CSS 与模板由 AI 经 MCP 写、图片、版本回退、样式文件导入导出、赛事选用)与赛事前置页、AI/MCP 独立页与应用设置(通用 / 打印样式 / 操作日志 / 关于)、新版本检测与更新、本机 MCP 查询与写入、宽窄窗口页面冒烟测试。验证范围见 [docs/verification.md](docs/verification.md)。以下按优先级排列,做完一项就从这里删掉,并在 §3 与对应细则里写成现状。

排序依据:先让学校能装上、能办完一场校运会,再补规则细节与打磨。

**第一优先:首次发布**

学校的电脑多为 Windows,没有安装包就没有用户;现场流程没有在原生窗口里完整走过,问题只会在比赛当天暴露。

1. Windows 的运行、文件对话框、打印与打包。
2. 原生 WebView 里走完一场完整赛事:手动拖放、田赛逐次录入的键盘操作、800 宽窗口、实际纸张分页(含打印样式的 A3、横向等非 A4 纸张);浏览器 1280 / 800、浅色 / 深色已由自动测试覆盖。
3. Windows 安装包系统签名。实际验证 GitHub 上的 macOS 签名公证发布与应用内更新。

**第二优先:校运会必备**

4. **号码布**:按参赛单位分段自动编号,打印号码布。

**第三优先**

5. **风速录入**:径赛整组风速、远度逐次风速(数据可随交换格式保留,成绩记录表已留栏,界面未提供)。
6. **破纪录标记**:赛事纪录表与成绩册标注(交换格式不含,需要时加字段并 bump 版本)。
7. 奖状打印。
8. 编排页:组卡片标题拖动排序;窄窗口下名单收为侧面板。
9. Linux 的运行、文件对话框、打印与打包。

---

## 6. 维护规则(给 AI 自己看)

同一个改动里必须同步文档的情形:

1. 增删 / 重命名包、重要文件、顶层目录、构建配置 → §3 / §4。
1. 改术语或实体层级 → §2 与 domain.md。
2. 改交换格式 → interchange-format.md、JSON Schema、示例与 `testdata/interchange/` 黄金文件;改成绩交换格式 → results-format.md、`results-v2` Schema 与示例,并通知写出方(SyncTrack 服务端 `internal/sportsmeet/export.go`)。
2. 改打印样式文件、报表数据(`report` 的 `Book` 等导出字段与 json 名)或排版约定 → print-style-format.md、`print-style-v1` Schema 与示例;报表数据变化须 bump `report.DataVersion` 并新增 `testdata/report/data-vN.json`。
3. 新增 / 废弃 / 修改不变量 → 在对应细则写完整规则,并在 §5 加 / 改**一句话摘要**;新主题建新细则并登记到 §5.0 路由表。
4. 改用户能看到的操作、按钮名称、默认值或页面 → `website/docs.html` 使用文档的对应章节。

写作约定(文档与代码注释都适用):

- 本文件只放「每次会话都必须知道」的内容,§5 每条一句话;完整约束、原因与后果放细则。
- **只写现状**:当作「现在的设计本来就是这样」来写,不写演变过程 —— 不出现「原先 / 以前 / 旧版 / 曾经 / 不再 / 改为」、日期、版本沿革;已删除的代码与设置不留痕迹。改动过程只写进提交信息。
- **约束 = 做法 + 后果**:只在错误做法看起来很自然时才写「不要 X」,并写明 X 会导致什么;写不出后果的约束删掉。
- 产品取舍标明「用户要求」,与技术约束区分:前者不自行推翻;后者原因不再成立就直接改设计,同一改动里改写或删掉对应约束。
- 用户机器上已有的数据(旧数据库、旧版本交换文件)的读取兼容是现行约束,照写。
- 同一条规则只在一个细则里写全,其他地方一句话 + 链接。
- 以代码为准、文档跟随,但不允许只改代码不改文档。发现文档与代码不一致时,先告诉用户哪里不一致,再决定改哪边。
