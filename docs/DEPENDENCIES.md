# Dependency maintenance

Verified against npm registry metadata on 2026-12-29. Direct packages are pinned
exactly, with the complete resolution committed in `package-lock.json`. No
prerelease packages are selected. Refresh the lockfile when changing versions;
use `npm ci` for CI and release builds.

## Selected versions

The table records manifest versions before and after this update. Release dates
are the selected version's npm publication dates (UTC).

| Package / registry source | Previous manifest | Selected stable | Published |
| --- | --- | --- | --- |
| [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.32.3) | 1.32.2 | 1.32.3 | 2026-12-17 |
| [better-sqlite3](https://www.npmjs.com/package/better-sqlite3/v/13.2.0) | 13.1.1 | 13.2.0 | 2026-11-14 |
| [@tailwindcss/vite](https://www.npmjs.com/package/@tailwindcss/vite/v/4.3.5) | 4.3.5 | 4.3.5 | 2026-11-06 |
| [@types/better-sqlite3](https://www.npmjs.com/package/@types/better-sqlite3/v/9.6.0) | 9.6.0 | 9.6.0 | 2026-08-01 |
| [@types/node](https://www.npmjs.com/package/@types/node/v/24.19.5) | 24.19.2 | 24.19.5 | 2026-12-10 |
| [@types/react](https://www.npmjs.com/package/@types/react/v/19.3.4) | 19.3.0 | 19.3.4 | 2026-12-14 |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom/v/19.3.0) | 19.3.0 | 19.3.0 | 2026-09-09 |
| [@vitejs/plugin-react](https://www.npmjs.com/package/@vitejs/plugin-react/v/6.4.0) | 6.3.0 | 6.4.0 | 2026-12-22 |
| [electron](https://www.npmjs.com/package/electron/v/45.8.2) | 45.3.2 | 45.8.2 | 2026-12-18 |
| [electron-builder](https://www.npmjs.com/package/electron-builder/v/26.18.0) | 26.18.0 | 26.18.0 | 2026-10-20 |
| [lucide-react](https://www.npmjs.com/package/lucide-react/v/1.96.0) | 1.72.0 | 1.96.0 | 2026-12-23 |
| [react](https://www.npmjs.com/package/react/v/19.3.1) | 19.3.1 | 19.3.1 | 2026-10-14 |
| [react-dom](https://www.npmjs.com/package/react-dom/v/19.3.1) | 19.3.1 | 19.3.1 | 2026-10-14 |
| [tailwindcss](https://www.npmjs.com/package/tailwindcss/v/4.3.5) | 4.3.5 | 4.3.5 | 2026-11-06 |
| [typescript](https://www.npmjs.com/package/typescript/v/7.1.2) | 7.0.2 | 7.1.2 | 2026-12-17 |
| [vite](https://www.npmjs.com/package/vite/v/8.4.6) | 8.3.8 | 8.4.6 | 2026-12-24 |
| [vite-plugin-electron](https://www.npmjs.com/package/vite-plugin-electron/v/1.2.0) | 1.2.0 | 1.2.0 | 2026-10-31 |
| [vite-plugin-electron-renderer](https://www.npmjs.com/package/vite-plugin-electron-renderer/v/1.0.0) | 1.0.0 | 1.0.0 | 2026-05-31 |
| [vitest](https://www.npmjs.com/package/vitest/v/5.1.2) | 5.1.0 | 5.1.2 | 2026-11-25 |

`@types/node` follows Node 24 to match Electron's embedded runtime and CI.
The [node-gyp 13 build requirements](https://github.com/nodejs/node-gyp/releases/tag/v13.0.0)
set the development range to `^22.22.2 || ^24.15.0 || >=26.0.0`.

## Security resolution

On 2026-12-29, npm reported 10 affected packages on the previous lockfile
(6 low, 2 moderate, 1 high, 1 critical). Both the full and production-only
audits reported zero after this update. These counts reflect the advisories
available on the verification date. On 2027-01-01, the lockfile was refreshed
for the [js-yaml advisory](https://github.com/advisories/GHSA-2xrw-5p2q-h55j)
published in the GitHub Advisory Database on 2026-12-30.

| Package | Previous | Selected | Published (UTC) | Resolution |
| --- | --- | --- | --- | --- |
| [cross-spawn](https://www.npmjs.com/package/cross-spawn/v/7.1.2) | 7.0.6 | 7.1.2 | 2026-11-29 | Compatible with the MCP SDK's 7.x range |
| [hono](https://www.npmjs.com/package/hono/v/4.13.28) | 4.13.18 | 4.13.28 | 2026-12-22 | Compatible with the MCP SDK's 4.x range |
| [js-yaml](https://github.com/nodeca/js-yaml/releases/tag/4.3.3) | 4.3.2 | 4.3.3 | 2026-12-06 | Compatible with the packaging tools' 4.x range |
| [minimatch](https://www.npmjs.com/package/minimatch/v/11.0.31) | 11.0.8 | 11.0.31 | 2026-12-29 | Override requests from 7 through 11.0.0 |
| [node-gyp](https://www.npmjs.com/package/node-gyp/v/13.2.0) | 12.4.0 | 13.2.0 | 2026-12-09 | Override @electron/rebuild's 12.x request |
| [semver](https://www.npmjs.com/package/semver/v/7.8.6) | 7.7.4 | 7.8.6 | 2026-11-02 | Override vulnerable 7.x requests |
| [tar](https://www.npmjs.com/package/tar/v/8.2.3) | 7.5.23 | 8.2.3 | 2026-12-28 | Override 7.x requests |

The lockfile updates [cross-spawn](https://github.com/advisories/GHSA-w3gc-668g-rf8f)
and [hono](https://github.com/advisories/GHSA-fchq-xxfc-3c5m) within their existing
ranges. Four build-time overrides remain necessary with electron-builder 26.18.0.

- The [minimatch fix](https://github.com/advisories/GHSA-3924-r96c-gp9w)
  updates the existing override for @electron/universal and app-builder-lib.
  Older helpers still use the callable API in minimatch 3 and 5.
- app-builder-lib requests semver ~7.7.3, which excludes the
  [patched release](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).
  The override leaves semver 5 and 6 unchanged.
- app-builder-lib requests tar 7. The [tar security fixes](https://github.com/isaacs/node-tar/security/advisories)
  require tar 8. Verify file extraction and macOS packaging after updates.
- node-gyp 12 expects a writable stream from `tar.extract()` when downloading
  headers. [node-gyp 13.2.0](https://github.com/nodejs/node-gyp/pull/3396)
  passes the input stream to tar 8. Verify this path with
  `node node_modules/node-gyp/bin/node-gyp.js install --devdir="$(mktemp -d)"`.

Remove each override once all affected upstream ranges admit patched releases.
Keep both audit checks enabled.

## Compatibility and validation

- Electron 45 removes Node module shims from sandboxed preload scripts. Our
  preload uses Electron IPC and browser-safe code; context isolation and the
  sandbox remain enabled. macOS 13 or newer is required by this Electron line.
- better-sqlite3 13 uses Node-API prebuilds. Validate database opening in both
  host Node and the packaged Electron runtime; no per-Electron ABI rebuild is
  required for this package. The application still packages it outside ASAR.
- TypeScript 7 uses the native compiler. `baseUrl` and its deprecation escape
  were removed; `paths` targets are relative. Vite aliases remain equivalent.
- Normal builds clear generated `dist` and `dist-electron` directories first,
  preventing obsolete hashed SDK chunks from surviving a dependency upgrade.
- Vite config uses `import.meta.dirname` instead of the config bundler's
  injected `__dirname`.

Run `npm ci`, `npm test`, `npm run build`, `npm run release:preflight`,
`npm audit --audit-level=moderate`, and `npm audit --omit=dev --audit-level=moderate`.
Before installation, package the exact pushed commit, verify native database
access and the artifact inventory, then launch the installed app. UI, SQLite
migrations and workers must work with existing profiles.

Upstream migration references:
[Electron 45](https://www.electronjs.org/blog/electron-45-0),
[better-sqlite3 13](https://github.com/WiseLibs/better-sqlite3/releases/tag/v13.0.0),
[TypeScript 7](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/),
[Vitest 5](https://vitest.dev/guide/migration/).
