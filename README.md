# 写作助手插件市场索引

本仓库托管「写作助手（NovelEditer）」的在线插件市场索引文件 [`index.json`](./index.json)。

## 在市场里使用

应用内置的「插件市场」默认已填入下方 raw 地址，打开后直接点击「加载市场索引」即可；也可以在「市场索引地址」中改为其它任意 https 静态索引（GitHub Pages / 自建 CDN 等）：

- 原始文件（raw）：
  `https://raw.githubusercontent.com/SunBuge/novel-editer-plugins-index/main/index.json`
- GitHub Pages（需在仓库 Settings → Pages 中把 main 分支设为发布源）：
  `https://sunbuge.github.io/novel-editer-plugins-index/index.json`

> 如果仓库名、用户名或默认分支不是 `SunBuge/novel-editer-plugins-index@main`，请替换为实际地址。

## 当前收录

| 插件 | 版本 | 作者 | 权限 | 安装包 | 截图 |
| --- | --- | --- | --- | --- | --- |
| 灵感便签（`com.sunbuge.idea-notes`） | 1.0.1 | SunBuge | `storage`、`clipboard.write`、`notify` | [Release 资产](https://github.com/SunBuge/novel-editer-idea-notes/releases/download/v1.0.1/com.sunbuge.idea-notes-1.0.1.zip) | [`screenshots/idea-notes.png`](./screenshots/idea-notes.png) |
| 写作提示（`com.sunbuge.prompt-cards`） | 1.0.1 | SunBuge | `clipboard.write` | [`packages/prompt-cards-1.0.1.zip`](./packages/prompt-cards-1.0.1.zip) | [`screenshots/prompt-cards.png`](./screenshots/prompt-cards.png) |

- **灵感便签**：示例第三方插件，在编辑页右侧窄栏记录灵感便签（最多 50 条），点击复制到剪贴板，数据保存在插件私有存储中；分类「写作辅助 / 便签」。源码独立托管在 [`SunBuge/novel-editer-idea-notes`](https://github.com/SunBuge/novel-editer-idea-notes)，由该仓库的 Release 工作流按 tag 自动打包发布，安装包来自其 `v1.0.1` Release 资产。
- **写作提示**：示例第三方插件，在编辑页右侧窄栏随机给出一句情节 / 人物 / 场景 / 对话的写作提示，可切换分类、换一条并一键复制；只申请 `clipboard.write` 一个权限；分类「写作辅助 / 灵感」。

两个安装包均已由发布者 `sunbuge`（Ed25519；公钥 `a61b378eaaf08bb7732b5be57e8f351f723eda665b5caebe1bfeda4fec54ebdb`）签名，包内含 `signature.json`；应用内置信任该官方发布者公钥。**从「插件市场」安装时强制要求签名有效且公钥受信任**：未签名、公钥不受信任、签名无效或已吊销的包无法从市场安装（从「从 zip 导入」或 GitHub 直链安装时，未签名 / 不受信任仅提示，无效 / 已吊销仍禁止）。灵感便签的源仓库基于模板仓库 [`SunBuge/novel-editer-plugin-template`](https://github.com/SunBuge/novel-editer-plugin-template) 创建，写作提示的源码位于写作助手项目的 `plugins-samples/prompt-cards/`。

市场截图放在本仓库 `screenshots/` 目录（640×400、16:10 的示意图，PNG），通过 `screenshots` 字段以 raw 链接加入 `index.json`，在「插件市场」卡片上以 208×130 缩略图展示（宿主下载并缓存，单张 ≤512KB）。

## index.json 格式

```json
{
  "version": 1,
  "updatedAt": "2026-12-30T00:00:00Z",
  "plugins": [
    {
      "id": "com.example.demo",
      "name": { "zh-CN": "示例插件", "en": "Demo Plugin" },
      "description": { "zh-CN": "插件简介（可选）" },
      "author": "example",
      "repo": "https://github.com/example/novel-editer-demo",
      "latest": "1.0.0",
      "downloadUrl": "https://github.com/example/novel-editer-demo/releases/download/v1.0.0/demo-1.0.0.zip",
      "sha256": "<zip 文件字节的 SHA-256，64 位小写十六进制>",
      "permissions": ["storage", "clipboard.write"],
      "categories": ["取名", "写作辅助"],
      "screenshots": [
        "https://raw.githubusercontent.com/SunBuge/novel-editer-plugins-index/main/screenshots/demo-1.png"
      ],
      "minAppVersion": "0.1.0"
    }
  ]
}
```

条目字段：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 插件唯一标识（反向域名风格，与包内 `manifest.json` 的 `id` 一致） |
| `name` | 是 | 名称：字符串或 `{ "zh-CN": "…", "en": "…" }` |
| `description` | 否 | 简介（同上，支持多语言） |
| `author` | 否 | 作者 |
| `repo` | 否 | GitHub 仓库地址（`owner/repo` 或 `https://github.com/owner/repo`），用于安装后的更新检查 |
| `latest` | 是 | 最新版本号（SemVer，必须与包内 manifest 的 `version` 一致） |
| `downloadUrl` | 是 | 插件 `.zip` 的 **https** 下载地址 |
| `sha256` | 是 | `.zip` 文件字节的 SHA-256（64 位十六进制）；下载后必须一致，否则宿主拒绝安装 |
| `permissions` | 否 | 展示用权限清单（须为宿主已知权限） |
| `categories` | 否 | 分类标签（市场页可据此筛选） |
| `screenshots` | 否 | 截图地址列表：最多 4 张 **https** 图片（PNG / JPEG / WebP / GIF，单张 ≤512KB）；市场卡片以 208×130 缩略图展示，宿主下载并缓存到本地（推荐 16:10，如 640×400） |
| `minAppVersion` | 否 | 最低宿主版本 |

## 贡献与审核

新增或更新插件请阅读 [`CONTRIBUTING.md`](./CONTRIBUTING.md)，并使用 Pull Request 模板提交。合并前请运行自动校验脚本（Node.js ≥ 18，无需安装依赖）：

```bash
node scripts/check-index.mjs                              # 校验本仓库 index.json（下载安装包、验签、截图）
node scripts/check-index.mjs --trusted-keys ./keys.json   # 追加第三方发布者公钥（trusted_keys.json 格式，可多次）
node scripts/check-index.mjs --offline                    # 只做结构校验（不联网）
```

脚本校验内容：索引结构；安装包 SHA-256；zip 内 `manifest.json` 的 `id` / `version` / `permissions` 与索引一致；`signature.json` 存在且 Ed25519 签名有效（受信任公钥 = 内置官方发布者 `sunbuge` + `--trusted-keys`）；`screenshots` 逐张下载且为受支持图片格式。任何一项失败时退出码为 1。

审核清单、违规下架与吊销（`revocations.json`）流程见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。

## 安装时的校验

应用从市场安装时会：

1. 下载 `downloadUrl` 并校验其 SHA-256 与 `sha256` 一致；
2. 校验包内 `manifest.json` 的 `id`、`version` 与索引条目一致；
3. **校验签名（市场安装强制）**：包内 `signature.json` 必须由受信任公钥签名且签名有效——受信任公钥包括应用内置的官方发布者 `sunbuge`（公钥 `a61b378eaaf08bb7732b5be57e8f351f723eda665b5caebe1bfeda4fec54ebdb`）以及本机 `plugins/trusted_keys.json` 中追加（同 `keyId` 时覆盖内置）的公钥；`plugins/revocations.json` 可吊销密钥或整包。未签名、公钥不受信任、签名无效或已吊销的包都会被禁用「确认安装」并在卡片中显示原因；
4. 通过后弹出安装确认卡片（权限、签名状态、升降级关系），**用户确认后**才写入插件目录。

## 发布一个新插件（维护者）

1. 按插件协议准备 `manifest.json`、`main.js`、图标；
2. **签名（从市场安装必须）**：用模板仓库的 `scripts/sign-plugin.mjs` 生成 `signature.json` 并一起打包（`node scripts/sign-plugin.mjs . <keyId> <私钥种子> manifest.json main.js icon.svg`；或在 GitHub 仓库配置 Secret `PLUGIN_SIGNING_KEY` 与变量 `PLUGIN_KEY_ID`，推 tag 时由 `release.yml` 自动签名）；把公钥（`--pubkey <种子>` 可输出）写进索引说明，让用户加入本机 `plugins/trusted_keys.json`（官方示例发布者 `sunbuge` 已内置信任）；
3. 打成 `.zip`（根目录直接包含 `manifest.json`、`main.js`、`icon.svg`、`signature.json`），在 GitHub 发布 Release 上传该 zip 作为资产（推荐，便于配合更新检查）；小插件或示例插件也可以直接把 zip 放进本仓库 `packages/` 目录，`downloadUrl` 使用对应 raw 链接；
4. 准备 1~4 张插件界面截图（推荐 16:10，如 640×400；PNG / JPEG / WebP / GIF，单张 ≤512KB），上传到可公开访问的 https 地址（本仓库 `screenshots/` 目录的 raw 链接或 Release 资产），在索引条目的 `screenshots` 数组中填写；
5. 计算 zip 的 SHA-256（PowerShell：`Get-FileHash .\demo-1.0.0.zip -Algorithm SHA256`）；
6. 在 `index.json` 的 `plugins` 数组中追加条目，更新 `updatedAt`；
7. 提交并推送到本仓库默认分支。
