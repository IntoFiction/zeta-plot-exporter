// node --test test/   （OUT=x.charx 时把样例写出来，给 story 的 card.Parse 再验一遍）
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const zlib = require("node:zlib");
const { buildCharx, charxFileName } = require("../src/charx.js");
const { makeZip, crc32 } = require("../src/zip.js");

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const MP3 = Uint8Array.from([0x49, 0x44, 0x33, 4, 5]);

// 形状照 /v1/plots/creator 里一个未发布作品（内容全是编的）
const plot = {
  id: "0a1b2c3d-0000-4000-8000-000000000001",
  name: null, status: "PRERELEASE", language: "KOREAN", mode: "STORY_CHAT",
  characters: [], intros: [], lorebooks: [],
  creator: { id: "u1", nickname: "Nick", username: "nick" },
  draft: {
    name: "테스트 작품",
    imageUrl: "https://image.zeta-ai.io/cover.png",
    initialRoomImageUrl: null,
    shortDescription: "짧은 소개",
    longDescription: "긴 소개",
    narrator: "내레이터 지침",
    characters: [
      { id: "c1", name: "하나", description: "하나 설명", imageUrl: "https://image.zeta-ai.io/c1.png" },
      { id: "c2", name: "두리", description: "두리 설명", imageUrl: "https://image.zeta-ai.io/broken.png" },
    ],
    chatProfiles: [{ id: "p1", name: "새 손님", imageUrl: "https://image.zeta-ai.io/p1.png", summary: "손님", description: "손님 설명", isUsingDefaultName: false }],
    exampleConversation: [{ messages: [{ sender: "USER", senderName: null, content: "안녕" }, { sender: "BOT", senderName: "하나", content: "어서 와" }] }],
    intros: [{
      id: "i1", name: null, coverImageUrl: null, backgroundAudioUrl: "https://image.zeta-ai.io/bgm",
      conversation: {
        messages: [
          { type: "text", content: "밤하늘", senderType: "BOT", senderId: "_NARRATOR_", speakerName: null },
          { type: "text", content: "왔어?", senderType: "BOT", senderId: "c1", speakerName: null },
          { type: "image", url: "https://image.zeta-ai.io/room.png", fileName: "bg_room.png" },
          { type: "infoBox", infoBox: { scenes: [{ type: "DATE", value: "3월 2일" }] } },
        ],
        cyoaChoices: { choices: [{ title: "", text: "문을 연다" }] },
      },
    }],
    about: { contents: [{ type: "text", content: "소개 본문" }], characters: [{ characterId: "c1", name: "하나", description: null }] },
    hashtags: ["일상", "일상", "World Simulator"],
    lorebookIds: ["lb1"],
    creatorComment: "",
    stylePreset: { pov: null, responseLength: "SHORT", tense: "PRESENT", pacing: null, moods: ["ANGST"], storytellingStyle: "LOUISA_MAY_ALCOTT", developmentStyle: "DIALOGUE_FOCUSED", difficulty: "NIGHTMARE" },
    infoBoxSetting: { scenes: [{ type: "DATE", enabled: true }], characters: [{ type: "INNER_THOUGHT", enabled: true }, { type: "MOOD", enabled: false }] },
    plugins: [],
  },
};
const lorebooks = [{ id: "lb1", title: "설정집", items: [
  { name: "B", keywords: ["b"], content: "둘", sequence: 2 },
  { name: "A", keywords: ["a", "에이"], content: "하나", sequence: 1 },
  { name: "X", keywords: ["x"], content: "숨김", sequence: 3, blacklisted: true },
] }];

async function fetchAsset(url) {
  if (url.includes("broken")) throw new Error("HTTP 404");
  return { data: url.endsWith("bgm") ? MP3 : PNG, contentType: null };
}

test("plot → charx", async () => {
  const { card, files, stats } = await buildCharx(plot, { lorebooks, fetchAsset, now: new Date(0) });
  const d = card.data;
  const px = d.extensions.personax;

  assert.equal(d.name, "테스트 작품");
  assert.equal(d.system_prompt, "내레이터 지침");
  assert.equal(d.description, "긴 소개\n\n소개 본문");
  assert.deepEqual(d.tags, ["일상", "World Simulator"]);
  assert.equal(d.first_mes, "밤하늘\n\n**하나**\n왔어?");
  assert.equal(d.mes_example, "<START>\n{{user}}: 안녕\n하나: 어서 와");

  const names = d.character_book.entries.map((e) => e.name);
  assert.deepEqual(names, ["Characters", "하나", "두리", "Player Profiles", "손님", "설정집", "A", "B"]);
  assert.deepEqual(d.character_book.entries.find((e) => e.name === "A").keys, ["a", "에이"]);
  assert.deepEqual(d.character_book.entries.find((e) => e.name === "손님").extensions.personax.aliases, ["새 손님"]);

  // cover, c1 立绘, 玩家头像, bgm, 开场图；c2 的图下载失败只记下来
  assert.equal(stats.assets, 5);
  assert.equal(stats.failedAssets.length, 1);
  assert.equal(px.cover, "cover");
  assert.equal(px.bindings.length, 2);
  assert.deepEqual(px.openings, [{ title: "Default Opening", image_asset_key: "bg_room",
    initial_state: { date: "3월 2일", suggestions: [{ title: "문을 연다", content: "문을 연다" }] } }]);
  assert.equal(px.assets[d.assets.find((a) => a.ext === "mp3").uri].kind, "bgm");

  assert.deepEqual(px.story.languages, ["ko"]);
  assert.deepEqual(px.story.lore_settings.style, {
    length: "short", tense: "present", dialogue: "more", difficulty: "extreme",
    tone: "Louisa May Alcott 的笔法；angst", infobox: ["date", "thought"],
  });
  const props = Object.keys(px.story.state_schema.properties);
  assert.deepEqual(props, ["date", "cast_status", "suggestions", "notes"]);

  // 每个 assets[].uri 都在包里
  const paths = new Set(files.map((f) => f.name));
  for (const a of d.assets) assert.ok(paths.has(a.uri.replace("embeded://", "")), a.uri);
  assert.equal(charxFileName(plot), "테스트_작품_0a1b2c3d.charx");

  if (process.env.OUT) fs.writeFileSync(process.env.OUT, makeZip(files));
});

test("zip 与 crc32", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(Uint8Array.from([1, 2, 3])), zlib.crc32(Uint8Array.from([1, 2, 3])));
  const z = makeZip([{ name: "a.txt", data: new TextEncoder().encode("hi") }]);
  const v = new DataView(z.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint32(z.length - 22, true), 0x06054b50);
});
