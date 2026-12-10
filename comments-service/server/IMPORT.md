# 将离线数据导入独立博客后台

导入程序在选定主机上本地运行。请在站主授权导出后使用，只将确认完整的备份交给该主机。停写旧服务，或在切换前重新制作最终的一致快照，避免遗漏导出之后的评论和草稿。

## 离线包

在仓库外建立私有目录，放置 UTF-8 文件 `manifest.json` 和目录 `media/`。媒体文件使用原始对象键 `media/<文章 ID>/<文件名>`。即使没有图片，也要提供空的 `media/`。请从同一次 D1 快照取得数据、各表行数和评论 ID 高水位，从 R2 取得原始图片字节。保留待审评论、私有草稿、未使用的分类标签和删除标记。

清单的顶层字段如下。

| 字段 | 取值 |
| --- | --- |
| `format`、`version` | 固定为 `"jimmy-blog-offline"` 和整数 `1` |
| `counts` | 以下五张表到各自源端行数的对象，空表填 `0` |
| `commentSequence` | 源端 `sqlite_sequence` 中 `name='comments'` 的 `seq`，没有对应记录时填 `0` |
| `tables` | 以下五张表到行对象数组的映射，空表填 `[]` |

| 表 | 每行保留的全部字段 |
| --- | --- |
| `comments` | `id, path, parent_id, nickname, body, created_at, status, is_owner` |
| `studio_drafts` | `id, revision, doc, updated_at, deleted` |
| `studio_publications` | `id, revision, markdown, assets, base_sha256, taxonomy` |
| `studio_images` | `article_id, filename, size, sha256, mime` |
| `studio_terms` | `kind, name, deleted` |

按 SQLite 原类型输出。标记用整数 `0`、`1`，空值用 JSON `null`。数据库里已编码为文本的 `doc`、`assets`、`taxonomy` 保留原字符串。文章 ID、`/p/…/` 路径、公开 Markdown、版本号和原始时间戳逐项保留。清单只接受列出的字段。身份、密码验证器、会话、登录尝试、限流用的 `rate_key` 和 `rate_salts`、签名密钥均不属于此包。

## 验证并导入

1. 在可信导出端，将 `counts` 与五张源表分别核对；核对 `studio_images` 与媒体文件的大小及 SHA-256。记录最终 `manifest.json` 原始字节的 SHA-256，通过可信渠道传给目的端。只在目的端对刚收到的文件计算哈希，无法验证来源。
2. 在独立主机上停止后台。把离线包和目标数据目录放在 Git 仓库外，并确认磁盘空间足以暂存数据库和图片。目标 `DATA_DIR` 必须是**尚不存在的新路径**，其父目录应已存在、可写，并位于持久化磁盘上。例如持久化卷挂载在 `/data` 时，可选 `/data/blog`。已有服务的数据目录请保留原样。
3. 使用服务要求的 Node.js 版本和已安装的项目依赖，在 `comments-service` 下运行：

   ```sh
   node server/import-data.mjs --bundle /offline/jimmy-backup --data-dir /data/blog --sha256 <可信清单的64位小写SHA256>
   ```

4. 返回码为 `0` 时，核对输出的各表行数、评论高水位和清单摘要。随后将新服务的 `DATA_DIR` 指向该目录，按独立部署说明初始化站主身份，再检查登录、私有草稿、公开文章图片及评论。

程序在同一父目录的私有临时目录中创建数据库和媒体。它校验清单、图片读回摘要、数据库行数、外键和 SQLite 完整性，通过后才整体移动为目标目录。常规失败会清理临时目录，修正离线包后可以重新运行。进程被强制终止时，目标目录若尚不存在，可直接重试；遗留的 `.blog-import-*` 临时目录也含私有数据，应由站主确认归属后处理。目标目录一旦存在，重复运行会停止。导入成功后仍可保留原服务用于核对，公开站点切换另行进行。
