# Virtual fireplace

A low-poly, cartoon-style fireplace to relax beside, in your browser. Built with TypeScript, three.js and WebGL 2.

- `design-v1.dai`: what to build
- `plan-v1.dai`: the steps, in order
- `progress-v1.dai`: what has been done
- `TESTING.md`: what people test by hand before a release
- `CHANGELOG.md`: what changed in each version

## Getting started

Needs Node.js 26.15.1. The version is set in `.nvmrc`; keep `engines` in `package.json` the same.

```sh
nvm install
npm ci
npx playwright install chromium firefox webkit
npm run dev
```

## Commands

| Command                 | Does                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| `npm run dev`           | Start the development server                                         |
| `npm run check`         | Run every check below, in order; run it before each change is merged |
| `npm run typecheck`     | Check types                                                          |
| `npm run lint`          | Check style and lint rules (`npm run format` fixes what it can)      |
| `npm test`              | Run unit tests                                                       |
| `npm run build`         | Build the static site into `dist/`                                   |
| `npm run size`          | Check the built files against the download limits                    |
| `npm run e2e`           | Build, then test in Chromium, Firefox and WebKit                     |
| `npm run e2e:approve`   | Replace the approved pictures after an intended change of look       |
| `npm run e2e:live`      | Test the headers, privacy and page of the deployed site              |
| `npm run e2e:long`      | Count flashes in a minute of fire, to protect people with epilepsy   |
| `npm run measure`       | Serve the test build to devices in your network, to measure speed    |
| `npm run soak`          | Let the fire burn for two hours and check memory, speed and sound    |
| `npm run audit:runtime` | Check shipped dependencies for known vulnerabilities                 |

## Changes

Every change goes through a pull request to `main`. GitHub Actions runs all checks on it (`.github/workflows/checks.yml`). Every night, `.github/workflows/nightly.yml` runs the slow measurements and tests the deployed site. A rule on GitHub lets nothing into `main` until these checks pass. It names the jobs, so change it when you rename one. Do not add `Workers Builds` to it: Cloudflare builds only `main`, so every pull request would wait for ever.

## Hosting

The site is static and runs on Cloudflare at https://fireplace.by.dai.studio. `wrangler.jsonc` holds the build command and the domain; the build writes the security and cache headers to `dist/_headers`.

- `npm run preview:cloudflare` builds the site and serves it locally with those headers.
- Cloudflare Workers Builds publishes every merge to `main` within about a minute. It does not wait for the checks on `main`, only for those on the pull request.
- `npm run deploy` publishes by hand, if that ever fails. It needs a Cloudflare login with access to the `dai.studio` zone.

In the settings of Workers Builds, leave the build command empty: the deploy command, `npx wrangler deploy`, already builds.

## Releasing

1. For a new version, run `npm version <number> --no-git-tag-version` and describe it in `CHANGELOG.md`.
2. For changes to the fire or the sound, run `npm run soak` and `npm run e2e:long` on the branch first.
3. Merge the pull request once its checks have passed. This publishes it.
4. After a minute or two, update your copy: `git switch main && git pull`.
5. `npm run e2e:live`. If it fails, or the fire does not burn, roll back.
6. Tag what you released, for example `git tag -s v1.0.0 -m "Version 1.0.0" && git push origin v1.0.0`.

## Rolling back

Takes a minute or two, and needs no build. Browsers ask for the page anew on every visit, so visitors get the old version on their next load.

1. `npx wrangler deployments list` shows the latest releases. Note the version ID of the last good one.
2. `npx wrangler rollback <version-id> -m "Why"`.
3. `npm run e2e:live`, and look at the site yourself. A test that is newer than the old version may fail.
4. Revert or fix the change on `main` through a pull request. Otherwise the next merge brings the problem back.

Without a terminal: Cloudflare dashboard, Workers & Pages, `ex-fireplace`, Deployments, then Rollback next to the version.

## Upgrading three.js

An upgrade can change how the fire looks or break its shaders, so give it a pull request of its own.

1. Read the [migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide) for every version in between.
2. `npm install --save-exact three@<version>` and `npm install --save-dev --save-exact @types/three@<version>`.
3. `npm run check`. If only the pictures differ, compare them in `test-results` with those in `e2e/pictures`.
4. Run `npm run e2e:approve` only when the owner accepts the new look.
5. `npm run soak`, as memory leaks show only after a while.

## Measuring speed on a device

The live site ignores `?measure`; only the test build has it.

1. Run `npm run measure` on your computer.
2. On a device in the same network, open the network address it prints for `en0` (Wi-Fi), with `/?measure=300` added.
3. Keep the page in view for 5 minutes. The frame times then appear on the page.

## Layout

- `src/core`: state and coordination
- `src/scene`: everything drawn with three.js
- `src/audio`, `src/ui`: sound and controls
- `e2e`: browser tests

## Ideas for version 1.1

- Home-screen icons and a web app manifest
- A new still picture for browsers that cannot show the 3D fire; the present one shows the old look
- A way to reach the second scene without a keyboard

## License

BSD-2-Clause, see [LICENSE](LICENSE).
