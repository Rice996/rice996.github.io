# Jimmy 的博客

从博客菜单点「写作后台」进入统一后台。「文章」用来写作、传图和整理分类标签，「评论管理」用来回复读者和管理评论。在两个栏目之间切换会保留正在编辑的内容。[打开博客后台](https://jimmy-rice996-comments.validbench128.chatgpt.site/studio) · [查看博客](https://rice996.github.io/)

后台提供两种布局。[写作室](https://jimmy-rice996-comments.validbench128.chatgpt.site/studio?layout=write)直接进入编辑器，适合续写长文；[文章工作台](https://jimmy-rice996-comments.validbench128.chatgpt.site/studio?layout=manage)先展示文章列表，可以按标题和状态查找，选中后再编辑。两个入口共用文章、草稿、分类标签和评论。

## 用写作后台发文

1. 新建文章，输入标题和正文。停笔后，等保存状态显示已保存，就可以关掉页面，下次登录继续写。修改已经发表的文章也会先保存为私密草稿。
2. 在分类和标签处选择已有名称，也可以输入新名称。比如把文章放进「生活」分类，再加上「读书」和「周末」两个标签。文章上线后，读者可以从相应的分类页或标签页找到它。
3. 在编辑区上传图片，插入正文或设为封面。草稿及其未发布配图只有博主可以查看。
4. 写完点「发布」。开启即时同步后，后台保存发布版本，并立即请求 GitHub 运行同步工作流。排队、构建和部署仍需时间；在后台看到「已上线」即可分享。继续修改的草稿要等下次发布才会公开。

### 配置即时同步

只有博主可以打开[发布授权](https://jimmy-rice996-comments.validbench128.chatgpt.site/studio/github)。在自己的 Rice996 账号下创建私有 GitHub App，安装时选择 **Only select repositories** 并且只勾选 **Rice996/rice996.github.io**，再回到后台验证。应用取得这个仓库的 Actions 写权限和元数据读权限；它的服务端代码仅请求在 `master` 上运行 `sync-publications.yml`。正式的同步工作流使用自己的临时权限，把明确发布的版本存入 GitHub。

保存私密草稿和发表访客评论不会请求发布。若未连接或即时请求失败，GitHub 仍按约 10 分钟的计划检查。要撤销应用的 GitHub 权限，可在 GitHub 的 **Settings → Applications → Installed GitHub Apps** 卸载它。

如果很久没有更新，GitHub 可能会暂停定时工作流。遇到发布长时间排队时，可以到仓库的 **Actions** 查看内容同步工作流，重新启用或手动运行。[GitHub 定时工作流说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## 删除文章、分类或标签

- 打开要移除的文章，在「文章设置」里点「删除文章」，核对标题后确认。草稿会从写作室移除。已发布文章会在下一次同步和构建后从公开博客下线。
- 在「管理分类和标签」里，点名称旁的「删除」并确认。写作室会从使用它的文章上移除这个分类或标签，保留文章和其他分类、标签。公开博客将在同步后更新。
- 如果只想把某一篇文章移出一个分类，或移除它的一个标签，在这篇文章里取消勾选再发布即可。

## 也可以直接编辑仓库中的文章

1. 登录 GitHub，打开[文章目录](content/post)，点击 **Add file → Create new file**。
2. 在文件名栏输入 `reading-notes/index.md`，斜杠会创建文件夹。下次写新文章时，换一个目录名，例如 `weekend-walk/index.md`。
3. 把下面整段复制到编辑区，保留上下两行 `---`，把标题、日期和正文换成自己的。日期填实际发表时间。

   ```markdown
   ---
   title: "读书随记"
   date: 2026-12-10T10:00:00+08:00
   categories:
     - 随笔
   ---

   今天读到的一段话，让我想起……

   ## 想记下来的事

   在这里继续写。空一行就能另起一段。
   ```

4. 点击 **Commit changes**，提交到默认分支。等 **Actions → Build and deploy** 的这次运行出现绿色对勾，刷新博客即可阅读。以后修改文章，打开它的 `index.md`，点铅笔图标编辑，再提交一次即可。

## 给这篇文章加照片

1. 在 GitHub 进入刚创建的 `content/post/reading-notes/` 文件夹，应能看到 `index.md`。
2. 点击 **Add file → Upload files**，选择电脑上的图片，例如 `window.jpg`，然后点击 **Commit changes**。图片和 `index.md` 应并排显示。
3. 编辑 `index.md`，在正文想显示照片的位置单独写一行：

   ```markdown
   ![窗边的书和台灯](window.jpg)
   ```

   方括号里写照片说明，圆括号里写实际文件名。文件名区分大小写，包括扩展名，例如上传的是 `window.JPG`，这里也要写 `window.JPG`。

4. 如果还想让它成为首页文章卡片的封面，在文首两条 `---` 之间另加一行 `image: "window.jpg"`。提交后，等待同一个发布流程完成。

## 改站名和简介

- 当前站名为 **Jimmy**。平时修改[站点配置](config/_default/config.toml)中的 `title` 即可。如果仓库设置中另设了 Actions 变量 `BLOG_TITLE`，发布时会优先采用变量值。
- 首页简介放在[主题配置](config/_default/params.toml)的 `sidebar.subtitle`。

建站使用 [Stack 官方模板](https://github.com/CaiJimmy/hugo-theme-stack-starter) 和 [Hugo Theme Stack](https://github.com/CaiJimmy/hugo-theme-stack)。

## 文章评论和回复

打开一篇文章，在「文章讨论」填写昵称和内容即可发表，也可以点击某条评论下面的「回复」。评论和回复都会立即公开。正在阅读这篇文章的其他人约每 3 秒收到更新，切回页面时也会刷新。每篇文章的讨论随文章网址保存，发布后请尽量保留原来的 `slug`。

博主可在文章讨论区点击「博主登录」。使用博主账号登录后，会回到这篇文章。此时发表的评论或回复会带有「博主」标记。也可以进入写作后台顶部的[评论管理](https://jimmy-rice996-comments.validbench128.chatgpt.site/studio#comments)集中处理回复与删除。
