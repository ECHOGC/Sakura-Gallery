# 贡献指南

欢迎改进中文界面、移动端适配、性能和 NAS 部署体验。请先用虚构资料复现问题。提交前检查变更中是否包含私人路径、截图或网络服务地址。

## 开发流程

使用 Node.js 24 和 npm。前端、后端、浏览器测试分别维护各自的锁文件，更新依赖时请同步提交对应的锁文件。

```sh
npm ci --prefix backend --ignore-scripts
npm ci --prefix frontend --ignore-scripts
node --test scripts/init.test.mjs
npm test --prefix backend
npm test --prefix frontend
npm run build --prefix frontend
npm ci --prefix scripts --ignore-scripts
node scripts/ui-smoke.mjs
```

浏览器测试在 Windows 使用本机 Edge，在 Linux 使用本机 Chrome。脚本启动独立的回环服务和临时浏览器上下文。测试库包含一万张合成照片和一条隐私记录，所有瓦片请求使用本地占位图。无需读取 `.env` 或连接实际数据库。测试依赖不会进入部署镜像。

以独立的 MySQL 测试库启动后台，避免指向已有图库。Vite 开发服务器将同源的 `/api` 转发给本地 3001 端口。发布构建由后端直接提供静态文件。

```sh
npm start --prefix backend
# 另开终端
npm run dev --prefix frontend
```

## 合并前检查

- 一次修改专注一个问题，注明影响范围、测试结果、已知限制和数据迁移需求。
- 默认禁止第三方请求。新增联网能力时说明发送内容、接收方、开关和撤回方式。不得把密钥编译到前端。
- 使用隔离的测试库验证登录、媒体访问、上传、回收站与恢复。需要更改表结构时提供兼容路径和备份验证方案。
- PR 只使用合成样本。合并前执行 `git diff --cached --check`，检查文件清单和持续集成结果。

集成脚本 `scripts/smoke.mjs` 只用于 CI 创建的临时空实例。它会写入、修改和删除一个测试像素，请勿在日常图库运行。涉及安全的问题见 [安全报告说明](SECURITY.md)。
