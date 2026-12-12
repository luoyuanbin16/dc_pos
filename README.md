# 门店点餐系统（dc-pos）

一套完全离线运行的门店点餐 / 收银桌面应用，基于 **Electron + Vue 3** 构建。点餐、结账、菜品维护、营业统计与成本统计都在本机完成，数据保存在本地 SQLite 文件中，无需联网、无需后端服务。

- 应用名称：门店点餐系统
- 包名：`dc-pos`（`package.json` 中 `private: true`）
- 窗口默认尺寸：1440 × 900（最小 1120 × 720）

## 功能模块

| 模块 | 路由 | 主要能力 |
| --- | --- | --- |
| 登录 | `/login` | 账号密码登录、会话保持（`sessionStorage`）、按角色跳转到第一个可访问菜单 |
| 餐桌点餐 | `/tables` | 桌台卡片（空闲 / 已预订 / 就餐中）、按区域筛选、桌台汇总统计 |
| 点餐详情 | `/order/:tableId` | 按分类与关键词选菜、加减数量、菜品备注、下单 / 加菜下单、点菜单打印、退菜减量、免单、换桌、并桌、取消订单、下单记录 |
| 菜单管理 | `/menu` | 分类增删改与排序、菜品增删改、菜品图片、起售 / 停售切换、菜品排序 |
| 餐桌管理 | `/tables-manage` | 桌台增删改（编号、区域、座位数）、区域管理、预订与取消预订 |
| 收银结账 | `/checkout` | 待结账 / 历史账单、日期区间与单号桌台筛选、整单折扣、菜品免单与退菜、现金 / 微信 / 支付宝 / 银行卡结账、找零、结账小票打印、取消订单、整单退单 |
| 营业统计 | `/stats` | 按营业日统计营业额、订单数、客单价、菜品份数、优惠金额；营业额趋势图、支付方式占比、分类销售、热销菜品 TOP 8、导出 CSV |
| 成本统计 | `/cost` | 支出记录（房租、水费、电费、食材采购、消耗品、人工、其他）、日期区间筛选与分类汇总 |
| 用户与权限 | `/users` | 账号增删改、启用 / 停用、重置密码、角色增删改、按角色配置可访问菜单与操作权限 |
| 系统设置 | `/settings` | 营业日结算时间、小票抬头、纸张宽度、打印机选择、自动打印、静默打印、导航菜单排序、打印测试小票 |

### 订单与桌台规则

- 订单状态：`open`（进行中）、`settled`（已结账）、`cancelled`（已取消）、`refunded`（已退单）。
- 订单号格式为 `YYYYMMDD-序号`，如 `20261212-001`。
- 桌台状态由订单与预订共同决定：存在进行中订单 → 就餐中；否则有预订 → 已预订；否则空闲。
- 金额计算：小计 `subtotal` 为菜品单价 × 数量；免单金额 `compAmount` 从应付中扣除；折扣作用于「小计 − 免单」；现金结账记录实收与找零，非现金支付实收等于应收。
- 换桌只能转移到空闲桌台；并桌会把当前订单菜品合并到目标桌的进行中订单，并将原订单标记为已取消。
- 退单只允许对已结账订单操作，退单后不计入营业统计。

## 界面预览

以下截图取自实际运行的应用界面，页面内容会随本地经营数据变化。

### 餐桌点餐

![餐桌点餐](docs/screenshots/02-tables.png)

### 点餐与加菜

![点餐详情](docs/screenshots/03-order.png)

### 菜单管理

![菜单管理](docs/screenshots/04-menu.png)

### 收银结账

![收银结账](docs/screenshots/06-checkout.png)

### 营业统计

![营业统计](docs/screenshots/07-stats.png)

## 技术栈

| 类别 | 选型 | 说明 |
| --- | --- | --- |
| 桌面容器 | Electron `^33.3.1` | 主进程负责窗口、数据库、打印与图片协议 |
| 前端框架 | Vue `^3.5.13` | 全部为 `<script setup>` 组合式 API，未使用 TypeScript |
| 路由 | vue-router `^4.5.0` | Hash 路由（`createWebHashHistory`） |
| 状态管理 | 自研响应式 Store | `src/store.js` 使用 Vue `reactive` + `watch` 深度监听，无 Pinia / Vuex |
| 数据库 | sql.js `^1.17.0` | 主进程内运行 SQLite（WASM），数据落地为单个 `.sqlite` 文件 |
| 构建 | Vite `^6.0.7` + `@vitejs/plugin-vue` `^5.2.1` | 输出到 `dist/`，`base: './'` |
| 开发辅助 | concurrently `^9.1.2`、wait-on `^8.0.2` | 并行启动 Vite 与 Electron |
| 样式 | 原生 CSS | 集中在 `src/styles.css`，无 UI 组件库 |

## 系统架构

```
┌──────────────────────────── Electron 主进程（electron/main.cjs） ────────────────────────────┐
│  BrowserWindow（无菜单栏，contextIsolation + sandbox，禁用 nodeIntegration）                  │
│  IPC：db:load / db:save / image:pick / print:html / print:printers                           │
│  数据库：electron/db.cjs（sql.js）→ pos-data.sqlite                                          │
│  图片：electron/image-protocol.cjs → pos-img://image/<文件名>（文件存于 userData/images）     │
│  打印：隐藏窗口加载 HTML → webContents.print（可静默、可指定打印机）                          │
└──────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                           │ contextBridge 暴露 window.posApi
┌──────────────────────────────────────────┴──────────────────────────────────────────────────┐
│ 渲染进程（src/）                                                                              │
│  main.js → initStore() → App.vue + router.js                                                 │
│  视图层 src/views/*.vue  ←→  业务与数据 src/store.js  ←→  工具 src/lib/*.js                   │
│  保存策略：数据变更后 250ms 防抖，将完整数据快照通过 IPC 交给主进程整库重写                     │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

关键实现位置：

- 窗口创建、数据库初始化、IPC 注册：[electron/main.cjs](electron/main.cjs)
- 预加载桥接（仅暴露 5 个方法）：[electron/preload.cjs](electron/preload.cjs)
- 建表、读取整库、整库覆盖写入：[electron/db.cjs](electron/db.cjs)
- 菜品图片自定义协议：[electron/image-protocol.cjs](electron/image-protocol.cjs)
- 业务数据与全部操作方法（下单、结账、统计基础数据等）：[src/store.js](src/store.js)
- 路由与登录守卫：[src/router.js](src/router.js)
- 小票 / 点菜单 HTML 生成与打印调用：[src/lib/receipt.js](src/lib/receipt.js)

### 数据流说明

1. 应用启动时主进程打开 `pos-data.sqlite`，执行建表语句并补齐旧版本缺失的列。
2. 渲染进程调用 `db:load` 读取整库。若数据库从未写入过业务数据（缺少 `settings._initialized` 标记），主进程返回 `null`，前端写入种子数据。
3. 所有增删改只修改前端内存中的 `db` 对象；`watch` 捕获变化后 250ms 防抖，序列化完整快照并调用 `db:save`。
4. 主进程在事务中清空并重写全部业务表，再用 `export()` 导出文件字节，先写 `.tmp` 再重命名，保证落盘原子性。
5. 左侧栏的保存状态会实时显示「正在本地保存 / 数据已保存 / 保存失败」。

### 登录、密码与权限

- 密码使用 Web Crypto 的 **PBKDF2-SHA256**，迭代 120000 次、16 字节随机盐、32 字节派生密钥，存储格式为 `pbkdf2$迭代次数$盐$哈希`（Base64）。见 [src/lib/auth.js](src/lib/auth.js)。
- 登录态保存在 `sessionStorage` 的 `dc-pos-session` 中，关闭窗口后失效。
- 角色包含两组配置：
  - 可访问菜单：`tables`、`menu`、`table-manage`、`checkout`、`stats`、`cost`、`users`、`settings`。
  - 操作权限：`checkout`（结账收款）、`comp`（菜品免单）。
- 内置「店长」角色（`id = admin`）固定拥有全部菜单与权限，不可删除、不可裁剪权限，仅可改名；系统始终要求至少保留一个启用状态的店长账号。
- 内置默认角色还包括「收银员」「服务员」，可自行新增角色。

## 数据存储

### 文件位置

| 内容 | 位置 |
| --- | --- |
| 业务数据库 | 程序根目录下的 `pos-data.sqlite`（开发运行时为项目根目录，安装版为安装目录，免安装版为解压目录） |
| 菜品图片 | Electron `userData/images/` 目录 |
| 旧版数据库迁移 | 若程序根目录没有数据库而 `userData/pos-data.sqlite` 存在（旧版本曾把数据库放在用户数据目录），启动时自动复制回来 |

> 业务数据库始终跟程序放在一起，方便整个目录拷走备份。安装版由安装程序显式保留它：升级与卸载只清理程序文件，`pos-data.sqlite` 会留在安装目录里（见 [build/installer.nsh](build/installer.nsh) 的 `customRemoveFiles` 宏）。

数据库中包含以下表：`settings`、`users`、`roles`、`expenses`、`categories`、`dishes`、`areas`、`tables`、`orders`、`order_items`、`order_submissions`、`order_submission_items`。

主要字段约定：

- `settings` 为键值表，键包括 `storeName`、`address`、`phone`、`dayCutoff`、`receiptWidth`、`receiptFooter`、`printerName`、`autoPrint`、`silentPrint`、`navOrder`，另有内部标记 `_initialized`。
- `dishes.image` 保存图片文件名；`orders` 保存金额、支付方式、各阶段时间戳；`order_submissions` 记录每次下单、免单、退菜动作，`order_submission_items` 记录对应菜品明细。
- `roles.menus` 与 `roles.permissions` 以 JSON 字符串存储。

### 营业日

系统设置中的「营业日结算时间」（默认 `00:00`）用于划分营业日：早于该时间点的订单计入前一天。收银页的「今日已结」、营业统计的日期区间均按此规则计算（见 [src/lib/utils.js](src/lib/utils.js) 中的 `businessDateKey`）。

### 浏览器调试模式

如果直接以浏览器方式打开 Vite 页面（没有 `window.posApi`），应用会自动降级：数据存到 `localStorage` 的 `pos-data`，打印改为新开窗口调用系统打印，菜品图片以 Base64 形式保存。这只是调试用途，正式使用请运行 Electron 应用。

## 目录结构

```
├─ electron/
│  ├─ main.cjs              # 主进程：窗口、IPC、数据库与打印
│  ├─ preload.cjs           # contextBridge 暴露 window.posApi
│  ├─ db.cjs                # sql.js 建表 / 读取 / 整库写入 / 旧库字段升级
│  ├─ install-mode.cjs      # 判断 dev / 安装版 / 免安装版
│  ├─ updater.cjs           # 自动更新：检查 / 下载 / 安装（两种形态分流）
│  ├─ portable-update.cjs   # 免安装版：拉 metadata、下载校验、拉起更新助手
│  ├─ portable-update.ps1   # 免安装版替换脚本：备份、解压覆盖、回退、重启
│  └─ image-protocol.cjs    # pos-img:// 菜品图片协议
├─ src/
│  ├─ main.js               # 入口：initStore + initUpdater + 挂载 Vue
│  ├─ App.vue               # 应用外壳：侧边栏、登录态、修改密码、更新提示条
│  ├─ router.js             # Hash 路由与登录 / 菜单权限守卫
│  ├─ store.js              # 全部业务数据、操作方法与自动保存
│  ├─ styles.css            # 全局样式
│  ├─ components/           # 通用弹窗、图标、小票 / 点菜单 / 退菜弹窗
│  ├─ lib/
│  │  ├─ auth.js            # PBKDF2 密码哈希与校验
│  │  ├─ nav.js             # 导航菜单定义与排序
│  │  ├─ receipt.js         # 58/80mm 小票 HTML 与打印
│  │  ├─ updater.js         # 渲染进程更新状态与操作封装
│  │  └─ utils.js           # 金额、日期、营业日等工具函数
│  └─ views/                # 各功能页面（共 10 个视图）
├─ .github/workflows/build.yml  # GitHub Actions：Windows 打包与发布
├─ build/installer.nsh      # NSIS 自定义脚本：卸载/升级保留 pos-data.sqlite
├─ scripts/after-build.cjs  # 打包后生成免安装版更新元数据 portable.json
├─ electron-builder.yml     # 打包配置（NSIS 安装包 + zip 便携版 + GitHub 更新源）
├─ index.html               # 渲染进程入口 HTML
├─ vite.config.js           # Vite 配置（127.0.0.1:5173）
├─ package.json
├─ release/                 # 打包产物（已 git 忽略）
└─ dist/                    # 构建产物（已 git 忽略）
```

## 安装与运行

### 环境要求

- Windows（打印、静默打印等能力依赖系统打印机）
- Node.js 与 npm（`package.json` 未固定 Node 版本，建议使用当前 LTS）
- 首次安装依赖需联网，安装完成后可离线运行

### 安装依赖

```powershell
npm install
```

### 开发模式

```powershell
npm run dev
```

该命令通过 `concurrently` 同时启动 Vite 开发服务器（`http://127.0.0.1:5173`）和 Electron；Electron 会等待端口就绪后以 `--dev` 参数加载开发地址，开发模式下可按 `F12` 打开开发者工具。

### 构建前端

```powershell
npm run build
```

使用 Vite 将渲染进程构建到 `dist/`（构建前自动清空目录）。

### 以生产模式启动

```powershell
npm start
```

等价于 `npm run build && electron .`，Electron 加载 `dist/index.html`。

### 打包 Windows 安装包与便携版

```powershell
npm run dist:win
```

等价于 `npm run build && electron-builder --win --publish never`，产物输出到 `release/`：

| 文件 | 说明 |
| --- | --- |
| `dc-pos-<版本>-win-x64.exe` | NSIS 安装包（可选安装目录、创建桌面与开始菜单快捷方式） |
| `dc-pos-<版本>-win-x64.zip` | 免安装便携版（解压即用） |
| `dc-pos-<版本>-win-x64.exe.blockmap` | 增量更新差分文件 |
| `latest.yml` | 安装版自动更新元数据（必须与安装包一起发布） |
| `portable.json` | 免安装版更新元数据（版本、zip 文件名、大小、sha512），由 `scripts/after-build.cjs` 自动生成 |

打包配置见 [electron-builder.yml](electron-builder.yml)：`files` 只带入 `dist`、`electron` 与生产依赖（`sql.js` 的 wasm 通过 `asarUnpack` 放在 asar 外），`win.target` 同时产出 `nsis` 与 `zip`。

安装包采用按用户安装（`perMachine: false`，默认装到 `%LOCALAPPDATA%\Programs\dc-pos`），无需管理员权限，安装目录里的 `pos-data.sqlite` 才有写权限。便携版请解压到用户可写目录（不要放在 `Program Files` 下），数据同样保存在同目录的 `pos-data.sqlite`。

### 自动更新

更新源为 `electron-builder.yml` 中 `publish` 指向的 GitHub Releases（`luoyuanbin16/dc_pos`），启动 8 秒后自动检查一次，也可在「系统设置 → 软件更新」手动检查。两种安装形态的更新方式不同：

**安装版**（[electron/updater.cjs](electron/updater.cjs) + `electron-updater`）

- 检测到新版本后点「下载更新」，下载完成点「立即重启安装」，由 NSIS 安装包静默升级。
- 升级过程只替换程序文件；`pos-data.sqlite` 由安装脚本显式保留在安装目录（[build/installer.nsh](build/installer.nsh)），卸载时同样只删程序文件、保留数据库。

**免安装 zip 版**（[electron/portable-update.cjs](electron/portable-update.cjs) + [electron/portable-update.ps1](electron/portable-update.ps1)）

1. 读取 `portable.json` 比对版本号，发现新版本后下载 zip，边下边算 sha512。
2. 校验包大小与 sha512，任一不符立即删除下载文件并报错，不会进入安装流程。
3. 点「立即重启并更新」后，主程序退出前拉起独立的 PowerShell 助手（[portable-update.ps1](electron/portable-update.ps1)），助手流程为：
   - 轮询等待主程序进程退出；
   - 把当前程序目录整体重命名为 `dc-pos.backup-<时间戳>`；
   - 用 `System.IO.Compression.ZipFile` 解压新包到原程序目录；
   - 从备份目录把 `pos-data.sqlite`（及其 `.tmp`）复制回新目录，其余用户数据不在替换范围内；
   - 启动新版本并观察是否存活；若解压失败、新版本启动即退出，则删除新目录、把备份改回原名并重新启动旧版本，完成回退。
   - 成功启动 12 秒后删除备份目录与下载包，日志写在 `%TEMP%\dc-pos-update\update.log`。
- 若程序目录所在位置不可写（例如解压到 `Program Files`），助手会在移动目录前失败并直接重启旧版本。

> 把 `DC_POS_UPDATE_BASE` 环境变量指向内网镜像地址，可改从镜像读取 `portable.json` 与 zip（默认值为 GitHub 的 `releases/latest/download`）。

更新仅在打包版本中生效，`npm run dev` 与 `npm start` 会提示「当前环境不支持自动更新」。

### GitHub Actions 自动构建

[.github/workflows/build.yml](.github/workflows/build.yml)：推送到 `master`（或 `main`）以及手动触发时，在 `windows-latest` 上执行 `npm ci → npm run build → electron-builder --win`，并把安装包、便携 zip、blockmap、`latest.yml` 与 `portable.json` 作为 workflow 产物上传；当推送 `v*` 标签（如 `v1.0.1`）时，还会自动创建 GitHub Release 并附上这些文件，客户端据此完成自动更新。

发布新版本的流程（仓库当前默认分支为 `main`）：

```powershell
npm version patch   # 或 minor / major，更新 package.json 版本号
git push origin main --follow-tags
```

推送普通提交只会产出 workflow 产物（不发布 Release、不影响客户端更新）；只有推送 `v*` 标签才会生成 Release 并触发客户端自动更新。

## 初始账号与种子数据

首次运行（数据库中尚无业务数据）时会自动生成：

- 默认店长账号：用户名 `admin`，密码 `admin`。**首次登录后请立即修改密码。**
- 默认角色：店长（全部菜单与权限）、收银员（餐桌点餐、餐桌管理、收银结账、营业统计）、服务员（餐桌点餐、餐桌管理）。
- 默认门店信息：店铺名「云上小馆」、地址「幸福路 88 号」、电话「010-8888 6666」。
- 默认菜品数据：5 个分类（招牌热菜、精品凉菜、主食面点、汤羹、酒水饮品）与 19 道菜品。
- 默认区域：大厅、包间、露台；默认桌台 11 个（A01–A05、B01–B04、C01–C02）。

以上内容均可在对应页面修改。若 `pos-data.sqlite` 已存在且写入了数据，则不会再次生成种子数据。

## 打印说明

- 支持 58mm 与 80mm 两种热敏纸宽度，小票内容由 [src/lib/receipt.js](src/lib/receipt.js) 生成 HTML，再由主进程隐藏窗口打印。
- 点菜单 / 加菜单：下单成功后弹出打印窗口；开启「自动打印」后，下单同时自动发送打印任务。
- 结账小票：结账成功后弹出小票窗口，手动点击打印。
- 「静默打印」需要在设置中先选择具体打印机，否则仍会弹出打印对话框。
- 打印机列表通过主进程读取系统打印机；浏览器调试模式下无法读取，该选项不可用。
- 单次打印超时时间为 60 秒。

## 数据备份与维护

- 备份：关闭应用后复制 `pos-data.sqlite` 即可；菜品图片需同时备份 `userData/images/`（Windows 下通常位于 `%APPDATA%\dc-pos\images`）。
- 恢复：将备份文件放回程序根目录后启动应用。
- 卸载：安装版卸载只删除程序文件，安装目录里的 `pos-data.sqlite` 会被保留，重装后可继续使用；不想要数据时手动删除该文件。
- 升级兼容：`electron/db.cjs` 会在启动时自动为旧数据库补充 `tables` 预订字段、`dishes.image`、`orders.submitted_at`、`order_items.submitted_qty` / `comp_qty`、`orders.comp_amount`、`order_submissions.kind` 等列。
- 注意：每次保存都会重写整库并覆盖文件，请勿在应用运行期间手动编辑数据库文件。

## 安全与限制

- 渲染进程启用了 `contextIsolation`、`sandbox`，关闭了 `nodeIntegration`，仅通过 preload 暴露有限 API；禁止页面内打开新窗口。
- 应用无网络通信、无远程服务，所有业务数据仅保存在本机。
- 应用面向单机使用，未实现多终端并发、云端同步或操作审计日志。
- `pos-data.sqlite` 已被 `.gitignore` 忽略，不应提交到版本库。
