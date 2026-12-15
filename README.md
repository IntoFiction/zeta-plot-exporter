# Plot Exporter for zeta

非官方工具，与 zeta 无关。

在 zeta-ai.io 创作者中心批量勾选自己的作品，导出成 `.charx`，直接拿去 tensor/story 导入。

- 只读：用网页登录后的 `TOKEN` cookie 调 zeta 自己的接口，不经过任何第三方服务。
- 作者视角的全文：`/v1/plots/creator` 返回的草稿（未发布作品只有草稿）、narrator、示例对话、风格预设、信息框、首轮选项，以及 `/v1/lorebooks/:id` 的设定集条目。
- 界面支持中文、English、日本語、한국어，跟随浏览器界面语言，其它语言显示英文。文案在 `_locales/<语言>/messages.json`。
- 输出是 CCv3 `card.json` + `extensions.personax`（story 的 CardExt 格式）+ 图片 / 音频，story 导入时按 PersonaX 卡还原。

## 安装

从 [Releases](https://github.com/IntoFiction/zeta-plot-exporter/releases) 下载对应浏览器的包，安装步骤写在每个 Release 的说明里。也可以从源码装：

| 浏览器 | 方式 |
| --- | --- |
| Chrome / Edge | `chrome://extensions` → 打开「开发者模式」→「加载已解压的扩展程序」→ 选本目录 |
| Firefox (128+) | `about:debugging#/runtime/this-firefox` →「临时载入附加组件」→ 选 `manifest.json`（重启后失效；长期用需要 `web-ext sign` 签名） |
| Safari (macOS) | `xcrun safari-web-extension-converter . --app-name "Plot Exporter for zeta"` 生成 Xcode 工程 → 运行 → Safari 设置里启用扩展，并允许它访问 zeta-ai.io |

## 使用

1. 登录 zeta，打开 `https://zeta-ai.io/ko/creator-center`（其它语言路径也行）。
2. 单个导出：点作品行右边（编辑按钮旁）的下载图标。
   批量导出：点列表工具栏的「批量选择」→ 点作品行勾选（也可「全选」当前显示的作品）→「导出（n）」。
   每个作品下载一个 `<作品名>_<id 前 8 位>.charx`。图标和按钮插在 zeta 自己的列表里；zeta 改版后若对不上，需要跟着调 `src/content.js`。
3. 第一次批量下载时 Chrome 会问是否允许本站下载多个文件，选允许。

## 字段映射

| zeta | charx / story |
| --- | --- |
| `draft` 有就用草稿，否则用已发布内容 | — |
| name / longDescription + about 文本 / shortDescription | name / description / scenario、creator_notes |
| narrator | system_prompt |
| characters（+ about.characters 的补充说明） | 世界书「Characters」文件夹下的角色条目；头像绑到条目 |
| chatProfiles | 世界书「Player Profiles」里的玩家身份条目（kind 9） |
| lorebooks 条目（跳过被拉黑的） | 世界书里以设定集标题命名的文件夹 |
| intros | first_mes / alternate_greetings + personax.openings（开场图、日期、地点） |
| intro 的 cyoaChoices | 开场 `initial_state.suggestions`（行动建议） |
| exampleConversation | mes_example + lore_settings.examples |
| stylePreset | lore_settings.style：pov / tense / length / dialogue / pace / difficulty；笔法与氛围写进 tone |
| infoBoxSetting | lore_settings.style.infobox + 对应的 state_schema（同 story `styleSchema`） |
| 其余（plugins、cyoaSetting、原始 stylePreset 等） | `extensions.zeta_ai`，只存不用 |

没做：zeta 插件（plugins）、视觉小说模式的专有内容、角色的多张表情图（`/v2/.../images`，只取主头像）。

## 发版

1. 改 `manifest.json` 的 `version`，提交。
2. `git tag v<版本> && git push origin v<版本>`。`.github/workflows/release.yml` 会跑测试和 `web-ext lint`，打出三个包并发 Release：
   - Chrome：`*-chrome.zip`，用户解压后「加载已解压的扩展程序」。
   - Firefox：仓库 `prod` 环境配了 secrets `AMO_JWT_ISSUER` / `AMO_JWT_SECRET`（addons.mozilla.org 开发者中心 → 管理 API 密钥）时，以 unlisted 渠道签名出 `*-firefox.xpi`，可正式安装；没配只出 `*-firefox-unsigned.zip`。
   - Safari：macOS runner 上转换并 ad-hoc 签名出 `*-safari-macos.zip`。没有 Apple 开发者证书，用户需要在 Safari 开「允许未签名的扩展」。
3. 只想试打包：Actions → Release → Run workflow，包挂在那次运行的 Artifacts 里，不发 Release。

## 开发

图标是黑底白字的手写体 Z，由 `scripts/make_icon.py` 生成 `icons/icon.svg`，再用 `rsvg-convert` 导出各尺寸 PNG（16/32px 用加粗版）。

没有构建步骤。`node --test test/*.test.js` 跑转换、zip 与四种语言文案的测试（新增文案要四个 messages.json 都加）；`OUT=x.charx node --test test/` 会把样例卡写出来，
可以拿 story 的 `card.Parse` / `Importer.Import` 再验一遍。
