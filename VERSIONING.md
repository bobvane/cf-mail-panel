# 版本与恢复说明

## 版本规则

- 使用语义化版本：`v主版本.次版本.修订版本`，例如 `v0.1.0`、`v0.2.0`、`v1.0.0`。
- `package.json` 中的 `version` 与 GitHub Release 标签保持一致（标签多一个 `v` 前缀）。
- 每次发布都在 `CHANGELOG.md` 记录新增、变更和修复内容。

## 发布流程

1. 功能完成并通过测试。
2. 更新 `package.json` 版本号和 `CHANGELOG.md`。
3. 提交到 `main` 分支。
4. 创建发布分支 `release/vX.Y.Z` 作为恢复点。
5. 在 GitHub Releases 创建同名标签 `vX.Y.Z` 并发布更新说明。

## 恢复到上一版本

- 查看代码：打开 GitHub Releases，选择目标版本，或切换到 `release/vX.Y.Z` 分支。
- 恢复部署：在 Cloudflare 的 Worker 部署记录中回滚到对应版本；或用目标版本的代码重新部署。
- 注意：KV 中保存的别名、设置和日志不会随代码回滚自动恢复，重要变更前应先导出或备份。

## 当前版本

- `v0.1.0`：第一版 MVP，收信转发面板。
