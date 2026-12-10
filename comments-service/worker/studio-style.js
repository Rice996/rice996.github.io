export const studioCSS = String.raw`
:root {
    color-scheme: light;
    --ink: #232638;
    --muted: #62677b;
    --line: #dedfe8;
    --blue: #49448b;
    --iris: #49448b;
    --iris-light: #eeedf9;
    --shelf: #f5f5fa;
    --paper: #fff;
    --canvas: #f1f2f6;
    --sans: "Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    --serif: "STIX Two Text", "Songti SC", "STSong", "SimSun", serif;
    --reading: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
    font: 16px/1.6 var(--sans);
    color: var(--ink);
    background: var(--canvas);
}
* { box-sizing: border-box; }
body { margin: 0; }
button, input, select, textarea { font: inherit; color: inherit; }
button, select { cursor: pointer; }
button {
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: .45rem .8rem;
    background: var(--paper);
}
button:disabled { opacity: .55; cursor: wait; }
button:not(:disabled):hover { border-color: #a8a4c8; background: #f7f6fc; }
a { color: var(--iris); text-underline-offset: .2em; }
:where(button, a, input, textarea, select, summary):focus-visible {
    outline: 3px solid #8073c9;
    outline-offset: 3px;
}
[hidden] { display: none !important; }
.sr {
    position: absolute;
    width: 1px; height: 1px;
    overflow: hidden; clip-path: inset(50%);
}
.icon {
    width: 1.13rem; height: 1.13rem;
    flex: none; vertical-align: -.18em;
}
button.primary {
    display: inline-flex; align-items: center; justify-content: center; gap: .55rem;
    border-color: var(--iris); background: var(--iris); color: #fff;
    padding: .52rem 1.02rem; font-weight: 650;
}
button.primary:not(:disabled):hover { border-color: #3c377e; background: #3c377e; }
.text, button.icon-button { background: transparent; color: var(--muted); border-color: transparent; }
button.icon-button { display: inline-grid; place-items: center; width: 2.4rem; height: 2.4rem; padding: 0; }
button.danger { color: #913b43; }
button.danger:not(:disabled):hover { background: #fff2f2; border-color: #c9989c; }
button.danger .icon { margin-right: .35rem; }
.mast {
    min-height: 64px; display: flex; align-items: center; gap: 1.15rem;
    padding: .6rem clamp(1rem, 2.2vw, 2.25rem);
    background: var(--paper); border-bottom: 1px solid var(--line);
}
.studio-brand { display: inline-flex; align-items: center; gap: .6rem; color: var(--ink); text-decoration: none; }
.brand-emblem {
    display: inline-grid; place-items: center; width: 34px; height: 34px;
    background: var(--iris); border-radius: 9px; color: #fff;
}
.brand-emblem .icon { width: 1.5rem; height: 1.5rem; }
.wordmark { font: italic 600 1.95rem/.96 Georgia, serif; letter-spacing: -.065em; }
.studio-name { color: var(--muted); font-size: .86rem; padding-left: 1rem; border-left: 1px solid var(--line); }
.section-nav, .account, .account a, .section-nav a { display: flex; align-items: center; }
.section-nav { gap: .2rem; margin-left: clamp(0rem, 1.6vw, 1.5rem); }
.section-nav a {
    gap: .45rem; padding: .42rem .85rem; border-radius: 6px;
    color: var(--muted); font-size: .92rem; text-decoration: none;
}
.section-nav a[aria-current=page] { color: var(--iris); background: var(--iris-light); font-weight: 650; }
.account { margin-left: auto; gap: .9rem; }
.account a { text-decoration: none; color: var(--muted); }
.layout-switch { font-size: .85rem; gap: .4rem; }
.site-link { padding: .4rem; }
#articles-panel {
    display: grid; grid-template-columns: 264px minmax(0, 1fr);
    min-height: calc(100dvh - 64px);
}
#articles-panel[data-layout=manage], #articles-panel.is-focused { display: block; }
#articles-panel[data-layout=manage] > .shelf,
#articles-panel[data-layout=manage][data-pane=overview] > .desk,
#articles-panel[data-pane=editor] > #studio-overview,
#articles-panel[data-layout=write] #return-overview,
#articles-panel.is-focused > .shelf,
body:has(#articles-panel.is-focused:not([hidden])) .mast { display: none; }
#articles-panel.is-focused { min-height: 100dvh; }
body:has(#articles-panel.is-focused:not([hidden])) { background: #f9f9fc; }
.shelf {
    display: flex; flex-direction: column; min-width: 0;
    background: var(--shelf); border-right: 1px solid var(--line); padding: 1.65rem 1rem 1.3rem;
}
.shelf-head { display: flex; align-items: center; justify-content: space-between; padding: 0 .4rem; }
.shelf h2 { margin: 0; font-size: 1.12rem; letter-spacing: .04em; }
#toggle-list { display: none; }
.new { margin: .95rem .25rem 1.15rem; min-height: 37px; }
#index { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.library-search {
    margin: 0 .25rem; display: flex; align-items: center; gap: .42rem;
    background: #fff; border: 1px solid var(--line); border-radius: 7px; padding: .4rem .58rem;
}
.library-search .icon { color: #73788d; width: 1.02rem; }
.library-search input { border: 0; width: 100%; min-width: 0; padding: 0; background: transparent; font-size: .86rem; }
.library-search input:focus { outline: 0; }
.library-search:focus-within { outline: 2px solid #8073c9; }
.filter-row { display: flex; align-items: center; justify-content: space-between; margin: 1.3rem .42rem .45rem; font-size: .78rem; color: var(--muted); }
.filter-row label { font-weight: 650; }
.filter-row select { border: 0; padding: .2rem; background: transparent; font-size: .78rem; }
#posts { list-style: none; margin: 0; padding: 0; }
#posts li + li { margin-top: .18rem; }
#posts button {
    display: block; width: 100%; text-align: left; border: 1px solid transparent;
    border-radius: 7px; padding: .65rem .72rem; background: transparent;
}
#posts button[aria-current=true] { background: #e9e7f6; border-color: #d3d0e9; color: #3b376f; }
#posts button:hover { background: #eeedf5; }
#posts button > span:first-child {
    display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .93rem; font-weight: 560;
}
#posts button small { display: block; color: var(--muted); font-size: .75rem; margin-top: .25rem; }
#posts button small::before {
    content: "";
    display: inline-block;
    width: 5px;
    height: 5px;
    margin: 0 .38rem .12rem 0;
    border-radius: 50%;
    background: #9092a5;
}
#posts button[data-status="有未发布修改"] small::before { background: #a6772f; }
#posts button[data-status="已上线"] small::before { background: #4f816c; }
#posts button[data-status="等待上线"] small::before { background: #6c5fa2; }
.library-empty { margin: .7rem .35rem; font-size: .86rem; color: var(--muted); }
.manage {
    display: flex; align-items: center; gap: .55rem; margin-top: auto;
    padding: 1rem .55rem .1rem; border: 0; border-top: 1px solid var(--line);
    border-radius: 0; background: transparent; color: var(--muted); font-size: .88rem;
}
.desk {
    width: 100%; min-width: 0; max-width: 1320px; margin: 0 auto;
    padding: 0 clamp(1.3rem, 3.4vw, 3.6rem) 3rem;
}
.command {
    display: flex; align-items: center; justify-content: space-between; gap: .7rem; flex-wrap: wrap;
    padding: .9rem 0; border-bottom: 1px solid #dddfe7; min-height: 67px;
}
.command-actions, .modes, .save, .modes button, #return-overview { display: inline-flex; align-items: center; }
.command-actions { gap: .65rem; margin-left: auto; }
.command-status { flex: 1 1 12rem; min-width: 0; }
.command-status .publication { margin: .12rem 0 0; font-size: .76rem; }
.settings-shortcut { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.4rem; font-size: .84rem; }
.save { gap: .45rem; font-size: .83rem; color: var(--muted); }
.cloud-icon { display: inline-flex; color: #4b7669; }
.save:has(#save[data-state=error]) { color: #953b43; }
.save:has(#save[data-state=error]) .cloud-icon { color: inherit; }
.save:has(#save[data-state=dirty]) .cloud-icon { color: #8d6b35; }
.modes { gap: 2px; background: #e7e8ef; border: 1px solid #dbdde6; padding: 2px; border-radius: 7px; }
.modes button { justify-content: center; gap: .4rem; border: 0; border-radius: 5px; padding: .36rem .65rem; font-size: .84rem; color: var(--muted); background: transparent; }
.modes button[aria-pressed=true] { color: var(--iris); background: white; font-weight: 650; box-shadow: 0 1px 3px #282e4919; }
#focus-mode { border: 1px solid var(--line); background: white; }
#focus-mode span { display: inline-flex; }
#focus-mode[aria-pressed=false] .focus-out, #focus-mode[aria-pressed=true] .focus-in { display: none; }
#return-overview { gap: .4rem; color: var(--iris); border: 0; background: transparent; }
#editor, .publication, #conflict, .desk > #notice:not(:empty) { max-width: 818px; margin-left: auto; margin-right: auto; }
#editor { margin-top: 1.55rem; }
fieldset { border: none; margin: 0; padding: 0; min-width: 0; }
.paper {
    min-width: 0; padding: clamp(1.6rem, 3.65vw, 3.8rem) clamp(1.6rem, 4.6vw, 5.2rem) 1.75rem;
    background: var(--paper); border: 1px solid #dddfe8; border-radius: 10px;
    box-shadow: 0 3px 11px #25274409, 0 1px 2px #25274404;
}
.title, #body { display: block; width: 100%; border: 0; padding: 0; background: transparent; resize: none; }
.title {
    field-sizing: content; min-height: 1.45em; overflow: auto;
    font: 650 clamp(1.85rem, 3.1vw, 2.85rem)/1.4 var(--serif);
    letter-spacing: .015em; color: #202435;
}
.title::placeholder, #body::placeholder { color: #85899d; }
.title:focus-visible, #body:focus-visible { outline-offset: 5px; outline: 1px dashed #aaa6cb; }
.byline { display: flex; align-items: center; gap: .6rem; min-height: 20px; margin: .75rem 0 1.2rem; color: var(--muted); font-size: .8rem; }
.byline span { display: inline-flex; align-items: center; gap: .36rem; }
.byline i { width: 1px; height: .8rem; background: #d4d5e1; }
.byline .icon { width: .95rem; height: .95rem; }
.tools {
    display: flex; align-items: center; gap: .18rem; flex-wrap: wrap;
    padding: .33rem 0; border-top: 1px solid #e6e6ed; border-bottom: 1px solid #e6e6ed;
}
.tools button { display: inline-flex; align-items: center; gap: .36rem; padding: .43rem .48rem; border: 0; border-radius: 5px; background: transparent; color: #51556b; font-size: .85rem; }
.tools button:first-child { margin-left: -.45rem; }
.tools #insert-img { color: var(--iris); font-weight: 600; }
.tool-divider { width: 1px; height: 1.05rem; background: #d9dae4; margin: 0 .3rem; }
#body, .prose {
    min-height: 285px; margin: 1.5rem 0 0;
    font: 400 1.1rem/1.95 var(--reading); color: #333649; letter-spacing: .012em;
}
#body { field-sizing: content; min-height: max(285px, 27vh); }
.prose { overflow-wrap: anywhere; }
.prose > :first-child { margin-top: 0; }
.prose p { white-space: pre-wrap; }
.prose h2 { font-size: 1.5rem; }
.prose blockquote { margin: 1rem 0; border-left: 3px solid #c8c4e2; padding-left: 1rem; color: var(--muted); }
.prose pre { background: var(--shelf); padding: .8rem; overflow: auto; }
.prose img { max-width: 100%; max-height: 24rem; }
.article-settings {
    margin: .9rem 0 0; background: var(--paper); border: 1px solid var(--line); border-radius: 8px;
}
.article-settings > summary {
    display: flex; align-items: center; gap: .8rem; list-style: none; cursor: pointer;
    padding: .85rem 1.15rem; font-size: .91rem;
}
.article-settings > summary::-webkit-details-marker { display: none; }
.article-settings > summary > span { display: inline-flex; align-items: center; gap: .5rem; color: var(--ink); font-weight: 650; }
.article-settings > summary small { color: var(--muted); }
.article-settings > summary > .icon { margin-left: auto; color: var(--muted); }
.article-settings[open] > summary > .icon { transform: rotate(180deg); }
.settings-content { border-top: 1px solid var(--line); padding: 1.25rem; }
.field, .cover-box { display: grid; gap: .45rem; align-content: start; min-width: 0; }
.field > textarea, .field > input, .term-form input, #comments-panel textarea {
    width: 100%; min-width: 0; padding: .45rem .6rem; border: 1px solid var(--line); border-radius: 6px; background: #fff;
}
.field > textarea, #comments-panel textarea { resize: vertical; }
.settings-grid, .taxonomy { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1.25rem; margin-top: 1.1rem; }
.cover-box button { display: inline-flex; gap: .4rem; align-items: center; }
.cover-box img { max-width: 100%; max-height: 8rem; object-fit: contain; object-position: left; }
.destructive { border-top: 1px solid var(--line); margin-top: 1.2rem; padding-top: 1rem; }
.term-list, .term-form { display: flex; flex-wrap: wrap; gap: .35rem .5rem; margin: .4rem 0; }
.term-list label { display: inline-flex; align-items: center; gap: .25rem; overflow-wrap: anywhere; }
.term-list input { accent-color: var(--iris); }
.term-form { flex-wrap: nowrap; }
.term-form input { flex: 1; }
.term-form button { flex: none; }
.publication { font-size: .82rem; color: var(--muted); margin-top: .8rem; display: flex; gap: .4rem; flex-wrap: wrap; }
.empty-editor { margin: 12vh auto; text-align: center; max-width: 32rem; }
.empty-editor h1 { font: 600 2rem var(--serif); margin: .8rem 0; }
.empty-editor p { color: var(--muted); }
.empty-icon { display: inline-grid; place-items:center; width: 55px; height: 55px; color: var(--iris); background: #e9e7f5; border: 1px solid #dad7ee; border-radius: 12px; }
.empty-icon .icon { width: 1.65rem; height: 1.65rem; }
#notice:not(:empty), #conflict { padding: .85rem 1rem; border-radius: 6px; border: 1px solid #cfbda2; color: #705226; background: #fff8ed; }
#notice:empty { display: none; }
#conflict { margin-top: 1rem; }
dialog {
    width: min(90vw, 32rem); max-height: 85dvh; padding: 1.5rem; border: 1px solid var(--line); border-radius: 10px;
    color: var(--ink); background: var(--paper); box-shadow: 0 10px 50px #12132f30;
}
dialog::backdrop { background: #171a3290; }
dialog h2 { margin: 0 0 .7rem; font: 650 1.5rem var(--serif); }
dialog h3 { font-size: 1rem; margin: 1rem 0 .35rem; }
dialog p { color: var(--muted); }
.managed-terms { display: grid; gap: .4rem; margin: .5rem 0; padding: 0; list-style: none; }
.managed-terms li { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; }
.managed-terms li span { overflow-wrap: anywhere; }
.managed-terms button { flex: none; font-size: .85rem; }
#comments-panel {
    width: min(100% - 2rem, 52rem); margin: 1.8rem auto 5rem; padding: 1.6rem clamp(1rem, 3vw, 2.75rem);
    background: var(--paper); border: 1px solid var(--line); border-radius: 10px;
}
.comments-head, #comments-panel .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .7rem; }
.comments-head { justify-content: space-between; border-bottom: 1px solid var(--line); }
.comments-head h1 { margin: 0 0 .55rem; font: 650 1.85rem/1.5 var(--serif); }
#comments-status, #comments-panel .meta { color: var(--muted); font-size: .9rem; }
#comments-panel h2 { margin: 1.7rem 0 .3rem; font-size: 1.15rem; }
#comments-panel article { border-bottom: 1px solid var(--line); padding: 1rem 0; scroll-margin-top: .7rem; overflow-wrap: anywhere; }
#comments-panel h3 { margin: 0; font-size: 1rem; }
#comments-panel .meta { margin: .15rem 0; }
#comments-panel .body { white-space: pre-wrap; }
#comments-panel details { margin-top: .6rem; }
#comments-panel summary { cursor: pointer; width: fit-content; color: var(--iris); }
#comments-panel textarea { display:block; min-height:6rem; margin:.4rem 0; }
@media (min-width: 1550px) {
    #articles-panel[data-layout=write]:not(.is-focused) { grid-template-columns: minmax(264px, 17.5vw) minmax(0,1fr); }
    .shelf { padding-inline: clamp(1rem,1.3vw,2rem); }
}
@media (max-width: 980px) {
    #articles-panel[data-layout=write]:not(.is-focused) { grid-template-columns: 224px minmax(0, 1fr); }
    .mast { gap: .7rem; }
    .desk { padding-inline: 1.2rem; }
    .paper { padding-inline: 2rem; }
    .command-actions { gap: .35rem; }
    .settings-shortcut span { display: none; }
}
@media (max-width: 760px) {
    .mast { min-height: 0; flex-wrap: wrap; gap: .25rem .6rem; padding: .55rem 1rem .3rem; }
    .brand-emblem { width: 29px; height: 29px; border-radius: 7px; }
    .wordmark { font-size: 1.6rem; }
    .studio-name { border-left: 0; padding-left: 0; font-size: .78rem; }
    .account { gap: .4rem; }
    .account .icon-button { width: 1.75rem; }
    .section-nav { order: 1; width: 100%; margin: .22rem 0 0; }
    .section-nav a { padding: .3rem .55rem; font-size: .86rem; }
    .layout-switch { font-size: .78rem; }
    .site-link { padding: .2rem; }
    #articles-panel, #articles-panel[data-layout=write]:not(.is-focused) { display: block; }
    .shelf { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: .3rem .65rem; padding: .7rem 1rem; border-right: 0; border-bottom: 1px solid var(--line); }
    .shelf-head { justify-content: flex-start; gap: .7rem; padding: 0; }
    .shelf h2 { font-size: 1rem; }
    #toggle-list { display: inline-block; border: 0; padding: .35rem .15rem; background: transparent; color: var(--iris); font-size: .8rem; }
    .new { margin: 0; min-height: 0; }
    button.new { padding: .36rem .6rem; font-size: .86rem; }
    #index { grid-column: 1/-1; padding: .4rem 0; }
    .shelf:not(.expanded) #index { display: none; }
    #posts { max-height: 40dvh; overflow: auto; }
    .manage { margin-top: .6rem; }
    .desk { padding: 0 .7rem 2rem; }
    .command { padding: .65rem .15rem; gap: .45rem; min-height: 0; }
    .command-actions { gap: .35rem; }
    .command-status { flex: 1 1 100%; }
    .command-actions { width: 100%; }
    .command-actions #publish { margin-left: auto; }
    .settings-shortcut { min-height: 2rem; padding: .3rem .48rem; }
    .settings-shortcut span { display: inline; }
    .modes button { padding: .29rem .45rem; font-size: .8rem; }
    .modes .icon { display: none; }
    #focus-mode { width: 2rem; height: 2rem; }
    #publish { padding: .38rem .65rem; font-size: .85rem; }
    #publish .icon { display: none; }
    .save { gap: .3rem; font-size: .77rem; }
    .save .icon { width: 1rem; }
    #editor { margin-top: .7rem; }
    .paper { border-radius: 7px; padding: 1.4rem 1.1rem; }
    .title { font-size: clamp(1.5rem, 6.4vw, 1.85rem); }
    .byline { margin: .5rem 0 .8rem; }
    .tools { gap: .03rem; }
    .tools button { padding: .42rem .37rem; }
    #body, .prose { min-height: 16rem; font-size: 1.07rem; line-height: 1.9; margin-top: 1.05rem; }
    .article-settings > summary { padding: .7rem .85rem; gap: .45rem; }
    .article-settings > summary small { font-size: .75rem; }
    .settings-grid, .taxonomy { grid-template-columns: 1fr; gap: .9rem; }
    #comments-panel { width: calc(100% - 1.4rem); margin-top: .7rem; }
}
@media (max-width: 370px) {
    .mast { padding-inline: .65rem; }
    .studio-name { display: none; }
    .command { row-gap: .4rem; }
    .command-actions { margin-left: auto; }
    .save { font-size: .75rem; }
    .paper { padding-inline: .85rem; }
}
`;
