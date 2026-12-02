# Frame · 商品图 Agent

上传一张商品照，选择比例、场景与数量，生成场景图并下载原图。Next.js 16 + React 19 + Node.js API；直接对接 Dify Chatflow，无嵌入窗口。

## 本地启动

需要 Node.js 22。当前工程已配置密钥并完成构建：

```sh
npm start
```

打开 http://127.0.0.1:5173 。开发使用 `npm run dev`。修改后运行 `npm run build` 再重启。

新电脑首次设置：

```sh
npm install --ignore-scripts
npm run configure-key
npm run build
npm start
```

`configure-key` 通过隐藏的终端输入保存 AES-256-GCM 密文。不要把 API Key 放进命令参数或代码。当前目录名含冒号，安装时使用 `--ignore-scripts`，运行命令直接调用 Node 避免 PATH 分隔问题。

## 功能与验收

- 单图上传、拖放；JPG / PNG / WebP / HEIC / HEIF。
- 原图最大 60 MB，浏览器自动缩放和压缩到 3,000,000 字节以内。HEIC 解码按需加载。
- 比例：1:1、3:4、4:3、2:3、3:2、16:9、9:16。
- 场景：两种都要 / 纯商品展示场景 / 人机交互场景。
- 数量 1–4，默认 2；描述可选。
- 显示真实 Dify 节点、阶段和耗时；完成后图片墙支持单图下载。
- 同一浏览器刷新可恢复历史记录，生成中刷新不重复发起生成。
- 没有图片、下载失败或实际数量不足时明确提示，不用占位图冒充结果。

验收：上传文件夹内耳机图（或点击示例按钮），选择参数后生成，观察阶段，下载图片，刷新确认记录保留，再用大于 3 MB 的照片查看压缩提示。手动验收记录见 `ACCEPTANCE.md`。按要求没有编写自动化测试。

## Dify API

固定服务地址 `https://api.dify.ai/v1`。已验证应用为 `advanced-chat`，实际输入字段为 `product_image`、`ratio`、`scene`、`count`。

先调用 `POST /files/upload`，再调用 `POST /chat-messages`，使用同一个 `user`。`inputs.product_image` 为单文件对象，包含 `type: image`、`transfer_method: local_file` 和上传返回的 `upload_file_id`。数量明确传入，覆盖应用默认值。

后端消费 SSE 节点和工作流事件，处理流内错误；前端每 3 秒读取持久化进度，不依赖某个函数实例的内存。每次创作使用独立 Dify 会话，避免更换商品/参数被旧输入覆盖。Vercel 函数时限 300 秒，生成操作 260 秒后主动报超时，不自动重试付费请求。

参考官方文档：[Chatflow](https://docs.dify.ai/en/api-reference/guides/chatflow)、[参数](https://docs.dify.ai/en/api-reference/applications/get-app-parameters)、[上传](https://docs.dify.ai/en/api-reference/files/upload-file)、[消息](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message)。

## 部署与密钥

Vercel 使用 Next.js 原生部署，`DIFY_API_KEY` 配置为服务端 Sensitive 环境变量，不能使用 `NEXT_PUBLIC_` 前缀。项目保留 Vercel 登录保护；生成接口同样受保护，不对匿名访客开放。

云端参考图、任务记录、生成原图存入私有 Vercel Blob。存储连接环境变量由 Vercel 注入。文件通过鉴权 API 返回，不泄漏 Blob 凭据；浏览器 session cookie 使用 HMAC 签名、HttpOnly、SameSite 与线上 Secure。

本地 `.local/` 保存加密密钥、主密钥和生成结果，已被 Git 和部署忽略；Next.js 文件追踪也明确排除。主密钥与密文同处本机，落盘加密不抵御完全控制本机的攻击者。防止网页泄露的核心是服务端保存，浏览器从不持有密钥。

GitHub 仓库默认私有。不要上传 `.local/`、`.env*`、`.vercel/`、构建缓存或任何凭据。连接自定义域名或修改部署保护时，应同时保留生成接口访问控制。

## 检查命令

```sh
npm run check
npm run build
```
