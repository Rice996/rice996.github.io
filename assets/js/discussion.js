(() => {
    const section = document.querySelector(".discussion");
    if (!section) return;

    const endpoint = new URL(section.dataset.endpoint);
    const path = section.dataset.path;
    const form = section.querySelector("form");
    const entryLabel = form ? "评论" : "留言";
    const nickname = form?.elements.nickname;
    const body = form?.elements.body;
    const submit = form?.querySelector("[type=submit]");
    const feedback = form?.querySelector("[role=status]");
    const replying = form?.querySelector(".discussion-replying");
    const list = section.querySelector(".discussion-list");
    const listStatus = section.querySelector(".discussion-list-status");
    const refresh = section.querySelector("[data-refresh]");
    const dates = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
    const storagePrefix = "jimmy-discussion:" + path + ":";
    let token = "";
    let expired = false;
    let parentComment = null;
    let comments = null;
    let reading = false;
    let posting = false;
    let generation = 0;

    function stored(key) {
        try { return sessionStorage.getItem(storagePrefix + key); }
        catch { return null; }
    }

    function store(key, value) {
        try {
            if (value) sessionStorage.setItem(storagePrefix + key, value);
            else sessionStorage.removeItem(storagePrefix + key);
            return true;
        } catch { return false; }
    }

    function chooseReply(comment) {
        parentComment = comment;
        replying.hidden = !comment;
        replying.querySelector("span").textContent = comment ? "回复 " + comment.nickname : "";
        submit.textContent = comment ? "发表回复" : "发表评论";
    }

    function updateIdentity() {
        const ownerMode = Boolean(token) || expired;
        const identity = form.querySelector("[data-identity]");
        identity.hidden = !ownerMode;
        identity.textContent = expired ? "博主登录已过期" : "当前身份：Jimmy（博主）";
        form.querySelector("[data-login]").hidden = Boolean(token);
        const logout = form.querySelector("[data-logout]");
        logout.hidden = !ownerMode;
        logout.disabled = posting;
        logout.textContent = expired ? "改用访客身份" : "退出博主身份";
        nickname.hidden = ownerMode;
        nickname.disabled = ownerMode;
        nickname.labels[0].hidden = ownerMode;
        submit.disabled = posting || expired;
    }

    function setupIdentity() {
        const hash = new URLSearchParams(location.hash.slice(1));
        const returning = hash.has("author_token");
        if (returning) {
            token = hash.get("author_token");
            history.replaceState(history.state, "", location.pathname + location.search + "#comments");
            store("token", token);
            store("expired", null);
        } else {
            token = stored("token") || "";
            expired = !token && Boolean(stored("expired"));
        }
        const draft = stored("draft");
        if (draft) {
            try {
                const saved = JSON.parse(draft);
                nickname.value = saved.nickname || "";
                body.value = saved.body || "";
                chooseReply(saved.parent || null);
            } catch { /* A previous draft can be discarded if its format is unreadable. */ }
            store("draft", null);
        }
        if (returning) section.scrollIntoView();
        const login = form.querySelector("[data-login]");
        const loginUrl = new URL("/author", endpoint.origin);
        loginUrl.searchParams.set("path", path);
        login.href = loginUrl.href;
        login.addEventListener("click", event => {
            if (posting) { event.preventDefault(); return; }
            const saved = { nickname: nickname.value, body: body.value, parent: parentComment };
            if (!store("draft", JSON.stringify(saved)) && (body.value || parentComment)) {
                // A separate tab preserves the draft in this document if storage is blocked.
                login.target = "_blank";
                feedback.textContent = "浏览器无法暂存草稿，已在新标签页打开博主登录。当前草稿保留在此页。";
            }
        });
        form.querySelector("[data-logout]").addEventListener("click", () => {
            token = "";
            expired = false;
            store("token", null);
            store("expired", null);
            updateIdentity();
            feedback.textContent = "现在可以访客身份发表。";
            nickname.focus();
        });
        updateIdentity();
    }

    function node(tag, text, className) {
        const element = document.createElement(tag);
        if (text != null) element.textContent = text;
        if (className) element.className = className;
        return element;
    }

    function renderComments(records) {
        const fragment = document.createDocumentFragment();
        const byId = new Map();
        const focusedReply = document.activeElement?.dataset.replyId;
        for (const comment of records) {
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
            item.append(header, node("p", comment.body, "discussion-text"));
            if (form) {
                const reply = node("button", "回复", "discussion-link");
                reply.type = "button";
                reply.dataset.replyId = comment.id;
                reply.setAttribute("aria-label", "回复 " + comment.nickname);
                reply.addEventListener("click", () => {
                    if (posting) return;
                    chooseReply({ id: comment.id, nickname: comment.nickname });
                    feedback.textContent = "";
                    body.focus();
                });
                item.append(reply);
            }
            byId.set(comment.id, { item });
        }
        for (const comment of records) {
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
        if (focusedReply) {
            const item = byId.get(Number(focusedReply))?.item;
            (item?.querySelector("button") || refresh).focus({ preventScroll: true });
        }
    }

    function showStatus(text) {
        if (listStatus.textContent !== text) listStatus.textContent = text;
    }

    function showComments(records) {
        if (JSON.stringify(records) !== JSON.stringify(comments)) {
            renderComments(records);
            comments = records;
        }
        showStatus(records.length ? "共 " + records.length + " 条" : "还没有" + entryLabel + "。");
    }

    async function loadComments() {
        if (reading || posting || document.hidden) return;
        reading = true;
        const version = generation;
        try {
            const url = new URL(endpoint);
            url.searchParams.set("path", path);
            const result = await fetch(url, {
                credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15000),
            });
            if (!result.ok) throw new Error();
            const data = await result.json();
            if (!Array.isArray(data.comments)) throw new Error();
            if (generation === version) showComments(data.comments);
        } catch {
            if (generation === version) showStatus("暂时无法更新" + entryLabel + "，将自动重试。");
        } finally {
            reading = false;
        }
    }

    async function publish(event) {
        event.preventDefault();
        if (posting || expired) return;
        if ((!token && !nickname.value.trim()) || !body.value.trim()) {
            feedback.textContent = token ? "请填写评论内容。" : "请填写昵称和评论内容。";
            (!token && !nickname.value.trim() ? nickname : body).focus();
            return;
        }
        const message = { path, body: body.value.trim(), parent_id: parentComment?.id ?? null };
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        else message.nickname = nickname.value.trim();

        generation++;
        posting = true;
        nickname.readOnly = true;
        body.readOnly = true;
        updateIdentity();
        feedback.textContent = "正在发表…";
        try {
            const result = await fetch(endpoint, {
                method: "POST", credentials: "omit", headers, body: JSON.stringify(message),
                signal: AbortSignal.timeout(20000),
            });
            if (result.status === 401 && token) {
                token = "";
                expired = true;
                store("token", null);
                store("expired", "1");
                feedback.textContent = "请重新登录博主账号后继续发表。草稿已保留。";
                return;
            }
            const data = await result.json();
            if (!result.ok) {
                feedback.textContent = typeof data?.error === "string" ? data.error : "发表失败，请稍后重试。";
                if (result.status === 409 && parentComment) {
                    chooseReply(null);
                    feedback.textContent = "原评论已不可用，草稿已保留。可以作为新评论发表，或选择其他评论回复。";
                }
                return;
            }
            if (data.status === "published") {
                if (data.comment) {
                    const records = (comments || []).filter(comment => comment.id !== data.comment.id);
                    records.push(data.comment);
                    records.sort((a, b) => a.id - b.id);
                    showComments(records);
                }
                feedback.textContent = "已发表。";
            } else if (data.status === "pending") {
                feedback.textContent = "这条评论已进入待审队列。";
            } else {
                throw new Error();
            }
            body.value = "";
            chooseReply(null);
        } catch {
            feedback.textContent = "暂时无法确认发表结果，草稿已保留。请先查看讨论再决定是否重试。";
        } finally {
            posting = false;
            nickname.readOnly = false;
            body.readOnly = false;
            updateIdentity();
            void loadComments();
        }
    }

    if (form) {
        chooseReply(null);
        setupIdentity();
        form.addEventListener("submit", publish);
        replying.querySelector("button").addEventListener("click", () => {
            if (posting) return;
            chooseReply(null);
            body.focus();
        });
    }
    refresh.addEventListener("click", loadComments);
    window.addEventListener("focus", loadComments);
    window.addEventListener("online", loadComments);
    document.addEventListener("visibilitychange", loadComments);
    if (form) window.setInterval(loadComments, 3000);
    section.querySelector(".discussion-interactive").hidden = false;
    showStatus("正在读取" + entryLabel + "…");
    void loadComments();
})();
