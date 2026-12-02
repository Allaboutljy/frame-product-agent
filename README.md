# Frame · 商品图 Agent

一个开源的商品图生成工作台：上传一张商品照，用聊天式界面生成商品展示图和人物互动场景。

**每位使用者都需要自己的 Dify Chatflow 和 API Key。仓库不提供作者的密钥、Dify 额度或工作流账号。**

## 可以做什么

- 上传或拖入一张商品图，支持 JPG、PNG、WebP、HEIC / HEIF。
- 图片在浏览器中自动压缩至 3 MB 以内，原始照片最大 60 MB。
- 选择 7 种比例：1:1、3:4、4:3、2:3、3:2、16:9、9:16。
- 选择两种场景都要、纯商品展示、人物与商品互动。
- 每次生成 1–4 张，默认 2 张，可补充画面描述。
- 查看实际 Dify 执行阶段和耗时，完成后展示图片墙，支持逐张下载。
- 刷新后恢复当前浏览器的创作记录；生成中刷新不会重复提交。

技术栈：Next.js 16、React 19、TypeScript、Node.js 22、Dify Chatflow API。部署到 Vercel 时使用私有 Blob 存储。

## 先准备自己的 Dify Chatflow

本仓库包含网页、后端代理和存储逻辑，**不包含原作者的 Dify 工作流 DSL**。仅替换成任意聊天应用的 Key，不能保证生成图片；请先搭建并发布一个具备图片生成能力的 Chatflow。

应用应为 `advanced-chat`，开始节点需要以下输入字段，变量名必须一致：

| 变量名 | 类型 | 设置 |
| --- | --- | --- |
| `product_image` | 单文件 File | 必填，允许图片和本地上传 |
| `ratio` | Select | `1:1`、`3:4`、`4:3`、`2:3`、`3:2`、`16:9`、`9:16` |
| `scene` | Select | `两种都要`、`纯商品展示场景`、`人机交互场景` |
| `count` | Number | 1–4，建议默认 2 |

工作流需读取商品参考图、调用你配置的生图模型，并返回真实图片文件或包含可下载图片链接的 Markdown。只有文字方案的 Chatflow 无法产生图片墙。Dify 内的模型供应商和额度也需要自行配置。

当前 API 地址固定为 Dify Cloud：`https://api.dify.ai/v1`。自托管 Dify 用户可修改 `server/secrets.mjs` 中的 `DIFY_BASE`。

## 本地运行

准备 Node.js 22，然后运行：

```sh
git clone https://github.com/Allaboutljy/frame-product-agent.git
cd frame-product-agent
npm ci --ignore-scripts
npm run configure-key
npm run dev
```

执行 `configure-key` 时，在终端提示后粘贴你自己的 Dify 应用 Key 并回车。输入不会回显，密钥以 AES-256-GCM 加密保存到被 Git 忽略的 `.local/` 目录。

打开 [本地工作台](http://127.0.0.1:5173)。上传商品图，选择参数，点击「生成」。不同工作流的耗时不同，实际验收约 2–3 分钟。

也可以将 `.env.example` 复制为 `.env.local`，在其中填写你自己的 `DIFY_API_KEY`；它仅供服务端读取，不要提交该文件。

生产构建与检查：

```sh
npm run check
npm run build
npm start
```

不要同时运行开发服务和生产预览。工作目录建议使用普通名称，不包含冒号；安装脚本使用 `--ignore-scripts` 以避免特殊路径下的 npm PATH 问题。

## 部署到自己的 Vercel

1. Fork 本仓库，在你自己的 Vercel 账号中导入该仓库，框架选择 Next.js、Node.js 22。
2. 添加服务端环境变量 `DIFY_API_KEY`，值为你自己的 Dify 应用 Key，类型选择 Sensitive，应用到 Production / Preview。
3. 创建并连接 **Private** Vercel Blob 存储；连接时让 Vercel 注入存储凭据（`BLOB_READ_WRITE_TOKEN` 或对应的 OIDC 配置）。
4. 保留 Vercel 登录保护后部署。项目依赖平台的访问保护；公开生图站点需要另外实现用户登录和额度控制。

生成函数最长运行 300 秒，应用在 260 秒后主动结束超时任务。失败不会自动重试付费生成请求。

Fork 和部署会使用你自己的 Dify 与 Vercel 资源，不会使用原作者的账号或额度。原作者线上工作台仍保留登录保护，不属于公开试用服务。

## 数据与密钥

- 浏览器只请求同源 `/api/` 接口，不持有 Dify Key。
- 本地参考图、任务记录和生成图保存在 `.local/results/`。
- 云端数据保存在私有 Blob，经应用 API 校验当前浏览器会话后返回。
- `.local/`、`.env*`（除空白模板）、`.vercel/` 和构建产物均被 Git 忽略。
- 不要给密钥添加 `NEXT_PUBLIC_` 前缀，也不要把它写进网页、README、Issue 或 Git 提交。
- 本地落盘加密的主密钥和密文同处本机；它不能抵御已经控制本机的攻击者。

## 实现与已知限制

后端先调用 `POST /files/upload`，再调用 `POST /chat-messages`，上传和聊天使用同一个 `user`。单文件对象放在 `inputs.product_image` 中，数量明确传入，覆盖 Dify 应用默认值。

后端解析 Dify SSE 的节点和工作流事件；前端每 3 秒读取持久化进度。每次创作使用独立 Dify 会话，避免新商品或参数受到旧会话输入影响。结果会保存到本地或私有 Blob，减少临时图片链接过期的影响。

- 生成质量、品牌细节和实际像素比例取决于所用模型；下载保留模型原图。
- HEIC 转换按需加载；不兼容的设备格式可先导出为 JPG。
- 本地生成、线上生成、压缩、刷新恢复、下载与手机布局做过手动验收，详见 [验收记录](ACCEPTANCE.md)。没有编写自动化测试。

官方文档：[Dify Chatflow](https://docs.dify.ai/en/api-reference/guides/chatflow)、[应用参数](https://docs.dify.ai/en/api-reference/applications/get-app-parameters)、[上传文件](https://docs.dify.ai/en/api-reference/files/upload-file)、[发送消息](https://docs.dify.ai/en/api-reference/chat-messages/send-chat-message)。

## 开源许可

项目代码采用 [MIT License](LICENSE)。依赖包保留各自的许可证。示例商品照片及第三方品牌、商标不属于本项目可授予的 MIT 权利范围；正式使用时请上传你有权使用的图片。

欢迎 Fork、提交 Issue 或 Pull Request。分享项目时直接发送：

https://github.com/Allaboutljy/frame-product-agent
