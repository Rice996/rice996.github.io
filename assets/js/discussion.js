(() => {
    const section = document.querySelector(".discussion");
    if (!section) return;

    const endpoint = new URL(section.dataset.endpoint);
    const path = section.dataset.path;
    const form = section.querySelector("form");
    const nickname = form.elements.nickname;
    const body = form.elements.body;
    const submit = form.querySelector("[type=submit]");
    const feedback = form.querySelector("[role=status]");
    const replying = form.querySelector(".discussion-replying");
    const list = section.querySelector(".discussion-list");
    const listStatus = section.querySelector(".discussion-list-status");
    const refresh = section.querySelector("[data-refresh]");
    const dates = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
    let parentId = null;

    function chooseReply(comment) {
        parentId = comment ? comment.id : null;
        replying.hidden = !comment;
        replying.querySelector("span").textContent = comment ? "回复 " + comment.nickname : "";
        submit.textContent = comment ? "提交回复" : "提交留言";
    }

    replying.querySelector("button").addEventListener("click", () => {
        if (submit.disabled) return;
        chooseReply(null);
        body.focus();
    });

    function node(tag, text, className) {
        const element = document.createElement(tag);
        if (text != null) element.textContent = text;
        if (className) element.className = className;
        return element;
    }

    function renderComments(comments) {
        const fragment = document.createDocumentFragment();
        const byId = new Map();
        for (const comment of comments) {
            const item = node("li");
            const header = node("div", null, "discussion-author");
            header.append(node("strong", comment.nickname));
            if (comment.is_owner === 1 || comment.is_owner === true) {
                header.append(node("span", "博主", "discussion-owner"));
            }
            const date = new Date(comment.created_at);
            if (Number.isFinite(date.getTime())) {
                const time = node("time", dates.format(date));
                time.dateTime = date.toISOString();
                header.append(time);
            }
            const reply = node("button", "回复", "discussion-link");
            reply.type = "button";
            reply.setAttribute("aria-label", "回复 " + comment.nickname);
            reply.addEventListener("click", () => {
                if (submit.disabled) return;
                chooseReply(comment);
                feedback.textContent = "";
                body.focus();
            });
            item.append(header, node("p", comment.body, "discussion-text"), reply);
            byId.set(comment.id, { item });
        }
        for (const comment of comments) {
            const { item } = byId.get(comment.id);
            const parent = byId.get(comment.parent_id);
            if (parent) {
                if (!parent.replies) {
                    parent.replies = node("ol");
                    parent.replies.setAttribute("aria-label", "回复");
                    parent.item.append(parent.replies);
                }
                parent.replies.append(item);
            } else {
                fragment.append(item);
            }
        }
        list.replaceChildren(fragment);
    }

    async function loadComments() {
        refresh.disabled = true;
        listStatus.textContent = "正在读取留言…";
        try {
            const url = new URL(endpoint);
            url.searchParams.set("path", path);
            const result = await fetch(url, {
                credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15000),
            });
            if (!result.ok) throw new Error();
            const { comments } = await result.json();
            if (!Array.isArray(comments)) throw new Error();
            renderComments(comments);
            listStatus.textContent = comments.length ? "共 " + comments.length + " 条" : "这里还没有公开留言。";
        } catch {
            listStatus.textContent = "暂时无法读取留言，可以点击「刷新留言」重试。";
        } finally {
            refresh.disabled = false;
        }
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (submit.disabled) return;
        if (!nickname.value.trim() || !body.value.trim()) {
            feedback.textContent = "请填写昵称和留言内容。";
            (!nickname.value.trim() ? nickname : body).focus();
            return;
        }
        const message = { path, nickname: nickname.value.trim(), body: body.value.trim(), parent_id: parentId };
        submit.disabled = true;
        nickname.readOnly = true;
        body.readOnly = true;
        feedback.textContent = "正在提交…";
        try {
            const result = await fetch(endpoint, {
                method: "POST",
                credentials: "omit",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(message),
                signal: AbortSignal.timeout(20000),
            });
            const data = await result.json();
            if (!result.ok) {
                feedback.textContent = typeof data?.error === "string" ? data.error : "提交失败，请稍后重试。";
                if (result.status === 409) {
                    chooseReply(null);
                    void loadComments();
                }
                return;
            }
            if (data.status !== "pending") throw new Error();
            body.value = "";
            chooseReply(null);
            feedback.textContent = "已收到，等博主审核后就会显示。";
        } catch {
            feedback.textContent = "暂时无法确认提交结果。内容已保留，请稍后再试。";
        } finally {
            submit.disabled = false;
            nickname.readOnly = false;
            body.readOnly = false;
        }
    });

    refresh.addEventListener("click", loadComments);
    section.querySelector(".discussion-interactive").hidden = false;
    void loadComments();
})();
