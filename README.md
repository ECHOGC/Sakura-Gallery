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

### 浏览与整理

上传 JPEG、PNG、GIF、WebP、AVIF、MP4、WebM 或 MOV 后，打开「时间线图库」浏览。列表只传元数据，照片网格优先读取 384 像素以内的 WebP 缩略图，封面最长边 1,280 像素。点开照片看原图。视频支持拖动进度，播放取决于浏览器编解码器。

- 在普通网格上方选择「紧凑」「标准」或「大图」。长时间线可以按月跳转。用方向键在网格中选照片，Home / End 到开头或末尾，Enter 打开，Esc 退出后回到最后浏览的照片。
- 3D 照片墙可洗牌，打开大图后保留墙上的排列顺序。照片墙和地图列表每页最多 36 项，输入页码后按 Enter 跳转。在线地图上的数字代表附近多张照片，点数字筛选这一组。
- 点照片详情中的爱心即可收藏。时间线顶部的「收藏回顾」只展示已收藏的照片，排除视频、隐私空间和最近删除中的内容。点击工具栏的图片按钮可收起或重新显示回顾。
- 按 `/` 搜索当前视图中的描述、相册名、日期或相机信息。在搜索框按 `Esc` 清空关键词。智能分类基于已有文字匹配。
- 点「批量操作」，先选第一张，再按住 `Shift` 点击最后一张，即可按当前排序选中整段。可批量加入相册、加入典藏或移动到最近删除。上传和批量写入支持「本项完成后停止」，已完成的操作会保留。
- 其他窗口先保存了修改时，当前窗口会提示冲突。编辑中的描述仍在原处。先点「复制草稿」，再关闭详情并刷新图库，核对最新内容后再保存。

### 放大与翻页

打开照片后，底部工具栏显示当前序号和缩放倍率。1 倍表示照片适应窗口，最多可放大到 5 倍。全屏模式下可以连续翻页。

| 操作 | 鼠标或触屏 | 键盘 |
| --- | --- | --- |
| 上一张、下一张 | 点击左右箭头，或在 1 倍时左右轻扫 | `←` / `→` |
| 缩放 | 滚动滚轮或双指捏合 | `+` / `-` |
| 移动放大后的照片 | 拖动照片 | `Shift` + 方向键 |
| 适应窗口 | 点击「适应窗口」 | `0` |
| 切换全屏 | 双击照片或点击全屏按钮 | `F`，按 `Esc` 退出全屏 |
| 播放或暂停幻灯片 | 全屏底部的播放按钮，可选 3、5、8 或 12 秒 | `P` |

全屏下可点胶片切图，右下角可收起胶片。幻灯片需手动开启，原图加载成功后才开始计时。仅普通照片参与自动播放，跳过视频、隐私文件和最近删除。手动切图或转到后台时停止。

### 个性化与隐私

- 在「系统控制台」切换主题和壁纸，也可以自定义典藏的名称和光效颜色。樱花特效在查看详情或页面转到后台时暂停，也会遵循系统的减少动态效果偏好。
- 选择自己有权播放的本地音频。文件只在当前页面播放，不上传到相册服务器。
- 「最近删除」中的文件会保留到手动彻底删除为止，期间可以恢复。服务端会核对文件是否仍在回收站，避免另一台设备误删刚刚恢复的原件。
- 「隐私空间」可在 HTTPS 或 localhost 下设置本机视觉锁。切到后台会遮住已解锁的隐私空间，再次输入 PIN 可继续编辑。登录用户仍有权访问全部照片。视觉锁不提供多人权限隔离或磁盘加密。
- 在共用设备上用完后请退出登录。支持跨标签通信时，同一浏览器中同源的其他相册标签页会同步退出。独立设备的登录不受影响。详见[会话与退出](SECURITY.md#会话与退出)。

## 可选的联网功能

### AI 描述

在服务端 `.env` 设置 `AI_ENABLED=true`、`AI_BASE_URL`、`AI_MODEL` 和 `AI_API_KEY`，执行 `docker compose up -d` 使配置生效。基础地址应指向兼容 OpenAI Chat Completions 的视觉服务，例如以 `/v1` 结尾。服务端会追加 `/chat/completions`。远程服务必须使用 HTTPS。容器中的 localhost 指容器本身。

在照片详情页主动确认后，浏览器会生成最长边 1024 像素、至多 2 MiB 的 JPEG 预览。服务端仅在启用时转发预览和描述提示词。生成内容可供编辑。预览图仍可能包含可识别的人或场景，请自行判断是否适合发送。

### 地图

位置取自拍摄文件中的 GPS 信息或手工标注。未开启在线地图时可以查看已有坐标。加载 [OpenStreetMap](https://www.openstreetmap.org/copyright) 瓦片时，外部服务可获知 IP 和浏览区域。

## 数据与维护

- 照片与元数据保存在 MySQL 卷 `gallery_mysql_v2`。原始媒体使用兼容旧版的 Base64 存储，规划容量时请预留编码和备份空间。
- 缩略图在服务器内存中生成，最多同时处理两项。无法加载 sharp 的环境会退回原件模式，建议使用 Docker 镜像的默认依赖。在支持缩略图的服务器上，如果某张图片过大或无法解码，仍可点开原图或下载。
- 界面偏好和相册名称保存在浏览器。更换设备或域名后可能需要重新命名相册。清理站点存储前请先确认。
- 修改或升级前，备份数据库、配置及本地偏好，验证备份可以恢复。停止服务可使用 `docker compose down`。删除数据卷会丢失图库。
- 查看 [更新记录](CHANGELOG.md)、[开发与测试](CONTRIBUTING.md) 和 [安全反馈说明](SECURITY.md)。

[MIT License](LICENSE) · Lilith. 第三方软件、地图与用户上传内容分别适用其原有许可和权利。
