// zeta 作品（/v1/plots/creator 的一项）→ charx（CCv3 card.json + extensions.personax + 图片）。
// 映射照搬 20261211-zeta-ai-best-1000/export_charx.py（已在 tensor/story 批量导入验证过），
// 另外补上只有作者看得到的字段：草稿、narrator、示例对话、风格预设、设定集、首轮选项。
// extensions.personax 的格式见 tensor/story internal/biz/story/export.go（CardExt）。

const MAX_OPENINGS = 24;
const MAX_VARCHAR = 255;
const MAX_TONE = 40;
const AUDIO_EXTS = new Set(["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav"]);
const VIDEO_EXTS = new Set(["mp4", "m4v", "webm", "mov"]);

const LANGS = { KOREAN: "ko", JAPANESE: "ja", ENGLISH: "en" };

const SUGGESTIONS_SCHEMA = {
  type: "array",
  items: { type: "object", properties: { title: { type: "string" }, content: { type: "string" } } },
};

// story style.go infoboxFields / castStatusFields（顺序一致）
const INFOBOX_FIELDS = [
  ["date", "date", { type: "string" }],
  ["time", "time_of_day", { type: "string", enum: ["dawn", "morning", "day", "evening", "golden", "night"] }],
  ["weather", "weather", { type: "string", enum: ["clear", "cloudy", "rain", "snow", "fog"] }],
  ["location", "location", { type: "string" }],
  ["cast", "present_cast", { type: "array", items: { type: "string" } }],
  ["relationship", "relationship", { type: "string", description: "在场角色与玩家角色的关系、好感的变化，一两句" }],
  ["inventory", "inventory", {
    type: "array",
    items: { type: "object", properties: { owner: { type: "string" }, items: { type: "array", items: { type: "string" } } } },
  }],
  ["condition", "condition", { type: "string", description: "玩家角色的身体与精神状态，一句话" }],
  ["situation", "situation", { type: "string", description: "眼下的局面，一句话：正在发生什么、接下来要面对什么" }],
];
const CAST_STATUS_FIELDS = [
  ["mood", "此刻的心情，几个字"],
  ["outfit", "此刻的穿着，一句话"],
  ["posture", "此刻的姿势或正在做的动作，一句话"],
  ["goal", "此刻想达成的事，一句话"],
  ["thought", "没说出口的心里话，一句话，用角色自己的口吻"],
];

// zeta infoBoxSetting 的 type → story 的信息框开关
const ZETA_INFOBOX = {
  DATE: "date", DAY_COUNT: "date", TIME: "time", WEATHER: "weather", LOCATION: "location", SITUATION: "situation",
  RELATIONSHIP: "relationship", INVENTORY: "inventory", CONDITION: "condition",
  MOOD: "mood", OUTFIT: "outfit", POSE: "posture", GOAL: "goal", INNER_THOUGHT: "thought",
};

// zeta stylePreset → story StoryStyle（取不到对应值的不填）
const ZETA_STYLE = {
  pov: ["pov", { FIRST_PERSON: "first", SECOND_PERSON: "second", THIRD_PERSON: "third" }],
  tense: ["tense", { PAST: "past", PRESENT: "present" }],
  responseLength: ["length", { SHORT: "short", MEDIUM: "medium", LONG: "long" }],
  developmentStyle: ["dialogue", { DIALOGUE_FOCUSED: "more", ACTION_FOCUSED: "less" }],
  pacing: ["pace", { SLOW: "slow", NATURAL: "natural", FAST: "fast" }],
  difficulty: ["difficulty", { EASY: "easy", NORMAL: "normal", HARD: "hard", NIGHTMARE: "extreme" }],
};

const DEFAULT_TEMPLATES = [
  {
    id: 0, slot: "hud", name: "默认 HUD", enabled: true, sort: 0,
    html: '<div class="hud"><span>{{state.date}}</span><span>{{state.time_of_day}}</span>' +
      "<span>{{state.weather}}</span><span>{{state.location}}</span></div>",
    css: ".hud{display:flex;gap:12px;padding:6px 10px;font-size:12px;color:#fff;background:rgba(0,0,0,0.45)}",
  },
  {
    id: 0, slot: "panel", name: "默认人物面板", enabled: true, sort: 0,
    html: '<div class="panel"><p>在场人物</p><ul>{{#state.present_cast}}<li>{{.}}</li>{{/state.present_cast}}</ul></div>',
    css: ".panel{padding:8px 12px;font-size:14px}.panel ul{margin:0;padding-left:18px}",
  },
  {
    id: 0, slot: "panel", name: "默认行动建议", enabled: true, sort: 0,
    html: '<div class="sugg">{{#state.suggestions}}<span class="sugg-item">' +
      '{{title}}<span class="sugg-content">{{content}}</span></span>{{/state.suggestions}}</div>',
    css: ".sugg{display:flex;flex-wrap:wrap;gap:6px;padding:6px 12px}" +
      ".sugg-item{position:relative;padding:4px 10px;border-radius:12px;font-size:12px;background:rgba(0,0,0,0.06)}" +
      ".sugg-content{display:none;position:absolute;left:0;top:100%;z-index:1;width:240px;margin-top:4px;" +
      "padding:6px 8px;border-radius:6px;color:#fff;background:rgba(0,0,0,0.8)}.sugg-item:hover .sugg-content{display:block}",
  },
];

const str = (v) => (typeof v === "string" ? v.trim() : "");
const clip = (s, n) => [...str(s)].slice(0, n).join("");
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

function safeToken(s, max = 48) {
  const t = [...(s || "")].map((c) => (/[\p{L}\p{N}_-]/u.test(c) ? c : "_")).join("").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return [...t].slice(0, max).join("") || "asset";
}

function sniffExt(b, contentType, url) {
  const at = (i, s) => s.split("").every((c, j) => b[i + j] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  if (at(0, "GIF8")) return "gif";
  if (at(0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  if (at(0, "OggS")) return "ogg";
  if (at(0, "RIFF") && at(8, "WAVE")) return "wav";
  if (at(4, "ftyp")) return at(8, "M4A ") || at(8, "M4B ") ? "m4a" : "mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  const ct = (contentType || "").split(";")[0].trim().toLowerCase();
  const byCT = {
    "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "audio/mpeg": "mp3",
    "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav", "video/mp4": "mp4", "video/webm": "webm",
  };
  if (byCT[ct]) return byCT[ct];
  const ext = (new URL(url).pathname.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
  return ext === "jpeg" ? "jpg" : ext || "png";
}

const isImage = (ext) => !AUDIO_EXTS.has(ext) && !VIDEO_EXTS.has(ext);

// 图片登记：同一地址只下载一次，下载失败的记下来、不中断导出。
class Assets {
  constructor(fetchAsset) {
    this.fetchAsset = fetchAsset;
    this.slots = [];
    this.byUrl = new Map();
    this.keys = new Set();
    this.failed = [];
  }

  async add(url, { key, kind, ccType, ccName, reuse = true }) {
    url = str(url);
    if (!/^https?:\/\//.test(url)) return null;
    if (reuse && this.byUrl.has(url)) return this.byUrl.get(url);
    let got;
    try {
      got = await this.fetchAsset(url);
    } catch (e) {
      this.failed.push({ url, kind, error: String(e?.message || e) });
      return null;
    }
    const ext = sniffExt(got.data, got.contentType, url);
    if (AUDIO_EXTS.has(ext)) [kind, ccType] = ["bgm", "x-risu-asset"];
    else if (VIDEO_EXTS.has(ext) && ["cover", "icon", "portrait", "bgm"].includes(kind)) [kind, ccType] = ["cg", "x-risu-asset"];

    const base = clip(key, MAX_VARCHAR - 8) || "asset";
    let k = base;
    for (let n = 2; this.keys.has(k); n++) k = `${base}_${n}`;
    this.keys.add(k);

    const top = ["icon", "background", "emotion"].includes(ccType) ? ccType : "other";
    const media = AUDIO_EXTS.has(ext) ? "audio" : VIDEO_EXTS.has(ext) ? "video" : "image";
    const path = `assets/${top}/${media}/${this.slots.length}_${safeToken(k)}.${ext}`;
    const slot = { key: k, kind, ccType, ccName: ccName || k, ext, path, uri: `embeded://${path}`, data: got.data };
    this.slots.push(slot);
    if (!this.byUrl.has(url)) this.byUrl.set(url, slot);
    return slot;
  }
}

// 草稿是作者最新的编辑（未发布的作品只有草稿）；没有草稿就用已发布的内容。
function source(plot) {
  if (!plot.draft) return plot;
  const out = { ...plot };
  for (const [k, v] of Object.entries(plot.draft)) if (v !== undefined) out[k] = v;
  return out;
}

function mergeCharacters(src) {
  const merged = [];
  const byId = new Map();
  const byName = new Map();
  const put = (rec) => {
    merged.push(rec);
    if (rec.id) byId.set(rec.id, rec);
    if (rec.name) byName.set(rec.name.toLowerCase(), rec);
  };
  for (const ch of arr(src.characters)) {
    put({
      id: str(ch.id), name: str(ch.name), description: str(ch.description),
      imageUrl: ch.isProfileImageDeletedByAbusing ? null : ch.imageUrl,
    });
  }
  for (const a of arr(src.about?.characters)) {
    const id = str(a.characterId || a.id);
    const name = str(a.name);
    const desc = str(a.description);
    const t = (id && byId.get(id)) || (name && byName.get(name.toLowerCase()));
    if (t) {
      if (desc && !t.description.includes(desc)) t.description = t.description ? `${t.description}\n\n${desc}` : desc;
      if (!t.name) t.name = name;
    } else {
      put({ id, name, description: desc, imageUrl: null });
    }
  }
  return merged;
}

function mesExample(src) {
  const convs = Array.isArray(src.exampleConversation) ? src.exampleConversation
    : Array.isArray(src.conversations) ? src.conversations : [];
  const blocks = [];
  for (const conv of arr(convs)) {
    const lines = [];
    for (const m of arr(conv.messages)) {
      const content = str(m.content);
      if (!content) continue;
      const who = String(m.sender || "").toUpperCase() === "USER" ? "{{user}}" : str(m.senderName) || "{{char}}";
      lines.push(`${who}: ${content}`);
    }
    if (lines.length) blocks.push("<START>\n" + lines.join("\n"));
  }
  return blocks.join("\n\n");
}

// 信息框 + 风格预设 → story 的 lore_settings.style 与 state_schema（同 story style.go styleSchema）
function styleAndSchema(src) {
  const box = [];
  const ib = src.infoBoxSetting || {};
  for (const item of [...arr(ib.scenes), ...arr(ib.characters)]) {
    const k = item.enabled && ZETA_INFOBOX[String(item.type || "").toUpperCase()];
    if (k && !box.includes(k)) box.push(k);
  }
  if (box.some((k) => ["relationship", "inventory", "condition"].includes(k)) && !box.includes("cast")) box.push("cast");

  const style = {};
  const sp = src.stylePreset || {};
  for (const [from, [to, values]] of Object.entries(ZETA_STYLE)) {
    const v = values[sp[from]];
    if (v) style[to] = v;
  }
  const author = sp.storytellingStyle ? String(sp.storytellingStyle).toLowerCase().split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : "";
  const moods = (Array.isArray(sp.moods) ? sp.moods : []).map((m) => String(m).toLowerCase());
  const tone = clip([author && `${author} 的笔法`, moods.join("、")].filter(Boolean).join("；"), MAX_TONE);
  if (tone) style.tone = tone;
  if (box.length) style.infobox = box;

  const props = {};
  for (const [k, field, schema] of INFOBOX_FIELDS) if (box.includes(k)) props[field] = schema;
  const cast = CAST_STATUS_FIELDS.filter(([k]) => box.includes(k));
  if (cast.length) {
    props.cast_status = {
      type: "array",
      description: "在场的每个角色（不含玩家角色）各一项，name 用角色在剧本资料里的名字",
      items: {
        type: "object",
        properties: { name: { type: "string" }, ...Object.fromEntries(cast.map(([k, d]) => [k, { type: "string", description: d }])) },
      },
    };
  }
  if (!box.length) Object.assign(props, { date: INFOBOX_FIELDS[0][2], time_of_day: INFOBOX_FIELDS[1][2], weather: INFOBOX_FIELDS[2][2], location: INFOBOX_FIELDS[3][2], present_cast: INFOBOX_FIELDS[4][2] });
  props.suggestions = SUGGESTIONS_SCHEMA;
  props.notes = { type: "string" };
  return { style: Object.keys(style).length ? style : null, schema: { type: "object", properties: props } };
}

function bookEntry(e) {
  return {
    keys: [], secondary_keys: [], content: "", extensions: {}, enabled: true, case_sensitive: false,
    use_regex: false, constant: false, selective: false, mode: "normal", ...e, comment: e.name,
  };
}

// plot：/v1/plots/creator 的一项；lorebooks：作品关联的设定集（/v1/lorebooks/:id）；
// fetchAsset(url) → { data: Uint8Array, contentType }。返回 { card, files, stats }。
async function buildCharx(plot, { lorebooks = [], fetchAsset, pageLang = "ko", now = new Date() }) {
  const src = source(plot);
  const reg = new Assets(fetchAsset);
  const plotId = plot.id;
  const name = clip(src.name, MAX_VARCHAR) || plotId;
  const shortDesc = str(src.shortDescription);
  const longDesc = str(src.longDescription);
  const comment = str(src.creatorComment);
  const creator = plot.creator || {};
  const creatorName = str(creator.nickname) || str(creator.username);

  const tags = [];
  for (const t of Array.isArray(src.hashtags) ? src.hashtags : []) {
    const s = str(String(t ?? ""));
    if (s && !tags.some((x) => x.toLowerCase() === s.toLowerCase())) tags.push(s);
  }

  const cover = src.isProfileImageDeletedByAbusing ? null
    : await reg.add(src.imageUrl, { key: "cover", kind: "cover", ccType: "icon", ccName: "main", reuse: false });
  const bg = await reg.add(src.initialRoomImageUrl, { key: "bg_initial", kind: "background", ccType: "background", ccName: "bg_initial" });

  const aboutTexts = [];
  for (const [i, b] of arr(src.about?.contents).entries()) {
    if (b.type === "text" && str(b.content)) aboutTexts.push(str(b.content));
    else if (b.type === "image") await reg.add(b.url, { key: `about_img_${i + 1}`, kind: "cg", ccType: "x-risu-asset" });
  }
  const about = aboutTexts.join("\n\n");
  const description = [longDesc, about !== longDesc ? about : ""].filter(Boolean).join("\n\n") || shortDesc;
  const scenario = shortDesc && description !== shortDesc ? shortDesc : "";
  const creatorNotes = [shortDesc, comment !== shortDesc ? comment : ""].filter(Boolean).join("\n\n");

  // 世界书：角色、玩家身份、设定集（文件夹写法同 theia export.go 的 RisuAI 约定）
  const entries = [];
  const bindings = [];
  let refN = 0;
  const ref = () => `e${refN++}`;

  const chars = mergeCharacters(src);
  const charFolder = "folder:personax-characters";
  if (chars.length) entries.push(bookEntry({ keys: [charFolder], name: "Characters", insertion_order: 100, mode: "folder" }));
  const charName = new Map();
  for (const [i, ch] of chars.entries()) {
    const cname = clip(ch.name, MAX_VARCHAR) || `Character ${i + 1}`;
    if (ch.id) charName.set(ch.id, cname);
    const r = ref();
    entries.push(bookEntry({
      keys: [cname], content: ch.description, extensions: { personax: { ref: r, kind: 1 } }, // LoreKindCharacter
      enabled: !!ch.description, constant: !!ch.description && chars.length <= 6,
      name: cname, insertion_order: 100 + i, folder: charFolder,
    }));
    const slot = await reg.add(ch.imageUrl, { key: `pf_${safeToken(cname, 40)}`, kind: "portrait", ccType: "emotion", ccName: cname });
    if (slot && isImage(slot.ext)) bindings.push({ asset: slot.key, entry: r, default: true });
  }

  const profiles = arr(src.chatProfiles).filter((cp) => str(cp.summary) || str(cp.description) || (!cp.isProfileImageDeletedByAbusing && cp.imageUrl));
  const playerFolder = "folder:personax-players";
  if (profiles.length) entries.push(bookEntry({ keys: [playerFolder], name: "Player Profiles", insertion_order: 200, mode: "folder" }));
  for (const [i, cp] of profiles.entries()) {
    const cpName = str(cp.name);
    const fixed = cp.isUsingDefaultName !== false || !cpName || cpName === "{{user}}" ? "" : cpName;
    const title = clip(str(cp.summary) || fixed, MAX_VARCHAR) || `Player Profile ${i + 1}`;
    const r = ref();
    entries.push(bookEntry({
      content: str(cp.description) || str(cp.summary),
      extensions: { personax: { ref: r, kind: 9, ...(fixed ? { aliases: [fixed] } : {}) } }, // LoreKindPlayer
      name: title, insertion_order: 200 + i, folder: playerFolder,
    }));
    if (!cp.isProfileImageDeletedByAbusing) {
      const slot = await reg.add(cp.imageUrl, { key: `player_${i + 1}`, kind: "portrait", ccType: "x-risu-asset" });
      if (slot && isImage(slot.ext)) bindings.push({ asset: slot.key, entry: r, default: true });
    }
  }

  for (const [li, lb] of lorebooks.entries()) {
    const items = arr(lb.items).filter((it) => !it.blacklisted);
    if (!items.length) continue;
    const lbTitle = clip(lb.title, MAX_VARCHAR) || `Lorebook ${li + 1}`;
    const folder = `folder:personax-lb-${li}`;
    entries.push(bookEntry({ keys: [folder], name: lbTitle, insertion_order: 300 + li, mode: "folder" }));
    items.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    for (const [ii, it] of items.entries()) {
      let keys = it.keywords || it.keys || [];
      if (typeof keys === "string") keys = keys.split(",");
      entries.push(bookEntry({
        keys: keys.map((k) => str(String(k))).filter(Boolean),
        content: str(it.content) || str(it.description),
        extensions: { personax: { ref: ref(), kind: 0 } },
        enabled: it.enabled !== false, constant: !!it.constant,
        name: clip(it.name || it.title, MAX_VARCHAR) || `${lbTitle} #${ii + 1}`,
        insertion_order: 300 + li * 100 + ii, folder,
      }));
    }
  }
  entries.forEach((e, i) => (e.id = i));

  // 开场 → first_mes / alternate_greetings + personax.openings
  const multi = chars.length > 1;
  const greetings = [];
  const openings = [];
  for (const [i, intro] of arr(src.intros).slice(0, MAX_OPENINGS).entries()) {
    let img = "";
    const cov = await reg.add(intro.coverImageUrl, { key: `st_${i + 1}_cover`, kind: "opening", ccType: "x-risu-asset" });
    if (cov && isImage(cov.ext)) img = cov.key;
    await reg.add(intro.backgroundAudioUrl, { key: `bgm_${i + 1}`, kind: "bgm", ccType: "x-risu-asset" });

    const paras = [];
    const state = {};
    let n = 0;
    const conv = intro.conversation || {};
    for (const m of arr(conv.messages)) {
      if (m.type === "text") {
        const content = str(m.content);
        if (!content) continue;
        const sid = m.senderId;
        const speaker = str(m.speakerName) || (multi && sid && sid !== "_NARRATOR_" ? charName.get(sid) || "" : "");
        paras.push(speaker ? `**${speaker}**\n${content}` : content);
      } else if (m.type === "image") {
        n++;
        const hint = str(m.fileName).replace(/\.[a-z0-9]+$/i, "") || `st_${i + 1}_img_${n}`;
        const slot = await reg.add(m.url, { key: hint, kind: img ? "cg" : "opening", ccType: "x-risu-asset" });
        if (slot && !img && isImage(slot.ext)) img = slot.key;
      } else if (m.type === "infoBox") {
        for (const sc of arr(m.infoBox?.scenes)) {
          const v = str(String(sc.value ?? ""));
          const t = String(sc.type || "").toUpperCase();
          if (v && t === "DATE") state.date = v;
          if (v && t === "LOCATION") state.location = v;
        }
      }
    }
    // 首轮选项 → 开局状态里的行动建议（zeta 的选项通常只有 text）
    const choices = arr(conv.cyoaChoices?.choices).filter((c) => str(c.text));
    if (choices.length) state.suggestions = choices.map((c) => ({ title: str(c.title) || str(c.text), content: str(c.text) }));

    const text = paras.join("\n\n");
    if (!text && !img) continue;
    if (!img && bg && isImage(bg.ext)) img = bg.key;
    greetings.push(text);
    const op = { title: clip(intro.name, MAX_VARCHAR) || (i ? `Opening ${i + 1}` : "Default Opening") };
    if (img) op.image_asset_key = img;
    if (Object.keys(state).length) op.initial_state = state;
    openings.push(op);
  }

  const { style, schema } = styleAndSchema(src);
  const examples = mesExample(src);
  const loreSettings = { scan_depth: 4, token_budget: 6000, recursive: false, full_word_match: false };
  if (examples) loreSettings.examples = examples;
  if (style) loreSettings.style = style;

  const assets = {};
  for (const s of reg.slots) assets[s.uri] = { key: s.key, kind: s.kind };
  const personax = {
    format: 1,
    story: {
      languages: [LANGS[plot.language] || pageLang],
      lore_settings: loreSettings,
      state_schema: schema,
    },
    openings,
    assets,
    templates: DEFAULT_TEMPLATES,
    ...(cover ? { cover: cover.key } : {}),
    ...(bindings.length ? { bindings } : {}),
  };

  const card = {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name, nickname: "", description, personality: "", scenario,
      first_mes: greetings[0] || "", mes_example: examples, creator_notes: creatorNotes,
      system_prompt: str(src.narrator), post_history_instructions: "",
      alternate_greetings: greetings.slice(1), group_only_greetings: [], tags, creator: creatorName, character_version: "",
      character_book: {
        name, description: shortDesc, scan_depth: 4, token_budget: 6000, recursive_scanning: false,
        extensions: { risu_fullWordMatching: false }, entries,
      },
      assets: reg.slots.map((s) => ({ type: s.ccType, name: s.ccName, uri: s.uri, ext: s.ext })),
      extensions: {
        personax,
        risuai: {},
        zeta_ai: {
          source: "zeta-ai.io",
          plot_id: plotId,
          url: `https://zeta-ai.io/${pageLang}/plots/${plotId}`,
          status: plot.status,
          from_draft: !!plot.draft,
          language: plot.language,
          mode: plot.mode,
          created_at: plot.createdAt,
          updated_at: src.updatedAt || plot.updatedAt,
          creator,
          creator_comment: comment || null,
          style_preset: src.stylePreset || null,
          info_box_setting: src.infoBoxSetting || null,
          cyoa_setting: src.cyoaSetting || null,
          plugins: src.plugins || [],
          recommended_model_type: src.recommendedModelType || null,
          lorebooks: lorebooks.map((lb) => ({ id: lb.id, title: lb.title, items: arr(lb.items).length })),
          exported_at_utc: now.toISOString(),
        },
      },
    },
  };

  const files = [
    { name: "card.json", data: new TextEncoder().encode(JSON.stringify(card)) },
    ...reg.slots.map((s) => ({ name: s.path, data: s.data })),
  ];
  const stats = {
    characters: chars.length, playerProfiles: profiles.length, openings: openings.length,
    loreEntries: entries.length, assets: reg.slots.length, failedAssets: reg.failed,
  };
  return { card, files, stats };
}

function charxFileName(plot) {
  const n = (str(plot.draft?.name) || str(plot.name) || "plot").replace(/[\x00-\x1f/\\:*?"<>|]+/g, "_").replace(/\s+/g, "_");
  return `${[...n].slice(0, 56).join("")}_${plot.id.slice(0, 8)}.charx`;
}

if (typeof module !== "undefined") module.exports = { buildCharx, charxFileName, sniffExt };
