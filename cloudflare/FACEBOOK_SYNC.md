# Facebook Page auto-sync

## What the integration does

New posts published on Facebook Page `61568465128849` are delivered to the Cloudflare Worker through Meta Page webhooks and imported into Tawfiq Media as published Arabic news items. A Facebook post ID is used for deduplication. Facebook video posts retain their original post link.

## One-time Meta app setup

1. Sign in to Meta for Developers with the Facebook account that manages the Page.
2. Create an app named **Tawfiq Media**.
3. Select the Content management use case **Manage everything on your Page** when offered.
4. In App settings → Basic, copy the App ID and App Secret.
5. In the app's Facebook Login / OAuth settings, add this exact Valid OAuth Redirect URI:
   `https://tawfiq-media.net/api/integrations/facebook/callback`
6. Add `tawfiq-media.net` as an App Domain if the dashboard requests it.
7. Open Webhooks, select the **Page** object and subscribe the **feed** field.
8. In the Facebook Page sync panel in Tawfiq Media admin, enter the App ID and App Secret and save. The App Secret is encrypted by the Worker before storage.
9. Press **Connect Facebook Page** and approve the Page permissions in Meta's official consent screen. The server then exchanges the authorization code, finds Page `61568465128849`, and subscribes the app to the Page `feed` field.

## Permissions

The OAuth request asks only for:
- `pages_show_list`
- `pages_read_engagement`
- `pages_read_user_content`
- `pages_manage_metadata`

Meta documents that Page feed webhook subscription requires `pages_manage_metadata` and `pages_show_list`, and a Page access token requested from a person with the `CREATE_CONTENT`, `MANAGE`, or `MODERATE` Page task. Reading Page-owned content requires the relevant Page reading permissions.

## Webhook endpoint

- Callback URL: `https://tawfiq-media.net/api/integrations/facebook/webhook`
- Verify Token: displayed securely in the Facebook Page sync panel in the admin dashboard.
- Object: `Page`
- Field: `feed`

The callback verifies Meta's `X-Hub-Signature-256` header using the encrypted App Secret. The verification token is derived from the Worker-only encryption secret and is shown only to an authenticated super administrator.

## Storage and security

- D1 stores the app ID and AES-GCM encrypted App Secret and Page access token.
- `FACEBOOK_CREDENTIALS_ENCRYPTION_KEY` is a Cloudflare Worker secret and is never stored in the repository.
- OAuth state is random, single-use, expires after ten minutes, and is stored as a SHA-256 hash.
- The Page token is never returned to the browser.
- D1 migrations: `0002_facebook_social_imports.sql` and `0003_facebook_oauth_credentials.sql`.

## Current scope

- Newly added, published Page posts are imported immediately as published Arabic articles; no editorial approval is required in this flow.
- The first accessible Facebook image is copied to R2 as the article cover after checking its host, MIME type, file signature, and size.
- The first line of the post becomes the headline, the opening text becomes the excerpt, and the remaining text is displayed in the article body. The original Facebook permalink is retained as the source.
- Standard Page video posts are imported into the article. When Meta returns a Page-owned MP4 source URL to the authorized Page administrator, and the file is no larger than 80 MB, the Worker copies it into R2 and the website plays it using its own HTML5 video player with byte-range seeking.
- When Meta does not return a downloadable video source, the article still retains an embedded Facebook player when a valid post permalink is available; that media remains hosted by Facebook rather than being copied into the site's storage.
- Reels are not yet guaranteed. Meta's current Page Post documentation says the Page Post endpoint does not return Reels, while the Page VideoReels edge is documented as not supporting reads. A separate supported retrieval path is required before promising local Reels files.
- Image attachments beyond the first accessible cover image are not copied in this version.
- Edits, deletes, reactions and comments are not synchronized in this first version.
- Existing posts are not backfilled; synchronization begins with new feed events after the Page is connected.
- The category is selected using a lightweight Arabic/French keyword classifier; uncertain or unrecognized topics default to national news.
