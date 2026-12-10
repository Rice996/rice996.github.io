export const studioCSS = String.raw`
:root {
    color-scheme: light;
    --ink: #193842;
    --muted: #526974;
    --line: #cbd7dc;
    --blue: #145a69;
    --shelf: #eaf1f3;
    --paper: #fff;
    font: 16px/1.55 "Source Sans 3","PingFang SC","Microsoft YaHei",sans-serif;
    color: var(--ink);
    background: var(--paper);
}

* {
    box-sizing: border-box;
}

body {
    margin: 0;
}

button,input,textarea {
    font: inherit;
    color: inherit;
}

button {
    padding: .35rem .72rem;
    background: white;
    border: 1px solid var(--line);
    border-radius: .35rem;
    cursor: pointer;
}

button:hover {
    border-color: var(--blue);
    background: #f2f7f8;
}

button:disabled {
    cursor: wait;
    opacity: .6;
}

button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible {
    outline: 3px solid #187587;
    outline-offset: 2px;
}

a {
    color: var(--blue);
    text-underline-offset: 3px;
}

button.primary {
    background: var(--blue);
    border-color: var(--blue);
    color: white;
    font-weight: 650;
    padding: .56rem 1.1rem;
}

button.primary:hover {
    background: #0d4652;
}

.mast {
    min-height: 4.2rem;
    display: flex;
    align-items: center;
    gap: 1rem;
    border-bottom: 1px solid var(--line);
    padding: .5rem clamp(1rem,3vw,3.5rem);
}

.brand {
    font: italic 600 1.9rem/1 Georgia,serif;
    color: var(--ink);
    text-decoration: none;
}

.mast>span {
    padding-left: 1rem;
    border-left: 1px solid var(--line);
    letter-spacing: .08em;
}

.mast nav {
    margin-left: clamp(.3rem, 2vw, 2rem);
    display: flex;
    gap: 1.3rem;
    font-size: .9rem;
}

.mast nav a {
    text-decoration: none;
    padding: .4rem .15rem;
}

.mast nav a[aria-current="page"] {
    box-shadow: inset 0 -3px var(--blue);
    color: var(--ink);
    font-weight: 700;
}

.mast .account {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: .65rem;
    font-size: .88rem;
}

.account a {
    text-decoration: none;
}

#articles-panel {
    display: grid;
    grid-template-columns: clamp(15rem,23vw,21rem) minmax(0,1fr);
    min-height: calc(100vh - 4.2rem);
}

#comments-panel {
    width: min(100%, 52rem);
    margin: 0 auto;
    padding: 2rem clamp(1.2rem, 4vw, 3rem) 5rem;
}

.comments-head, #comments-panel .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .65rem;
}

.comments-head {
    justify-content: space-between;
    border-bottom: 1px solid var(--line);
}

.comments-head h1 {
    margin: 0 0 .5rem;
    font: 600 1.85rem/1.5 "STIX Two Text", "Songti SC", "SimSun", serif;
}

#comments-status, #comments-panel .meta {
    color: var(--muted);
    font-size: .9rem;
}

#comments-panel h2 {
    margin: 1.7rem 0 .3rem;
    font-size: 1.15rem;
}

#comments-panel article {
    border-bottom: 1px solid var(--line);
    padding: 1rem 0 1.2rem;
    scroll-margin-top: .7rem;
    overflow-wrap: anywhere;
}

#comments-panel h3 {
    margin: 0;
    font-size: 1rem;
}

#comments-panel .meta {
    margin: .15rem 0;
}

#comments-panel .body {
    white-space: pre-wrap;
}

#comments-panel details {
    margin-top: .65rem;
}

#comments-panel summary {
    cursor: pointer;
    width: fit-content;
    color: var(--blue);
}

#comments-panel textarea {
    display: block;
    width: 100%;
    min-height: 6rem;
    margin: .35rem 0;
    resize: vertical;
}

.shelf {
    background: var(--shelf);
    padding: 2rem clamp(1rem,2vw,2rem);
    min-width: 0;
}

.shelf h2 {
    margin: 0;
    font-size: 1.15rem;
}

.shelf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.new {
    width: 100%;
    margin: 1.1rem 0 1.25rem;
}

.shelf ul {
    padding: 0;
    list-style: none;
    margin: 0;
}

.shelf li+li {
    margin-top: .2rem;
}

.shelf li button {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 0;
    border-left: 3px solid transparent;
    border-radius: 0;
    padding: .65rem .7rem;
}

.shelf li button[aria-current=true] {
    background: #d5e5e9;
    border-left-color: var(--blue);
}

.shelf li button span {
    display: block;
    overflow-wrap: anywhere;
}

.shelf li small {
    color: var(--muted);
}

.manage {
    margin-top: 1.6rem;
    background: transparent;
}

.desk {
    width: min(55rem,100%);
    margin: 0 auto;
    padding: 2rem clamp(1.2rem,4.5vw,4rem) 4rem;
    min-width: 0;
}

.command,.modes,.tools,.settings,.taxonomy,.term-form {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .55rem;
}

.command,.modes {
    justify-content: space-between;
}

.save,#word-count,.publication {
    color: var(--muted);
    font-size: .9rem;
}

.command {
    border-bottom: 1px solid var(--line);
    padding-bottom: 1rem;
}

fieldset {
    padding: 0;
    border: 0;
    margin: 0;
    min-width: 0;
}

.title,.summary,#body {
    display: block;
    border: 0;
    background: transparent;
    width: 100%;
    resize: vertical;
}

.title {
    font: 600 clamp(1.7rem,4vw,2.65rem)/1.4 "STIX Two Text","Songti SC","SimSun",serif;
    margin: 1.5rem 0 .45rem;
    padding: .2rem 0;
}

.summary {
    font-size: 1rem;
    padding: .2rem 0;
    color: var(--muted);
}

.modes {
    border-bottom: 1px solid var(--line);
    margin-top: 1rem;
}

.modes button {
    border: 0;
    border-radius: 0;
    background: transparent;
    margin-right: 1rem;
    padding: .45rem 0;
}

.modes button[aria-pressed=true] {
    box-shadow: inset 0 -3px var(--blue);
    font-weight: bold;
}

.tools {
    margin-top: .7rem;
}

.tools button,.text {
    background: transparent;
    border: 0;
    color: var(--blue);
    padding: .25rem .4rem;
}

.tools button:hover,.text:hover {
    text-decoration: underline;
}

#body,.prose {
    font: 1.08rem/1.9 "STIX Two Text","Songti SC","SimSun",serif;
    padding: .85rem 0 1rem;
    min-height: 23rem;
}

.prose {
    overflow-wrap: anywhere;
}

.prose>*:first-child {
    margin-top: 0;
}

.prose p {
    white-space: pre-wrap;
}

.prose blockquote {
    margin: 1rem 0;
    border-left: 3px solid var(--line);
    padding: 0 1rem;
    color: var(--muted);
}

.prose pre {
    background: var(--shelf);
    padding: .8rem;
    overflow: auto;
}

.prose img {
    max-width: 100%;
    max-height: 24rem;
    height: auto;
}

.settings,.taxonomy {
    border-top: 1px solid var(--line);
    padding: 1rem 0;
    align-items: flex-start;
    gap: 1.25rem;
}

.field,.cover-box {
    display: grid;
    gap: .4rem;
}

.settings>*,.taxonomy>* {
    flex: 1 1 12rem;
    min-width: 0;
}

input[type=date],.term-form input {
    border: 1px solid var(--line);
    border-radius: .3rem;
    padding: .38rem;
    background: white;
}

.cover-box img {
    object-fit: contain;
    object-position: left;
    max-width: 100%;
    max-height: 8rem;
}

.term-list {
    display: flex;
    flex-wrap: wrap;
    gap: .3rem .45rem;
    margin: .4rem 0;
}

.term-list label {
    display: inline-flex;
    align-items: center;
    gap: .25rem;
    overflow-wrap: anywhere;
}

.term-list input {
    accent-color: var(--blue);
}

.term-form {
    gap: .25rem;
}

.term-form input {
    min-width: 4rem;
    flex: 1;
}

.publication {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: .75rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
}

.publication a {
    display: inline-block;
    margin-left: .3rem;
}

#notice:not(:empty),#conflict {
    color: #703819;
    background: #fcf0dd;
    padding: .8rem 1rem;
    border-left: 3px solid #a56b1f;
}

.sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}

[hidden],#toggle-list {
    display: none!important;
}

dialog {
    border: 1px solid var(--line);
    border-radius: .55rem;
    padding: 1.4rem;
    width: min(90vw,32rem);
    color: var(--ink);
}

dialog::backdrop {
    background: #172e3988;
}

dialog h2 {
    margin: 0 0 .7rem;
}

dialog h3 {
    font-size: 1rem;
    margin: 1rem 0 .35rem;
}

button.danger {
    color: #8b342d;
}

button.danger:hover {
    border-color: #a34940;
    background: #fff4f2;
}

.managed-terms {
    display: grid;
    gap: .35rem;
    margin: .4rem 0 .7rem;
    padding: 0;
    list-style: none;
}

.managed-terms li {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: .65rem;
}

.managed-terms li span {
    overflow-wrap: anywhere;
}

.managed-terms button {
    flex: none;
    font-size: .86rem;
}

dialog ul {
    padding-left: 1.25rem;
}

#term-status {
    color: var(--muted);
}

@media(max-width:760px) {
    .mast {
        min-height: 3.5rem;
        flex-wrap: wrap;
        gap: .2rem .55rem;
    }
    .mast>span {
        padding-left: .55rem;
    }
    .mast nav {
        order: 1;
        width: 100%;
        gap: 1.5rem;
        margin: .15rem 0 0;
        font-size: .94rem;
    }
    #articles-panel {
        display: block;
    }
    .shelf {
        padding: .85rem 1.1rem;
    }
    .shelf-head {
        display: inline-flex;
        gap: .7rem;
        min-height: 2.4rem;
    }
    .new {
        float: right;
        width: auto;
        margin: 0;
    }
    .shelf::after {
        content: "";
        display: block;
        clear: both;
    }
    #toggle-list {
        display: inline-block!important;
        font-size: .85rem;
    }
    .shelf:not(.expanded) #index {
        display: none;
    }
    #index {
        clear: both;
    }
    .shelf ul {
        max-height: 42vh;
        overflow: auto;
    }
    .manage {
        margin-top: .6rem;
    }
    .desk {
        padding-top: 1rem;
    }
    .title {
        margin-top: .9rem;
    }
    #body,.prose {
        min-height: 18rem;
    }
    .command {
        gap: .45rem;
    }
    .command .save {
        max-width: 60%;
    }
}
`;
