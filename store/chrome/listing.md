# Chrome 应用商店填写内容

照着 Developer Dashboard 的各个标签页复制粘贴。英文为主语言；其余语言的名称与简介由 `_locales` 自动带出。

## Package（上传）

`dist/zeta-plot-exporter-<version>-chrome.zip`，生成命令：

```sh
v=$(node -p 'require("./manifest.json").version'); rm -rf dist/ext && mkdir -p dist/ext && cp -r manifest.json src icons _locales dist/ext/ && (cd dist/ext && zip -qr "../zeta-plot-exporter-$v-chrome.zip" .)
```

## Store listing（商店信息）

**Description（详细描述，英文）**

```
Plot Exporter for zeta lets creators on zeta-ai.io export their own plots as .charx character card files (Character Card V3 with PersonaX extensions), for backup or for importing into other tools.

How to use
• Log in to zeta-ai.io and open the Creator Center.
• Click the download icon next to the edit button on any plot to export it.
• Or click "Select" in the list toolbar, tick several plots (or "Select all"), then "Export".

What gets exported
• Plot name, description, characters, player profiles, openings and example dialogue
• Lorebooks, story style settings and status panel fields
• Cover, character, background and opening images

Privacy
• Everything runs locally in your browser. The extension only talks to zeta's own servers, using the login you already have on the site.
• No data is sent to the developer or any third party. No analytics, no tracking.

Interface languages: English, 中文, 日本語, 한국어.

This is an unofficial tool and is not affiliated with, endorsed by, or sponsored by zeta.
Source code: https://github.com/IntoFiction/zeta-plot-exporter
```

- **Category**：Productivity › Tools（没有这一项就选最接近的「Tools / 工具」）
- **Language**：English
- **Store icon**：`store/chrome/icon-128.png`
- **Screenshots**：`store/chrome/screenshot-1-1280x800.png`
- **Small promo tile**：`store/chrome/promo-440x280.png`
- **Homepage URL**：`https://github.com/IntoFiction/zeta-plot-exporter`
- **Support URL**：`https://github.com/IntoFiction/zeta-plot-exporter/issues`
- **Mature content**：No

## Privacy practices（隐私）

**Single purpose description**

```
Export the user's own plots from the zeta-ai.io Creator Center as .charx character card files.
```

**Permission justification — Host permission (`https://*.zeta-ai.io/*`)**

```
The extension only runs on zeta-ai.io. It adds export buttons to the Creator Center page, reads the user's own plots and lorebooks from zeta's API (api.zeta-ai.io) with the login the site already has, and downloads the plot images (image.zeta-ai.io) so they can be packed into the exported .charx file. It does not access any other site.
```

**Are you using remote code?**：No, I am not using remote code（所有代码都在包里）

**Data usage — 勾选**
- [x] Authentication information —— 读取 zeta 网站自己的登录令牌，只用于以用户身份请求 zeta 接口
- [x] Website content —— 读取用户自己在 zeta 上的作品内容与图片，用来生成导出文件

其余类型都不勾。下面三条声明全部勾选：
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**

```
https://github.com/IntoFiction/zeta-plot-exporter/blob/main/PRIVACY.md
```

## Test instructions（给审核员，可选但建议填）

```
The extension only works for logged-in creators on zeta-ai.io.
1. Sign up / log in at https://zeta-ai.io and create any plot (an unpublished draft is enough).
2. Open https://zeta-ai.io/en/creator-center.
3. A download icon appears next to the edit button of each plot; click it to download a .charx file.
4. Click "Select" in the list toolbar, tick plots, then "Export (n)" to export several at once.
```

## Distribution（分发）

- **Payments**：Free of charge
- **Visibility**：Public（只想给知道链接的人用就选 Unlisted）
- **Regions**：All regions
