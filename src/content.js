// 在 zeta 创作者中心页加一个「导出 charx」按钮：列出自己的作品，勾选后逐个导出成 .charx 下载。
// 用的是网页自己登录后放在 cookie TOKEN 里的令牌，不经过任何第三方。
/* global buildCharx, charxFileName, makeZip */

const API = "https://api.zeta-ai.io";

function token() {
  const c = document.cookie.split(";").map((s) => s.trim()).find((s) => s.startsWith("TOKEN="));
  return c ? decodeURIComponent(c.slice(6)) : "";
}

async function api(path) {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token()}`, "X-Client-Type": "web" } });
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.json();
}

async function listPlots() {
  const all = [];
  let cursor = "";
  do {
    const j = await api(`/v1/plots/creator?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    all.push(...(j.plots || []));
    cursor = j.nextCursor || "";
  } while (cursor);
  return all;
}

async function fetchAsset(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { data: new Uint8Array(await r.arrayBuffer()), contentType: r.headers.get("content-type") };
}

// 设定集：草稿里只有 lorebookIds，已发布的作品带 lorebooks（可能没有条目），都按 id 取一遍全文。
async function lorebooksOf(plot) {
  const ids = plot.draft?.lorebookIds || (plot.lorebooks || []).map((l) => l.id);
  const out = [];
  for (const id of ids.filter(Boolean)) out.push(await api(`/v1/lorebooks/${id}`));
  return out;
}

function download(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const pageLang = () => location.pathname.split("/")[1] || "ko";
const plotName = (p) => p.draft?.name || p.name || p.id;
// 界面文案在 _locales/<语言>/messages.json，跟随浏览器界面语言（中 / 英 / 日 / 韩），缺省英文。
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String));
const STATUS = { RELEASE: t("statusRelease"), PRERELEASE: t("statusPrerelease") };

// ---- UI ----

const host = document.createElement("div");
const root = host.attachShadow({ mode: "open" });
root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; font: 13px/1.5 system-ui, sans-serif; }
  /* 照 zeta「创作」浮动按钮（CreateFloatingButton）：48px 紫色圆、20px 灰白图标、同款阴影 */
  #fab { position: fixed; right: 20px; bottom: 20px; z-index: 50; display: flex; align-items: center;
    justify-content: center; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 9999px;
    background: rgb(103, 40, 255); color: #e5e7eb; cursor: pointer;
    box-shadow: rgba(0, 0, 0, .12) 0 4px 13px -3px, rgba(0, 0, 0, .14) 0 8px 41px -2px; }
  #fab:hover { filter: brightness(1.1); }
  #fab svg { width: 20px; height: 20px; }
  #panel { position: fixed; right: 20px; bottom: 80px; z-index: 2147483647; width: 380px; max-height: 70vh;
    display: none; flex-direction: column; background: #1f1f23; color: #eee; border-radius: 10px;
    box-shadow: 0 4px 24px #000a; overflow: hidden; }
  #panel.open { display: flex; }
  header, footer { display: flex; gap: 8px; align-items: center; padding: 10px 12px; background: #2a2a30; }
  header b { flex: 1; }
  #list { overflow: auto; padding: 4px 0; flex: 1; }
  label { display: flex; gap: 8px; align-items: center; padding: 6px 12px; cursor: pointer; }
  label:hover { background: #2f2f36; }
  label span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  label small { color: #999; }
  button { padding: 5px 12px; border: 0; border-radius: 6px; background: #444; color: #fff; cursor: pointer; }
  button.primary { background: #7c3aed; }
  button:disabled { opacity: .5; cursor: default; }
  #log { max-height: 120px; overflow: auto; padding: 6px 12px; color: #bbb; white-space: pre-wrap; border-top: 1px solid #333; }
  #log:empty { display: none; }
</style>
<button id="fab"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 21h16"/></svg></button>
<div id="panel">
  <header><b id="title"></b><button id="reload"></button></header>
  <div id="list"></div>
  <footer><label style="padding:0"><input type="checkbox" id="all"><span id="allLabel"></span></label>
    <span style="flex:1"></span><button id="go" class="primary" disabled></button></footer>
  <div id="log"></div>
</div>`;

const $ = (s) => root.querySelector(s);
$("#fab").title = t("fab");
$("#fab").setAttribute("aria-label", t("fab"));
$("#title").textContent = t("title");
$("#reload").textContent = t("reload");
$("#allLabel").textContent = t("selectAll");
$("#go").textContent = t("exportSelected");
const log = (s) => {
  $("#log").textContent += s + "\n";
  $("#log").scrollTop = 1e9;
};
let plots = [];
let busy = false;

function selected() {
  return [...root.querySelectorAll("#list input:checked")].map((i) => plots[+i.value]);
}

function syncButtons() {
  const n = selected().length;
  $("#go").disabled = busy || n === 0;
  $("#go").textContent = n ? t("exportSelectedN", n) : t("exportSelected");
  $("#all").checked = n > 0 && n === plots.length;
}

async function load() {
  $("#list").textContent = t("loading");
  if (!token()) {
    $("#list").textContent = t("notLoggedIn");
    return;
  }
  try {
    plots = await listPlots();
  } catch (e) {
    $("#list").textContent = t("listFailed", e.message);
    return;
  }
  $("#list").replaceChildren(
    ...plots.map((p, i) => {
      const l = document.createElement("label");
      l.innerHTML = `<input type="checkbox" value="${i}"><span></span><small></small>`;
      l.querySelector("span").textContent = plotName(p);
      l.querySelector("small").textContent = STATUS[p.status] || p.status || "";
      return l;
    }),
  );
  if (!plots.length) $("#list").textContent = t("noPlots");
  syncButtons();
}

async function exportSelected() {
  busy = true;
  syncButtons();
  const todo = selected();
  let ok = 0;
  for (const [i, p] of todo.entries()) {
    log(`[${i + 1}/${todo.length}] ${plotName(p)}…`);
    try {
      // 列表里的就是作者视角的全文（含草稿）；设定集另取
      const { files, stats } = await buildCharx(p, { lorebooks: await lorebooksOf(p), fetchAsset, pageLang: pageLang() });
      download(charxFileName(p), makeZip(files));
      ok++;
      log("  " + t("exportStats", stats.characters, stats.openings, stats.loreEntries, stats.assets) +
        (stats.failedAssets.length ? t("assetsFailed", stats.failedAssets.length) : ""));
      await new Promise((r) => setTimeout(r, 400)); // 连续下载太快会被浏览器吞掉
    } catch (e) {
      log(`  ✗ ${e.message}`);
    }
  }
  log(t("done", ok, todo.length));
  busy = false;
  syncButtons();
}

$("#fab").onclick = () => {
  const open = $("#panel").classList.toggle("open");
  if (open && !plots.length) load();
};
$("#reload").onclick = load;
$("#list").onchange = syncButtons;
$("#all").onchange = (e) => {
  root.querySelectorAll("#list input").forEach((i) => (i.checked = e.target.checked));
  syncButtons();
};
$("#go").onclick = exportSelected;

// zeta 是单页应用，换页不重新注入：按地址显示 / 隐藏，并贴在「创作」+ 按钮左边。
// 找不到 + 按钮（改版等）就留在右下角。
// ponytail: 250ms 轮询一次地址和位置，够用；要省就改成 ResizeObserver + 拦 history.pushState。
const PLUS = 'svg[data-sentry-source-file="CreateFloatingButton.tsx"], svg path[d^="M13 3a1 1 0 1 0-2 0v8H3"]';
function place() {
  const on = location.pathname.includes("/creator-center");
  host.style.display = on ? "" : "none";
  if (!on) return;
  const r = document.querySelector(PLUS)?.closest("button")?.getBoundingClientRect();
  const right = r?.width ? document.documentElement.clientWidth - r.left + 12 : 20; // 与 + 间隔 12px
  const bottom = r?.width ? document.documentElement.clientHeight - r.bottom : 20;
  Object.assign($("#fab").style, { right: right + "px", bottom: bottom + "px" });
  Object.assign($("#panel").style, { right: right + "px", bottom: bottom + 60 + "px" });
}
document.documentElement.append(host);
place();
setInterval(place, 250);
