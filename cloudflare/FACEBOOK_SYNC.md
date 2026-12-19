# Facebook Page auto-sync

This integration accepts Meta Page feed webhooks and imports newly published Page posts into D1 as published Arabic articles. Facebook video posts are also attached through the existing external-video table. Imports are deduplicated by the Facebook post ID.

## Callback

`https://tawfiq-media.net/api/integrations/facebook/webhook`

Configure the Meta Webhooks product for the **Page** object and subscribe to the **feed** field.

## Worker secrets / variables

Set these on the `tawfiq-media-api` Worker. Never commit access tokens or app secrets to Git:

- `META_APP_SECRET` — App Secret from Meta for webhook signature verification (secret).
- `META_WEBHOOK_VERIFY_TOKEN` — a private verification string you choose (secret).
- `FACEBOOK_PAGE_ACCESS_TOKEN` — Page access token with the Page permissions/tasks needed to read the Page's posts and subscribe to Page feed webhooks (secret).
- `FACEBOOK_PAGE_ID` — `61568465128849`.
- `META_GRAPH_VERSION` — optional; defaults to `v27.0`.

For Page feed webhook subscription Meta documents `pages_manage_metadata` and `pages_show_list`; the Page access token must belong to someone with a suitable Page task such as CREATE_CONTENT, MANAGE, or MODERATE. Reading the Page feed is subject to Meta's Page access rules and granted permissions.

## D1 migration

Apply `migrations/0002_facebook_social_imports.sql` to the project's D1 database before enabling the webhook.

## Behavior and limits

- Only newly added Page posts (`feed` / `item=post` / `verb=add`) are imported; reactions, comments, edits, and deletions are ignored.
- Posts explicitly marked unpublished are skipped.
- Arabic text and a source link are imported. Posts without message text get a generated fallback title/body.
- Facebook video posts are linked using the post permalink. Facebook images are not copied into R2 by this first version.
- Failed imports can be retried when Meta redelivers the same event.
- The webhook rejects requests whose `X-Hub-Signature-256` does not match the configured App Secret.
