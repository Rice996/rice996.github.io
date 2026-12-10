# 个人博客

这个中文博客使用 Hugo 和 Stack 主题。默认分支上的改动会通过 GitHub Actions 自动发布到 GitHub Pages。

## 在 GitHub 上写文章

1. 在仓库首页打开 `content/post`，选择 **Add file → Create new file**。
2. 在文件名栏输入 `reading-notes/index.md`。每篇文章使用不同的目录名，可以用英文和连字符。
3. 粘贴下面的内容，将标题、日期和正文换成自己的。也可以参照[《开站说明》的源文件](content/post/welcome/index.md)。

   ```markdown
   ---
   title: "读书随记"
   date: 2026-12-10T10:00:00+08:00
   categories:
     - 随笔
   ---

   在这里写正文。
   ```

4. 点击 **Commit changes**，提交到默认分支。在 **Actions → Build and deploy** 看到绿色对勾后，刷新博客就能看到文章。图片可以与这篇文章的 `index.md` 放在同一目录，在正文中用 `![照片说明](photo.jpg)` 引用。

## 网站设置

- **发布**：在 **Settings → Pages → Source** 选择 **GitHub Actions**。工作流会自动使用 GitHub Pages 提供的网址。
- **站名**：发布时默认使用「GitHub 用户名的博客」。要自定义，在 **Settings → Secrets and variables → Actions → Variables** 中添加仓库变量 `BLOG_TITLE`，然后重新运行发布工作流。
- **简介**：在 `config/_default/params.toml` 中修改 `sidebar.subtitle`。

建站使用 [Stack 官方模板](https://github.com/CaiJimmy/hugo-theme-stack-starter) 和 [Hugo Theme Stack](https://github.com/CaiJimmy/hugo-theme-stack)。
