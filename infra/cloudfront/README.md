# CloudFront Function: Markdown negotiation

`markdown-negotiation.js` makes the site answer AI agents in Markdown
([acceptmarkdown.com](https://acceptmarkdown.com/)):

- `Accept: text/markdown` on `/`, `/about/`, `/contact/`, `/privacy/` → the
  matching `.md` file from the build, `Content-Type: text/markdown; charset=utf-8`.
- `Accept: text/markdown` on any other extensionless path → Markdown 404.
- Neither HTML nor Markdown acceptable on a page → 406.
- Every page response gets `Vary: Accept`. Browsers keep getting HTML.

The URI is rewritten before the cache lookup, so HTML and Markdown are cached
under different keys. No cache policy change is needed.

## Deploy

Runtime `cloudfront-js-2.0`. Associate the **same** function with both the
**viewer-request** and **viewer-response** events of the default cache behavior.

```sh
aws cloudfront create-function \
  --name mathishumbert-markdown-negotiation \
  --function-config Comment="Markdown negotiation",Runtime=cloudfront-js-2.0 \
  --function-code fileb://infra/cloudfront/markdown-negotiation.js

# Updating later: aws cloudfront update-function --if-match <ETag> ... (same args)

aws cloudfront publish-function \
  --name mathishumbert-markdown-negotiation --if-match <ETag>
```

Then in the distribution's default behavior, add two function associations
(console: Behaviors → Edit → Function associations, or `update-distribution`):

| Event           | Function type        | Function                           |
| --------------- | -------------------- | ---------------------------------- |
| Viewer request  | CloudFront Functions | mathishumbert-markdown-negotiation |
| Viewer response | CloudFront Functions | mathishumbert-markdown-negotiation |

The `.md` files must be uploaded with the rest of `_site/`; the function sets
their Content-Type, so upload metadata does not matter. Invalidate `/*` after
the first deploy.

## Verify

```sh
curl -sS -L -i -H 'Accept: text/markdown' https://mathishumbert.com/
curl -sS -L -i -H 'Accept: text/html' https://mathishumbert.com/
curl -sS -L -i -H 'Accept: text/markdown' https://mathishumbert.com/does-not-exist
```

Expect Markdown + `Vary: Accept`, HTML, and a Markdown 404 respectively.
Unit tests: `node --test test/markdown-negotiation.test.js`.
