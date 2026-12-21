# SupaBird for SiYuan

Send a SiYuan document, the selected blocks or the selected text to SupaBird as a post. Schedule it to your next free posting slot or to a time you pick, or save it as a draft in SupaBird.

**Requires a SupaBird account. SupaBird is a paid service with a free trial.** The plugin is free; the SupaBird account behind it is not. Start the free trial at [supabird.io](https://supabird.io). After the trial SupaBird needs a paid plan.

SupaBird is a social media growth agent. It supports all major social media platforms.

## What it does

- **Send a document:** click the SupaBird icon in the top bar, or run *SupaBird: send current selection or document* from the command palette (Ctrl/Cmd + P), or right-click a document in the file tree, or use the document title menu, then *Send document to SupaBird*.
- **Send blocks or text:** select blocks and use the block menu (the handle left of a block), or select text and right-click, then *Send to SupaBird*. With blocks or text selected, the command sends just that.
- **Clean text:** headings, bold, block references (`((id "text"))` keeps its text), embeds, attribute lines and front matter are dropped; `#tag#` becomes `#tag`; links keep their label and address; lists become bullets.
- **Pictures:** pictures in the document are attached to the post, whether they are web addresses or files in your workspace's `assets` folder. You can remove them. Photos only: video can't be uploaded from this plugin.
- **Edit, then send:** change the text, add a thread, choose the networks. Each network's limits are checked as you write.
- **Schedule or save:** *Schedule* uses your next free slot, or open the arrow and pick a day and time. *Save draft* puts it in SupaBird's Drafts. Nothing is posted until you press a button; the plugin never posts on its own.
- **After sending** you see the result, with an *Undo* for a scheduled post.
- *SupaBird: new post* opens an empty composer. *SupaBird: test connection* checks your key.

No default shortcut is set. Bind your own in SiYuan's Settings, Keymap.

## Set up

1. Install SupaBird from SiYuan's Marketplace (Plugins), and enable it.
2. Make an API key in SupaBird: Profile, then *API & apps*. It starts with `sb_live_`.
3. Paste it into the plugin's settings (Marketplace, Downloaded, SupaBird, settings icon) or into the connect screen the first time you send something, then run *SupaBird: test connection*.

## What is sent to SupaBird, and when

The plugin talks only to SupaBird's API at **api.supabird.io** (and links to supabird.io and x.supabird.io, which open in your browser). It sends nothing until you act:

| When | What is sent |
| --- | --- |
| You paste a key, run *test connection*, or open the composer | Your API key (as `Authorization: Bearer`); SupaBird answers with your account name, plan, social sets and connected networks |
| You press *Schedule* or *Save draft* | The post text, the networks you chose, attached pictures (uploaded) or picture addresses, the schedule time, the social set |
| You press *Undo* on a scheduled post | A request to cancel that post |

The plugin reads only the document, blocks or text you ask it to send, and only when you run the command. It never changes your notes. There is no analytics, no telemetry and no ads.

- Privacy policy: <https://supabird.io/privacy>
- Terms: <https://supabird.io/terms>

## Where your API key is stored

In this plugin's storage file in your workspace (`data/storage/petal/siyuan-plugin-supabird/settings`), as plain text, next to your last chosen networks and any unfinished draft text. Anyone who can read your workspace folder can read the key, and SiYuan's cloud sync will carry it to your other devices if you sync the workspace. To remove it, clear the key in the plugin's settings; you can also revoke a key at any time in SupaBird under Profile, then *API & apps*.

## Requirements

- SiYuan 3.8.5 or later (desktop, Docker or browser; the composer is a plain dialog, so mobile apps work too but were not tested).
- A SupaBird account with an active trial or plan. Without one SupaBird answers with an error and the plugin says "SupaBird Pro or trial needed".
- Posting limits (characters, photos) are those of each network and SupaBird's API.
- The composer's own text is in English; the plugin's menus and settings are in English and Simplified Chinese.

## Build

```
npm install
npm run build      # bundles src/ into dist/
node package.mjs   # writes package.zip from dist/
npm test           # unit tests of the text cleaner
```

`test/run-tests.mjs` drives the built plugin in a real SiYuan (the `b3log/siyuan` Docker image) against a mock SupaBird server.

## Links

- SupaBird: <https://supabird.io>
- Issues: <https://github.com/Farid18baku/siyuan-plugin-supabird/issues> or farid@supabird.io
- License: MIT
