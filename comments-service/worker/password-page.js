function escape(value) {
    return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}

export function passwordPage({setup, available = true, needsBootstrap = false, target, message = ""}) {
    const title = setup ? "设置博主账号" : "博主登录";
    const form = available ? `
      <form method="post" action="/auth/${setup ? "setup" : "login"}">
        <input type="hidden" name="return_to" value="${escape(target)}">
        <label>用户名<input name="username" required maxlength="64" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus></label>
        <label>密码<input name="password" type="password" required autocomplete="${setup ? "new-password" : "current-password"}"${setup ? ' aria-describedby="password-hint"' : ""}></label>
        ${setup ? '<p id="password-hint">使用至少 15 个字符，可填写一段容易记住的长密码。</p><label>再次输入密码<input name="password_confirmation" type="password" required autocomplete="new-password"></label>' : ""}
        ${needsBootstrap ? '<label>首次设置密钥<input name="bootstrap_token" type="password" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>' : ""}
        <button type="submit">${setup ? "创建账号并登录" : "登录"}</button>
      </form>` : "";
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title} · Jimmy</title>
      <style>
      *{box-sizing:border-box}body{margin:0;background:#fff;color:#193842;font:16px/1.55 "Source Sans 3","PingFang SC","Microsoft YaHei",sans-serif}
      header{border-bottom:1px solid #cbd7dc;padding:1rem clamp(1.2rem,5vw,4.5rem)}a{color:#145a69;text-underline-offset:.2em}
      header a{font:600 1.45rem Georgia,serif;text-decoration:none;color:#193842}main{max-width:26rem;margin:clamp(3rem,12vh,7rem) auto;padding:0 1.25rem}
      h1{font-size:1.9rem;margin:0 0 1.6rem}label{display:block;font-weight:600;margin:1rem 0 .4rem}
      input:not([type=hidden]){display:block;width:100%;margin-top:.35rem;border:1px solid #81969e;border-radius:.35rem;padding:.65rem .75rem;font:inherit;color:inherit}
      input:focus-visible,a:focus-visible,button:focus-visible{outline:3px solid #377c8f;outline-offset:2px}
      p{margin:.5rem 0;color:#526974}p[role=alert]{color:#872f25}button{background:#145a69;border:0;border-radius:.35rem;color:white;font:inherit;font-weight:600;padding:.65rem 1.2rem;margin-top:1.25rem;cursor:pointer}
      </style></head><body><header><a href="https://rice996.github.io/">Jimmy</a></header><main><h1>${title}</h1>
      ${message ? '<p role="alert">' + escape(message) + '</p>' : ""}${form}
      ${!available ? '<p><a href="/auth/login">返回登录</a></p>' : ""}
      </main></body></html>`;
}
