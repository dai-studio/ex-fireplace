# Virtual fireplace

A low-poly, cartoon-style fireplace to relax beside, in your browser. Built with TypeScript, three.js and WebGL 2.

- `design-v1.dai`: what to build
- `plan-v1.dai`: the steps, in order
- `progress-v1.dai`: what has been done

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
| `npm run audit:runtime` | Check shipped dependencies for known vulnerabilities                 |

## Changes

Every change goes through a pull request to `main`. GitHub Actions runs all checks on it (`.github/workflows/checks.yml`). To make them block a merge, require the check named `All checks` in the branch protection of `main`.

## Hosting

The site is static and runs on Cloudflare at https://fireplace.by.dai.studio. `wrangler.jsonc` holds the build command and the domain; the build writes the security and cache headers to `dist/_headers`.

- `npm run preview:cloudflare` builds the site and serves it locally with those headers.
- `npm run deploy` builds and publishes it. This changes the live site. It needs a Cloudflare login with access to the `dai.studio` zone.

If you connect the repository to Workers Builds, leave its build command empty: the deploy command, `npx wrangler deploy`, already builds.

## Measuring speed on a device

1. Run `npm run build:test`, then `npm run preview -- --outDir dist-test --host`.
2. On the device, open the network address it prints, with `/?measure=300` added.
3. Keep the page in view for 5 minutes. The frame times then appear on the page.

## Layout

- `src/core`: state and coordination
- `src/scene`: everything drawn with three.js
- `src/audio`, `src/ui`: sound and controls
- `e2e`: browser tests

## License

BSD-2-Clause, see [LICENSE](LICENSE).
