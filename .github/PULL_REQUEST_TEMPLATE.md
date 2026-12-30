## 插件收录 / 更新

- 插件标识（`id`）：
- 版本（`latest`）：
- 源码仓库（`repo`）：
- 安装包下载地址（`downloadUrl`）：
- 安装包 SHA-256：
- 截图地址（`screenshots`，可选，最多 4 张）：
- 权限及用途（与包内 `manifest.json` 一致）：
- 网络访问（`netHosts` 与用途，如有）：
- 签名发布者 `keyId`：
- 发布者公钥（Ed25519，64 位十六进制）：

## 提交前自检

- [ ] 已运行 `node scripts/check-index.mjs`（第三方发布者请加 `--trusted-keys <你的 trusted_keys.json>`）且退出码为 0
- [ ] 安装包包含 `signature.json`，且由上述私钥生成（从插件市场安装强制要求签名有效且公钥受信任）
- [ ] `manifest.json` 的 `id` / `version` / `permissions` 与索引条目一致
- [ ] 权限遵循最小化原则，并已在上面说明用途；声明了 `net` 时说明了访问的域名与用途
- [ ] 截图（如有）为 16:10 左右、单张 ≤512KB、内容与插件实际界面一致
- [ ] 我已阅读 `CONTRIBUTING.md` 中的审核清单

## 变更说明

<!-- 新增插件 / 更新版本 / 修改条目字段，简要说明；更新版本请注明上一版本号 -->
