# CF AI Panel（Cloudflare Pages 版）

基于 **Cloudflare Pages + Pages Functions** 的 Workers AI API 管理面板。静态前端放在 `public/`，后端 API 由 `functions/api/[[path]].js` 提供，凭证通过 Pages 环境变量注入、不暴露给浏览器。未配置凭证时自动进入演示模式，部署后打开即可体验完整界面。

## 功能

- **概览**：总调用次数、成功率、Token 消耗、平均耗时，分类分布与最近调用
- **模型浏览器**：搜索/筛选账户下的 Workers AI 模型，复制模型 ID、一键跳转测试
- **API 测试台**：文本生成/对话、文生图、Embedding 三类推理，按类型渲染结果
- **API Key 管理**：展示凭证脱敏状态、测试连接（凭证由环境变量注入，页面不可修改）
- **用量与日志**：按模型/任务统计、请求明细、清空操作

## 文件结构

```
cf-ai-panel-pages/
├── functions/
│   └── api/
│       └── [[path]].js    # Pages Function，捕获 /api/* 的所有请求
├── public/
│   └── index.html         # 静态前端（Pages 的构建输出目录）
├── wrangler.toml          # Pages 项目配置
├── .dev.vars.example      # 本地开发凭证模板
└── README.md
```

> `functions/` 必须位于项目根目录，与 `public/` 同级，不能放进 `public/` 内。

## 面板部署说明

### 方式一：Wrangler 命令行部署（Direct Upload）

适合本地直接上传，不需要 Git 仓库。

**1. 安装并登录 Wrangler**

```bash
npm install -g wrangler
wrangler login
```

**2. 创建 Pages 项目（首次）**

```bash
cd cf-ai-panel-pages
npx wrangler pages project create cf-ai-panel-pages --production-branch main
```

**3. 配置凭证**

在 Cloudflare 控制台「我的个人资料 → API 令牌」创建令牌，赋予 **Workers AI - Read** 和 **Workers AI - Edit** 权限；Account ID 在 Workers AI 页面右侧栏可复制。

进入 **Workers & Pages → cf-ai-panel-pages → Settings → Environment variables**，在 **Production** 环境下添加：

| 变量名 | 类型 | 值 |
|---|---|---|
| `CF_ACCOUNT_ID` | Variable（或 Secret） | 你的 Cloudflare Account ID |
| `CF_API_TOKEN` | **Secret** | 带 Workers AI 权限的 API Token |

> `CF_API_TOKEN` 请务必用 **Secret** 类型（加密存储）。变量仅对 Functions 可见，前端只能看到脱敏值（如 `abc123****xyz`）。
>
> 也可用命令行设置 Secret：
> ```bash
> npx wrangler pages secret put CF_API_TOKEN --project-name cf-ai-panel-pages
> ```
> 若同时配置 Preview 环境，在添加变量时勾选 Preview 或单独添加一份。

**4. 部署**

```bash
npx wrangler pages deploy
```

`wrangler.toml` 中已声明 `pages_build_output_dir = "./public"`，因此无需再传目录参数。部署完成后命令行会输出访问地址（形如 `https://cf-ai-panel-pages.pages.dev`）。

**5. 验证**

打开面板进入「API Key 管理」→ 点击「测试连接」。显示「连接成功，账户共有 N 个可用模型」即表示凭证生效；之后模型列表与推理均走真实接口。

### 方式二：连接 Git 仓库自动部署

适合代码托管在 GitHub / GitLab 的场景，推送即自动更新。

1. 将本项目推送到 Git 仓库（**不要**提交 `.dev.vars` 和任何真实凭证）。
2. Cloudflare 控制台 → **Workers & Pages → 创建 → Pages → 连接 Git**，选择仓库。
3. 构建配置：
   - 框架预设：**无**
   - 构建命令：**留空**（纯静态，无需构建）
   - 构建输出目录：`public`
4. 在 **Settings → Environment variables** 中按上表添加 `CF_ACCOUNT_ID` 与 `CF_API_TOKEN`（Production 与 Preview 可分别配置）。
5. 保存并部署。之后每次 `git push` 都会自动重新部署，Functions 会自动从根目录 `functions/` 生成。

> 若使用 Git 部署，建议不要同时用 `wrangler.toml` 作为线上配置源，以免与控制台设置冲突；保留 `wrangler.toml` 用于本地开发即可。

## 日志持久化（可选）

Pages Functions 无状态。不配置 KV 时日志存于内存，请求环境回收后即丢失。需要持久化时：

1. 创建 KV 命名空间：

   ```bash
   npx wrangler kv namespace create PANEL_LOGS
   ```

2. 在控制台进入本 Pages 项目 → **Settings → Bindings → Add → KV namespace**，变量名填 `PANEL_LOGS`，选择刚创建的命名空间，保存后重新部署。

   （或取消 `wrangler.toml` 中 `[[kv_namespaces]]` 的注释并填入 namespace id，然后重新部署。）

3. 日志写入 KV，最多保留 500 条。面板「API Key 管理」页会显示是否已持久化。

## 本地开发

```bash
cp .dev.vars.example .dev.vars
# 编辑 .dev.vars，填入 CF_ACCOUNT_ID 与 CF_API_TOKEN
npx wrangler pages dev
```

打开 `http://localhost:8787`。`wrangler pages dev` 会自动加载 `public/` 静态资源、`functions/` 函数与 `.dev.vars`。也可以不填 `.dev.vars`，在演示模式下调试界面。

> `.dev.vars` 仅用于本地，不会上传，请勿提交到 Git。

## 使用说明

### 测试推理

1. 「API 测试台」选择模型，任务类型会自动识别，也可手动切换：
   - **文本生成 / 对话**：可填「提示词」，或按 `角色: 内容` 每行一条填写对话消息；支持 `max_tokens`、`temperature`。
   - **文本生成图像**：填写提示词，返回生成的图片。
   - **文本嵌入**：每行一条文本，返回向量数组（长向量自动截断显示）。
2. 点击「发起调用」，右侧显示结果与耗时、Token 用量。

### 演示模式 vs 真实模式

| 状态 | 触发条件 | 模型列表 | 推理结果 |
|---|---|---|---|
| 演示模式 | 未配置环境变量 | 内置 18 个示例模型 | 模拟响应/图片/向量 |
| 真实模式 | 已配置环境变量 | 账户下的实际模型 | Cloudflare 真实推理结果 |

两种模式的调用都会记入日志并带「演示」标记。

## API 端点

`functions/api/[[path]].js` 处理以下端点，其余路径由 Pages 静态资源服务处理。

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/config` | 凭证状态（脱敏）、平台、日志持久化状态 |
| `POST` | `/api/config/test` | 测试凭证连通性 |
| `GET` | `/api/models?search=&task=` | 模型列表，支持搜索与任务筛选 |
| `POST` | `/api/inference` | 发起推理，body：`{model, category, input}` |
| `GET` | `/api/logs?limit=` | 调用日志 |
| `DELETE` | `/api/logs` | 清空日志 |
| `GET` | `/api/stats` | 统计汇总 |

`category` 取值：`text`、`text-to-image`、`embeddings`。

## 常见问题

**Q：部署后模型列表仍是示例数据？**
说明环境变量未生效。检查 Production 环境是否添加了 `CF_ACCOUNT_ID` 与 `CF_API_TOKEN`，且令牌具备 Workers AI 读写权限；添加变量后需重新部署。可在「API Key 管理」点「测试连接」查看具体错误。

**Q：为什么页面里不能填 API Token？**
凭证由 Pages 环境变量在服务端注入，运行时不可从前端修改，这是安全设计。更换凭证请在控制台修改环境变量并重新部署。

**Q：预览环境（pages.dev 的分支预览）提示未配置凭证？**
Production 与 Preview 的环境变量是分开的。需要让预览环境也调用真实 API，请在添加变量时同时勾选 Preview。

**Q：日志重启后消失？**
未绑定 KV 时日志存于内存。按上文配置 KV 绑定即可持久化。

**Q：图像生成返回的是演示图片？**
演示模式下返回内置 SVG 示例图；配置真实凭证后会返回模型生成的实际图片。

## 技术栈

Cloudflare Pages + Pages Functions（ES module）+ 可选 Workers KV；前端为原生 HTML/CSS/JavaScript，无构建步骤。

