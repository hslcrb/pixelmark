# Cloudflare deployment

## Current status

The live application is [pixelmark.dlghtp581.workers.dev](https://pixelmark.dlghtp581.workers.dev). The GitHub repository is [hslcrb/pixelmark](https://github.com/hslcrb/pixelmark), with production configured to track `main`. The project uses Next.js static export and Cloudflare Workers Static Assets.

Automatic main-branch deployment was verified on 2026-12-02:

| Evidence | Observed result |
| --- | --- |
| Source commit | [`ffd9072be2ac1b17e8eeab56d3870aa990c7798c`](https://github.com/hslcrb/pixelmark/commit/ffd9072be2ac1b17e8eeab56d3870aa990c7798c) |
| Successful Cloudflare build | `7c6678ce-cb6e-4b9f-807a-8b04398e9fd3` |
| Trigger source | `push_event` from the `main` branch |
| Build checks | TypeScript checks, all 39 tests, and Next.js static export passed in Cloudflare |
| Browser verification | Cancellation, new-job completion, preview, and exact clipboard-copy equality verified; no new console errors in the observed test interval |
| Current deploy command | `npx cf deploy ./out`, without `--force` |

This build completed through Cloudflare's GitHub integration without a manual deployment call or GitHub Actions. Its deploy command did not use `--force`.

The deployed version includes faint table-line detection, recognition of single-line table cells, and cancellation-safe image preparation. Its 39 tests, TypeScript checks, static export, and deployment passed in Cloudflare as well as locally.

OCR quality checks on commit `243b2c5e` confirmed partial output before completion, a 263-character sample result, and a 793-character result from the supplied original image with a four-column table and four data rows. Copying that result and pasting it into an emptied editor restored exactly the same 793 characters. OCR character errors remain; these observations do not establish perfect transcription.

The latest commit pre-encodes image bytes with cancellation checks before dispatching to Tesseract and guards late callbacks. In production Chrome, cancelling at 24% retained 13 characters and enabled editing. A new document then produced actual partial output and completed with 263 characters, the expected three sample table rows, and the correct `진행중` cell. The preview rendered the table. Copying, clearing the editor, and pasting restored the exact 263-character result. No new console errors appeared during the recorded cancellation, restart, completion, and copy checks. See [the verification record](VERIFICATION.md) for the exact observed scope and limitations, including the unverified file-save result.

## Build contract

| Setting | Value |
| --- | --- |
| Framework | Next.js static export |
| Node.js | 22 or newer; use a current supported LTS |
| Package installation | `npm ci` |
| Verification | `npm run check` |
| Build | `npm run build` |
| Static output | `out/` |
| Cloudflare trigger deployment | `npx cf deploy ./out` |
| Local deployment equivalent | `npm run deploy` → `cf deploy ./out` |
| Production branch | `main` |
| CI provider | Cloudflare Workers Builds |
| GitHub Actions | Not used |

`npm ci` installs the pinned OCR runtime and language-data packages. The `prebuild` script copies those installed files into `public/ocr/`; it does not fetch files from a separate CDN. These assets are included in the static output and served from the application's own origin. The final application has no Next.js server runtime or image-processing backend.

## Configure a Worker

Use the project-pinned Cloudflare CLI. `cloudflare.config.ts` defines the Worker name and runtime routing behavior. It does not define the repository connection or build trigger.

```sh
npm ci
npm run check
npm run build
npm run deploy -- --dry-run
```

For a real deployment, authenticate the CLI through your own Cloudflare account, then run `npm run deploy`. Never put an API token in this repository. Cloudflare authentication and billing permissions belong to the deployer's account.

`cf deploy ./out` sends a previously built directory as an assets-only Worker. Do not add a Worker entrypoint or `assets.directory` to this configuration. If the app later adds server behavior, revise the architecture and deployment procedure explicitly.

## Connect GitHub to Cloudflare Builds

1. Create or select the `pixelmark` Worker in Cloudflare.
2. In its Builds settings, connect `hslcrb/pixelmark` through the Cloudflare GitHub integration.
3. Set the production branch to `main` and the root directory to `/`.
4. Set the build command to `npm ci && npm run check && npm run build`.
5. Set the deploy command to `npx cf deploy ./out`. The CLI version is pinned in the repository; `npm run deploy` runs the same local CLI for manual deployments.
6. Select a valid build token with permission to deploy this Worker. Keep its secret in Cloudflare.
7. Configure main production builds and leave other-branch previews disabled unless intentionally enabling them.

Equivalent configuration can be managed with the Cloudflare Builds API. Repository connection and trigger settings are stored by Cloudflare, while Worker name and static-routing settings remain in source control. The Worker selected in Cloudflare must match the name in `cloudflare.config.ts`.

## Verify automatic deployment

After connecting the repository, make a reviewed commit to `main` and verify all of the following:

- Cloudflare creates a build for that commit without a manual deployment call.
- The build passes installation, type checks, tests, and Next.js export.
- The deploy step succeeds and the published Worker serves the expected application.
- OCR runtime files and language data load from the same origin without 404 responses.
- A real image produces a partial result before the final result, and cancel/retry behave correctly.

Record the production URL and deployed commit. Configuration alone does not prove the hook fired or that the application works in a browser.

## Failure handling

If a build fails, inspect the earliest failed command and its logs. A passing local build does not prove the Cloudflare build environment has the same dependencies or network access. Pin versions and keep `package-lock.json` committed.

If a stored build token is expired or lacks permission, choose a valid token in Cloudflare. Do not print token values or silently broaden permissions. If repository access is missing, inspect the Cloudflare GitHub integration's access to this repository.

To roll back an application change, revert it through a normal reviewed main-branch commit. Cloudflare's version rollback can restore a previously verified deployment when operationally necessary; reconcile the repository afterward so the next build does not reintroduce the issue.

## Static Pages alternative

A Cloudflare Pages project connected directly to GitHub can also host `out/`. If Workers build credentials are unavailable, this is an alternative static host with the same build checks and main branch. Choose the Next.js static-export preset, build command `npm run check && npm run build`, and output directory `out`.

Do not configure both hosts as simultaneous production sources without a documented reason. A new host still requires verification of the commit trigger and live OCR behavior.

## Official references

- [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports)
- [cf static directory deployment](https://developers.cloudflare.com/cf/projects/)
- [cloudflare.config.ts](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Builds API reference](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/)
