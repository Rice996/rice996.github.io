# 独立部署写作与评论服务

此入口直接运行项目的写作、图片、评论和博主登录接口。每个站点运行一个 Node.js 24 进程，文章的公开地址仍由博客决定。

## 在 alwaysdata 建立站点

1. 将本项目的 `comments-service` 目录放到自己的主机，例如 `/home/账户名/blog-app`，保留其中的 `server`、`worker`、`drizzle`、`package.json` 和锁文件。将账号或站点的 Node.js 版本设为 24。
2. 在该应用目录运行 `npm ci --omit=dev --ignore-scripts`。服务直接运行 JavaScript 源码。
3. 在 **Web → Sites** 新建 **Node.js** 站点，填写自己账号下的站点域名。工作目录使用应用目录，启动命令填 `node server/start.mjs`，打开 HTTP 到 HTTPS 的跳转。站点的环境变量按下表填写。alwaysdata 会为站点提供监听地址和端口。[Node.js 配置](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/) · [添加站点](https://help.alwaysdata.com/en/docs/web-hosting/sites/add-a-site/)
4. 如果要搬迁已有数据，先将经授权的导出包导入新的持久目录，再执行首次账号设置和启动服务。[离线导入指南](IMPORT.md)

| 环境变量 | alwaysdata 站点的值 |
|---|---|
| `PUBLIC_ORIGIN` | 实际 HTTPS 源站，例如 `https://账户名.alwaysdata.net`，只填协议和主机名。 |
| `INGRESS` | `alwaysdata` |
| `DATA_DIR` | 绝对路径，例如 `/home/账户名/blog-data`。使用独立的持久目录，放在应用、Git 仓库及所有静态站点目录之外。 |
| `GITHUB_APP_WRAP_KEY` | 可选。启用即时发布时，用密码学随机数生成至少 32 字节，编码成 base64url，保存在宿主的私密配置中。用于加密 GitHub App 私钥。重新部署时保留该值，并单独私密备份。 |
| `IP`、`PORT` | 保留平台分配的值。 |

alwaysdata 的前置代理会清除客户端提交的来源 IP 和协议头，再写入实际的 `X-Real-IP` 和 `X-Forwarded-Proto`。服务在这种站点配置下使用这两个值，并核对请求的 Host 和 HTTPS 协议。[平台 HTTP 架构](https://help.alwaysdata.com/en/docs/web-hosting/sites/http-stack/)

## 首次设置博主

用 SSH 进入应用目录，在受保护的主机终端运行以下命令。把路径中的账户名换成自己的。

```sh
DATA_DIR=/home/账户名/blog-data node server/bootstrap.mjs
```

命令会生成仅主机账号可读取的 `DATA_DIR/owner-bootstrap.token`。通过已登录的 SFTP 或主机终端私下读取此文件，重启站点以载入密钥，然后在自己的 HTTPS 站点打开 `/auth/setup`。填写密钥并设置博主用户名和密码。以后从 `/studio` 登录。已经存在的设置密钥会保留，脚本会报告文件已存在。也可以在主机的私密环境变量中设置 `OWNER_BOOTSTRAP_TOKEN`，使用至少 32 随机字节生成的 base64url 或十六进制字符串。[博主登录说明](../PASSWORD_AUTH.md)

## 持久化与更新

| 在 `DATA_DIR` 中的位置 | 内容 |
|---|---|
| `blog.sqlite` | 文章、私密草稿、分类及标签、图片元数据、评论、博主账号和会话。 |
| `media/<文章地址>/<图片文件名>` | 图片原件。公开和私有图片都通过原有 API 按权限读取。 |
| `author-signing.key` | 首次启动时生成的文章内博主回复签名密钥。也可用私密环境变量 `AUTHOR_SIGNING_KEY` 提供随机密钥，各次启动须保持相同。 |
| `owner-bootstrap.token` | 初次设置密钥。开户完成后可归档或移除，再重启服务。 |

在 Linux 上，持久目录的权限应为 `0700`，密钥文件为 `0600`。更新代码前，先暂停服务并将整个数据目录复制到私密备份位置。升级时保留原来的 `DATA_DIR`。服务会按顺序在事务内执行待应用的 SQLite 迁移，并核对已经执行的迁移版本和校验值。

部署后先检查 `/api/publications` 能返回公开文章，再验证 `/studio` 的登录、保存、上传和退出。确认新站的数据与功能后，再更新博客评论接口、写作入口和 GitHub 同步所使用的发布源。

## 本地运行和其他主机

在开发机器上，可用 `INGRESS=loopback`、`IP=127.0.0.1`、`PORT=8787`、`PUBLIC_ORIGIN=http://127.0.0.1:8787` 和单独的绝对路径 `DATA_DIR` 运行 `node server/start.mjs`。回环模式只接受本机连接。运行 `node --test server/adapter.test.mjs` 可验证本地数据库、图片和 HTTP 接口。

在其他服务器上，可将服务仅绑定本机回环地址，使用 `INGRESS=local-proxy`。让自己管理的前置 HTTPS 服务器使用实际公开域名作为 Host，覆盖客户端传入的 `X-Real-IP` 与 `X-Forwarded-Proto`，并将后者设置为实际连接协议。应用端口只允许该主机上的受信进程访问。
