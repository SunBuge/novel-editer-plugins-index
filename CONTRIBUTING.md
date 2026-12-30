# 贡献与审核指南

感谢你愿意向写作助手（NovelEditer）插件市场提交插件！本仓库是官方默认的静态市场索引（`index.json`），所有收录变更都通过 Pull Request 审核后合并。

## 提交前自检

1. 按 [`SunBuge/novel-editer-plugin-template`](https://github.com/SunBuge/novel-editer-plugin-template) 准备 `manifest.json`、`main.js`、图标与 `README`；
2. **签名（必需）**：从插件市场安装强制要求签名有效且公钥受信任。用模板仓库的 `scripts/sign-plugin.mjs` 生成 `signature.json` 并打进上传的 `.zip`（或在 GitHub 仓库配置 Secret `PLUGIN_SIGNING_KEY` 与变量 `PLUGIN_KEY_ID`，由 `release.yml` 在打 tag 时自动签名）。
   - 官方示例发布者 `sunbuge`（公钥 `a61b378eaaf08bb7732b5be57e8f351f723eda665b5caebe1bfeda4fec54ebdb`）已内置信任；
   - 第三方发布者的公钥需由用户在安装时加入本机 `plugins/trusted_keys.json`；请在 PR 中给出 `keyId` 与公钥（64 位十六进制），并在插件 README 说明；
3. 准备 1~4 张截图（推荐 16:10，如 640×400；PNG / JPEG / WebP / GIF，单张 ≤512KB），上传到可公开访问的 https 地址（本仓库 `screenshots/` 目录或 Release 资产）；
4. 在 `index.json` 中更新 / 追加条目（字段见 README），计算 zip 的 SHA-256 并填入 `sha256`；
5. 在本地运行自动校验脚本（Node.js ≥ 18，无需安装依赖）：

   ```bash
   node scripts/check-index.mjs                              # 校验本仓库 index.json
   node scripts/check-index.mjs --trusted-keys ./keys.json   # 追加第三方发布者公钥（trusted_keys.json 格式）
   node scripts/check-index.mjs --index <URL|路径>           # 校验指定索引
   node scripts/check-index.mjs --offline                    # 只做结构校验（不联网）
   ```

   脚本会校验索引结构、下载安装包核对 SHA-256、解析 zip 核对 `manifest.json` 的 `id` / `version` / `permissions`、验证 Ed25519 签名（内置官方公钥 + `--trusted-keys`）并逐张下载校验截图；任何一项失败时退出码为 1。

## 提交 Pull Request

- 使用仓库的 Pull Request 模板填写插件信息、权限理由、网络访问、截图与公钥；
- 标题建议：`add: <id> v<version>`（新增）或 `update: <id> v<version>`（更新）；
- 变更尽量只包含 `index.json`（以及需要托管的 `packages/`、`screenshots/` 文件）。

## 审核清单（维护者）

**自动校验（必须通过）**

- `node scripts/check-index.mjs --trusted-keys <已核对的发布者公钥>` 退出码为 0；
- 官方示例类条目使用内置公钥 `sunbuge`；第三方发布者公钥与 PR 描述一致（可用 `node scripts/sign-plugin.mjs --pubkey <种子>` 复核需由发布者操作）。

**人工复核**

- **源码与身份**：源码仓库公开可访问、与插件声明一致；发布者在 PR 中给出 `keyId` 与公钥；首次贡献者需额外留意仓库历史与代码质量；
- **权限最小化**：`permissions` 与包内 `manifest.json` 完全一致，每一项都有合理用途；申请 `net` 时说明访问的域名与用途（`netHosts` 不应为 `*`，除非确有必要）；`ai` / `editor.insert` / `clipboard.read` / `plugins.install` 等高权限需要明确说明；
- **行为审查**：代码不读取与功能无关的内容、不静默上传用户数据、不干扰宿主与其它插件、不包含恶意或误导性文案；
- **截图与描述**：截图与插件实际界面一致、不含误导或侵权内容；描述准确；
- **版本**：SemVer 合法且较已收录版本递增；同一版本不得更换内容（应升版本号）。

## 下架与吊销

发现违规、侵权或严重缺陷时：

1. 从 `index.json` 移除对应条目（必要时删除 `packages/` 中的安装包，并在 README / 提交说明中记录原因）；
2. 视情况发布吊销片段，让用户保存为 `%APPDATA%\NovelEditer\plugins\revocations.json`：
   `{ "keys": ["被吊销的 keyId"], "packages": ["被吊销的包 SHA-256"] }`。
   宿主会禁止安装 / 更新被吊销的包并在已安装插件卡片显示吊销状态；密钥泄露时必须吊销 `keyId`；
3. 修复后重新收录需发布新版本（新的 SHA-256 与签名）。

## 申诉与联系

如对审核结果有异议，可在对应 PR 或 Issue 中说明，维护者会复核。
