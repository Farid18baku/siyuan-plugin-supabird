# Test results

Run in a real SiYuan 3.9.0 (b3log/siyuan Docker image), SupaBird API replaced by the local mock server.

- PASS SiYuan loaded the plugin and it registers 3 commands (send, new, test) (["SupaBird: send current selection or document","SupaBird: new post","SupaBird: test connection"])
- PASS i18n loaded and a settings panel exists
- PASS Top bar button is there
- PASS The dialog opens with the welcome screen and says SiYuan
- PASS 402 shows 'Start your trial to finish'
- PASS 401 says the key doesn't work
- PASS A valid key (GET /v1/me) opens the composer
- PASS The key is stored in the plugin's storage file; the rejected keys are not
- PASS Composer icons (Thread, Media, Emoji, Save draft, Schedule, Dashboard...) render as outlines, not filled blobs (7 icons, 0 filled, 0 differ from the forced-outline look [])
- PASS Document prefill is cleaned (no #, **, ((ref)), image text; tag and link kept) ("Launch week\n\nWe shipped the new thing and loved it.\n\n• one\n• two\n\nSee the site https://supabird.io #buildinpublic")
- PASS Local picture and remote picture are attached (2 thumbs) (2)
- PASS Source card names the document
- PASS Schedule uses next_slot on POST /v1/posts with the text and networks ({"text":"Launch week\n\nWe shipped the new thing and loved it.\n\n• one\n• two\n\nSee the site https://supabird.io #buildinpublic","networks":["x","linkedin","t)
- PASS The two pictures go as media (upload id and URL) ({"ids":["m-1"],"urls":["https://example.test/x.png"]})
- PASS The Scheduled confirmation's check icon renders as an outline (3 icons, 0 filled, 0 differ [])
- PASS Undo calls DELETE /v1/posts/{id} (/v1/posts/p-new-3)
- PASS The close button closes the dialog
- PASS Save draft calls POST /v1/drafts with the cleaned text ({"text":"Launch week\n\nWe shipped the new thing and loved it.\n\n• one\n• two\n\nSee the site https://supabird.io #buil)
- PASS Pick a day and time: scheduled_at is sent (no next_slot) (2026-12-05T09:30:00.000Z)
- PASS Selected text (paragraph) becomes the post, not the whole document ("We shipped the new thing and loved it.")
- PASS Source card names the document for a selection too (not blank)
- PASS An empty document opens an empty composer
- PASS Settings panel has the API key field (masked) and the stored key is in it
- PASS Test connection shows the account name
- PASS No page errors in SiYuan's window
- PASS Plugin code contacts no host except supabird.io (and TikTok policy pages as links) (api.supabird.io,supabird.io,x.supabird.io,www.tiktok.com)
- PASS Plugin code has no eval, new Function or document.write
