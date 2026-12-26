import type { ElectrobunConfig } from 'electrobun';

/**
 * Signing, notarization and updates are switched on by the environment
 * of the build, never by a value in this file, so the same file builds
 * an unsigned application on your machine and a signed, notarized,
 * self-updating one in `.github/workflows/release.yml`. None of these
 * is a secret except where `RELEASING.md` says so, and none of them
 * belongs in the repository: they come from your own Apple, Microsoft
 * and hosting accounts. `RELEASING.md` lists every one and where it
 * comes from.
 */
const env = process.env;

/** A Developer ID Application identity, as `security find-identity -v -p codesigning` prints it. */
const signMac = Boolean(env.ELECTROBUN_DEVELOPER_ID);

/**
 * Notarization needs signing, and one of two sets of Apple credentials:
 * an App Store Connect API key (`ELECTROBUN_APPLEAPIKEYPATH` and its
 * two companions, the better one for CI) or an Apple ID with an
 * app-specific password (`ELECTROBUN_APPLEID` and its two).
 */
const notarizeMac = signMac && Boolean(env.ELECTROBUN_APPLEAPIKEYPATH || env.ELECTROBUN_APPLEID);

/**
 * Windows signing through Azure Artifact Signing. Electrobun calls its
 * Windows signing experimental, and it is off unless this is `1`.
 */
const signWindows = env.ELECTROBUN_WINDOWS_CODESIGN === '1';

/**
 * Where a released build looks for newer releases: a static HTTPS host
 * holding the files `hutch electrobun build` writes to `artifacts/`,
 * under the names it gave them. Baked into the build, so a build made
 * without it never updates itself. The release workflow points it at
 * this repository's GitHub Releases unless told otherwise.
 */
const releaseBaseUrl = env.RELEASE_BASE_URL ?? '';

/**
 * What Electrobun builds, and where it looks for it.
 *
 * `electrobun` resolves through `.hutch/devkit`, which
 * `hutch electrobun prepare` writes. There is no `electrobun` package
 * in `node_modules` and there is not meant to be: the SDK is projected
 * into the project by the toolchain rather than installed from a
 * registry.
 */
export default {
  app: {
    name: '{{name}}',
    // Reverse DNS, and yours rather than this one. The operating
    // system uses it to tell one application from another, so two
    // applications sharing an identifier share a great deal else.
    identifier: 'com.example.{{name}}',
    // The version a release is. The release workflow builds a tag
    // `v<this>` and refuses any other, because the updater compares
    // this, not the tag, to decide what is newer.
    version: '0.0.1'
  },
  build: {
    // Bun is Electrobun's own default. It is written out because the
    // others it offers, Cottontail among them, are experimental or are
    // not JavaScript.
    mainProcess: 'bun',
    bun: {
      // A TypeScript entrypoint, which Electrobun bundles for itself.
      // It reaches `gesso-electrobun` through `node_modules` like any
      // other dependency, which is why this project vendors the
      // packages rather than linking them: the Gesso repository's own
      // Electrobun applications have to pre-bundle their main process
      // with esbuild, because a workspace package is not installed
      // anywhere the bundler can see it.
      entrypoint: 'src/main/index.ts'
    },
    copy: {
      // What Vite wrote, put where a `views://` url will look for it.
      // The render worker is one of the chunks under `assets`, so the
      // second line is what lets a window start a worker at all.
      'dist/index.html': 'views/mainview/index.html',
      'dist/assets': 'views/mainview/assets'
    },
    watchIgnore: ['dist/**'],
    // Gesso paints through a 2D canvas, so the webview each platform
    // already ships is enough. Bundling CEF would put Chromium, and
    // therefore WebGPU, in the application on every platform, at a
    // considerable size.
    mac: {
      bundleCEF: false,
      codesign: signMac,
      notarize: notarizeMac
      // Electrobun already grants what its runtime needs (JIT, and
      // loading its own libraries). What this application needs on top
      // goes in `entitlements`, such as
      // `entitlements: { 'com.apple.security.device.camera': true }`.
    },
    linux: { bundleCEF: false },
    win: {
      bundleCEF: false,
      ...(signWindows
        ? {
            codesign: true,
            signing: {
              provider: 'azure',
              endpoint: env.ELECTROBUN_AZURE_SIGNING_ENDPOINT ?? '',
              accountName: env.ELECTROBUN_AZURE_SIGNING_ACCOUNT_NAME ?? '',
              certificateProfileName: env.ELECTROBUN_AZURE_SIGNING_CERTIFICATE_PROFILE_NAME ?? ''
            }
          }
        : {})
    }
  },
  // Without a base url there is nowhere to fetch the previous release
  // from to make a patch, or for the application to look for the next.
  ...(releaseBaseUrl ? { release: { baseUrl: releaseBaseUrl, generatePatch: true } } : {})
} satisfies ElectrobunConfig;
