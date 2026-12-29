<p align="center"><img src="frontend/src/sakura.svg" width="76" height="76" alt=""></p>
<h1 align="center">Sakura Gallery</h1>
<p align="center"><strong>把照片和视频留在自己的 NAS 上。</strong></p>
<p align="center">Self-hosted photo and video gallery for a personal NAS. Local by default, with optional maps and AI captions.</p>
<p align="center">
  <a href="https://github.com/ECHOGC/Sakura-Gallery/actions/workflows/check.yml"><img src="https://github.com/ECHOGC/Sakura-Gallery/actions/workflows/check.yml/badge.svg?branch=main" alt="构建与 MySQL 集成测试"></a>
</p>
<p align="center">
  <a href="#快速部署">快速部署</a> ·
  <a href="#使用相册">使用相册</a> ·
  <a href="MIGRATION.md">旧版迁移</a> ·
  <a href="SECURITY.md">隐私与安全</a> ·
  <a href="CONTRIBUTING.md">参与开发</a>
</p>

Sakura Gallery 是一款单用户的自托管相册。你可以按时间浏览照片与视频，给旅行建相册，在立体照片墙上回看收藏，或按相机、镜头和描述搜索。主题、樱花特效和本地音乐可以单独设置。

**项目源码可以公开，运行中的相册需要登录。** 默认部署只监听本机，不需要 AI 密钥，不会自动向模型服务发送照片。

## 快速部署

以下步骤适用于新安装。旧版用户请先阅读 [迁移指南](MIGRATION.md)，保留原有 MySQL 数据和浏览器设置的备份。

需要 Docker Engine 和 Docker Compose v2。克隆仓库，在根目录创建配置。

```sh
git clone https://github.com/ECHOGC/Sakura-Gallery.git
cd Sakura-Gallery
node scripts/init.mjs
docker compose up -d --build --wait
```

初始化脚本需要 Node.js 24。**没有安装 Node.js** 时，请把 `.env.example` 复制为 `.env`，手动填写三个不同的随机密码，再运行最后一条命令。已有的配置不会被初始化脚本覆盖。

打开 [http://127.0.0.1:3001](http://127.0.0.1:3001)，使用本机 `.env` 里的 `APP_PASSWORD` 登录。初次启动时需要下载镜像、构建前端并初始化数据库。可以运行 `docker compose ps` 检查状态。

### 使用 NAS

默认端口只在运行 Docker 的设备上可用。如果通过 NAS 访问，建议让同一设备上的 HTTPS 反向代理转发至本地 3001 端口，保留原始 Host，设置 `COOKIE_SECURE=true` 后重新创建应用容器。反向代理的请求体上限应覆盖 Base64 编码后的上传大小。不要对外开放 MySQL。

| 配置项 | 默认值或用途 |
| --- | --- |
| `APP_PASSWORD` | 图库登录密码，至少 12 个字符 |
| `DB_PASSWORD` | 数据库应用用户的独立密码 |
| `MYSQL_ROOT_PASSWORD` | 数据库管理密码，应用容器不使用 |
| `BIND_ADDRESS` / `API_PORT` | Compose 宿主机监听地址和端口，默认 127.0.0.1 和 3001 |
| `MAX_UPLOAD_MB` | 每个文件默认 20 MiB，可设置 1 至 40 |
| `COOKIE_SECURE` | 本机 HTTP 使用 false，HTTPS 反向代理使用 true |
| `AI_ENABLED` | 默认 false，开启后仍需在界面中主动发起分析 |

## 使用相册

- **上传与浏览**。支持 JPEG、PNG、GIF、WebP、AVIF、MP4、WebM 和 MOV。视频播放取决于浏览器编解码器。列表只传元数据，原图按需读取，视频支持拖动进度。
- **整理和查找**。新建相册，批量加入或移出，切换网格与 3D 照片墙。可按描述、相册和 EXIF 信息检索。智能分类基于已有文字匹配。
- **收藏和回收站**。收藏室可单独设置名称与颜色。移入回收站后可以恢复，文件会保留到手动彻底删除为止。服务端会核对文件是否仍在回收站，避免另一台设备误删刚刚恢复的原件。
- **私密空间**。可在 HTTPS 或 localhost 下设置本机视觉锁。登录用户仍有权访问全部照片。它不提供多人权限隔离或磁盘加密。
- **本地音乐**。可以选取自己有权播放的本地音频。文件只在当前页面中播放，不会上传到相册服务器。

## 可选的联网功能

### AI 描述

在服务端 `.env` 设置 `AI_ENABLED=true`、`AI_BASE_URL`、`AI_MODEL` 和 `AI_API_KEY`，执行 `docker compose up -d` 使配置生效。基础地址应指向兼容 OpenAI Chat Completions 的视觉服务，例如以 `/v1` 结尾。服务端会追加 `/chat/completions`。远程服务必须使用 HTTPS。容器中的 localhost 指容器本身。

在照片详情页主动确认后，浏览器会生成最长边 1024 像素、至多 2 MiB 的 JPEG 预览。服务端仅在启用时转发预览和描述提示词。生成内容可供编辑。预览图仍可能包含可识别的人或场景，请自行判断是否适合发送。

### 地图

位置取自拍摄文件中的 GPS 信息或手工标注。未开启在线地图时可以查看已有坐标。加载 [OpenStreetMap](https://www.openstreetmap.org/copyright) 瓦片时，外部服务可获知 IP 和浏览区域。

## 数据与维护

- 照片与元数据保存在 MySQL 卷 `gallery_mysql_v2`。原始媒体使用兼容旧版的 Base64 存储，规划容量时请预留编码和备份空间。
- 界面偏好和相册名称保存在浏览器。更换设备或域名后可能需要重新命名相册。清理站点存储前请先确认。
- 修改或升级前，备份数据库、配置及本地偏好，验证备份可以恢复。停止服务可使用 `docker compose down`。删除数据卷会丢失图库。
- 查看 [更新记录](CHANGELOG.md)、[开发与测试](CONTRIBUTING.md) 和 [安全反馈说明](SECURITY.md)。

[MIT License](LICENSE) · Lilith. 第三方软件、地图与用户上传内容分别适用其原有许可和权利。
