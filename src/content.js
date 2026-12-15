// 在 zeta 创作者中心的作品列表里：每行加一个下载图标，工具栏加「批量选择」，把作品导出成 .charx 下载。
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


// ---- 导出 ----

let plotsCache = null;
async function plotById(id) {
  plotsCache ||= listPlots();
  let p = (await plotsCache).find((x) => x.id === id);
  if (!p) { // 刚新建的作品不在缓存里，重取一次
    plotsCache = listPlots();
    p = (await plotsCache).find((x) => x.id === id);
  }
  if (!p) throw new Error(`plot ${id} not found`);
  return p;
}

async function exportOne(id) {
  if (!token()) throw new Error(t("notLoggedIn"));
  const p = await plotById(id);
  // 列表里的就是作者视角的全文（含草稿）；设定集另取
  const { files, stats } = await buildCharx(p, { lorebooks: await lorebooksOf(p), fetchAsset, pageLang: pageLang() });
  download(charxFileName(p), makeZip(files));
  return t("exportStats", stats.characters, stats.openings, stats.loreEntries, stats.assets) +
    (stats.failedAssets.length ? t("assetsFailed", stats.failedAssets.length) : "");
}

// ---- 注入到 zeta 自己的列表里 ----
// 行：链接到 /plots/<id>/edit（未发布区）或 /plots/<id>/profile（作品列表）的 <a>。
// 按钮样式直接抄同一行里 zeta 自己的图标按钮的 class，跟着站点走。

const ROW_LINK = /\/plots\/([0-9a-f-]{36})\/(edit|profile)$/;
// 图标用 DOM 现建，不拼 HTML 字符串（AMO 审核会标 innerHTML）
const ICON = ["M12 3v12m-5-5 5 5 5-5M4 21h16", 2];
const OK_ICON = ["m5 12 5 5 9-10", 2.5];
const FAIL_ICON = ["M6 6l12 12M18 6 6 18", 2.5];
function svg([d, width], cls) {
  const ns = "http://www.w3.org/2000/svg";
  const el = document.createElementNS(ns, "svg");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", d);
  const attrs = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": width,
    "stroke-linecap": "round", "stroke-linejoin": "round" };
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (cls) el.setAttribute("class", cls);
  el.append(path);
  return el;
}

document.head.append(Object.assign(document.createElement("style"), { textContent: `
  .zpe-dl[disabled] svg { animation: zpe-pulse 1s ease-in-out infinite; }
  @keyframes zpe-pulse { 50% { opacity: .3; } }
  .zpe-dl.zpe-fail { color: #f87171; }
  .zpe-check { flex-shrink: 0; width: 20px; height: 20px; border-radius: 9999px; border: 1.5px solid rgb(255 255 255 / .3);
    display: flex; align-items: center; justify-content: center; color: #fff; }
  .zpe-check.on { background: rgb(103, 40, 255); border-color: rgb(103, 40, 255); }
  .zpe-check svg { width: 14px; height: 14px; visibility: hidden; }
  .zpe-check.on svg { visibility: visible; }
  .zpe-bar button[disabled] { opacity: .4; cursor: default; }
  .zpe-primary { color: rgb(149, 107, 255) !important; }
`}));

const state = { selecting: false, selected: new Set(), busy: false, status: "" };

function rows() {
  return [...document.querySelectorAll("a[href*='/plots/']")].flatMap((a) => {
    const m = ROW_LINK.exec(a.getAttribute("href") || "");
    if (!m) return [];
    const item = a.closest("[data-sentry-component='CreatorCenterMyPlotListItem']");
    // 作品列表：<item><div flex-row><a/><div 按钮组/></div></item>；未发布区：整张卡片就是 <a>，按钮组在里面
    return [{ id: m[1], link: a, box: item ? item.firstElementChild : a, card: !item }];
  });
}

function setIcon(btn, icon, title) {
  btn.querySelector("svg").replaceWith(svg(icon, btn.dataset.svgClass));
  btn.title = title;
}

async function runOne(btn, id) {
  btn.disabled = true;
  btn.classList.remove("zpe-fail");
  try {
    setIcon(btn, OK_ICON, await exportOne(id));
  } catch (e) {
    btn.classList.add("zpe-fail");
    setIcon(btn, FAIL_ICON, t("exportFailed", e.message));
  }
  btn.disabled = false;
  setTimeout(() => setIcon(btn, ICON, t("exportOne")), 3000);
}

function addDownload(r) {
  if (r.box.querySelector(".zpe-dl")) return;
  const sib = r.box.querySelector("button");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "zpe-dl " + (sib?.className || "");
  btn.dataset.svgClass = sib?.querySelector("svg")?.getAttribute("class") || "";
  btn.append(svg(ICON, btn.dataset.svgClass));
  if (!sib) Object.assign(btn.style, { width: "32px", height: "32px", color: "rgb(255 255 255 / .5)", background: "none", border: 0 });
  btn.title = t("exportOne");
  btn.setAttribute("aria-label", t("exportOne"));
  btn.addEventListener("click", (e) => {
    e.preventDefault(); // 未发布区的按钮在 <a> 里面，别跳转
    e.stopPropagation();
    if (!btn.disabled) runOne(btn, r.id);
  });
  if (sib) sib.parentElement.prepend(btn);
  else r.box.append(btn);
}

function syncCheck(r) {
  let c = r.box.querySelector(":scope > .zpe-check");
  if (!state.selecting) return c?.remove();
  if (!c) {
    c = document.createElement("span");
    c.className = "zpe-check";
    c.append(svg(OK_ICON));
    c.style.margin = r.card ? "0 12px 0 16px" : "0 12px 0 0";
    r.box.prepend(c);
  }
  c.classList.toggle("on", state.selected.has(r.id));
}

// 工具栏：zeta 的「类型 / 更新顺序」那一组，按钮 class 抄它的
function syncBar() {
  const group = document.querySelector("[data-sentry-component='CreatorCenterMyPlotListTabBar']")?.lastElementChild;
  if (!group) return;
  let bar = group.querySelector(".zpe-bar");
  if (!bar) {
    const ref = group.querySelector("button");
    const span = ref?.querySelector("span")?.getAttribute("class") || "";
    bar = document.createElement("div");
    bar.className = "zpe-bar";
    bar.style.cssText = "display:flex;align-items:center;gap:16px";
    for (const k of ["select", "all", "go", "cancel"]) {
      const b = Object.assign(document.createElement("button"), { type: "button", className: ref?.className || "" });
      b.dataset.k = k;
      b.append(Object.assign(document.createElement("span"), { className: span }));
      bar.append(b);
    }
    bar.onclick = (e) => {
      const k = e.target.closest("button")?.dataset.k;
      if (k === "select") state.selecting = true;
      if (k === "cancel") { state.selecting = false; state.selected.clear(); }
      if (k === "all") {
        const ids = rows().map((r) => r.id);
        const every = ids.every((id) => state.selected.has(id));
        ids.forEach((id) => (every ? state.selected.delete(id) : state.selected.add(id)));
      }
      if (k === "go") exportSelected();
      tick();
    };
    group.prepend(bar);
  }
  const btn = (k) => bar.querySelector(`[data-k="${k}"]`);
  const label = (k, s) => (btn(k).firstElementChild.textContent = s);
  label("select", t("select"));
  label("all", t("selectAll"));
  label("go", state.status || t("exportSelectedN", state.selected.size));
  label("cancel", t("cancel"));
  btn("select").hidden = state.selecting;
  for (const k of ["all", "go", "cancel"]) btn(k).hidden = !state.selecting;
  btn("go").firstElementChild.classList.add("zpe-primary");
  btn("go").disabled = state.busy || !state.selected.size;
  btn("all").disabled = btn("cancel").disabled = state.busy;
}

async function exportSelected() {
  const ids = [...state.selected];
  state.busy = true;
  let ok = 0;
  for (const [i, id] of ids.entries()) {
    state.status = t("exporting", i + 1, ids.length);
    tick();
    try {
      await exportOne(id);
      ok++;
      await new Promise((r) => setTimeout(r, 400)); // 连续下载太快会被浏览器吞掉
    } catch (e) {
      console.warn("[zeta-plot-exporter]", id, e);
    }
  }
  state.status = t("done", ok, ids.length);
  state.busy = false;
  state.selected.clear();
  tick();
  setTimeout(() => { state.status = ""; state.selecting = false; tick(); }, 3000);
}

// 选择模式下点整行 = 勾选 / 取消，不跳转（捕获阶段拦在 React 之前）
document.addEventListener("click", (e) => {
  if (!state.selecting || e.target.closest(".zpe-dl")) return;
  const r = rows().find((x) => x.box.contains(e.target) || x.link.contains(e.target));
  if (!r || state.busy) return;
  e.preventDefault();
  e.stopPropagation();
  state.selected.has(r.id) ? state.selected.delete(r.id) : state.selected.add(r.id);
  tick();
}, true);

// zeta 是单页应用、列表会重渲染：定时补一遍。
// ponytail: 500ms 轮询，够用；要省就换 MutationObserver。
function tick() {
  if (!location.pathname.includes("/creator-center")) return;
  rows().forEach((r) => { addDownload(r); syncCheck(r); });
  syncBar();
}
tick();
setInterval(tick, 500);
