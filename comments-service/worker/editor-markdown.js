import { marked } from "marked";

export const imageFilename = /^img-[0-9a-f]{32}\.(?:jpg|png|gif|webp)$/;

export function referencedImages(body) {
    if (typeof body !== "string") throw new Error("正文格式无效。");
    // Hugo expands shortcodes before Markdown is parsed, including inside code fences.
    if (/\{\{[<%]/.test(body)) throw new Error("发布时不支持 Hugo 短代码。");
    const files = new Set();
    marked.walkTokens(marked.lexer(body), token => {
        if (token.type === "html") throw new Error("请使用 Markdown 排版，将 HTML 示例放在代码块中。");
        if (token.type === "link") {
            const url = token.href.trim();
            let protocol;
            try { protocol = new URL(url, "https://rice996.github.io/").protocol; } catch { /* invalid below */ }
            if (!["https:", "http:", "mailto:"].includes(protocol) || /^[^/#?]*&(?:#|[a-z]+;)/i.test(url)) {
                throw new Error("正文包含无法使用的链接地址。");
            }
        }
        if (token.type === "image") {
            if (!imageFilename.test(token.href)) throw new Error("请使用本篇文章上传的图片，图片地址应为上传后生成的文件名。");
            files.add(token.href);
        }
    });
    return [...files];
}
