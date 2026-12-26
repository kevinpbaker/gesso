// @hutch cli=0.31.0
/**
 * What `hutch run <script>` does, and which Electrobun to fetch.
 *
 * Every script begins with `hutch electrobun prepare`, because that is
 * the step that writes `.hutch/devkit`, and both `vite.config.ts` and
 * `tsconfig.json` read the SDK from there. Electrobun is a toolchain
 * Hutch downloads rather than a package a registry serves, so a
 * project that skipped this would have nothing to build against.
 *
 * The first line of this file is a pragma Hutch reads, not a comment
 * for you, and it has to stay the first line. It pins the Hutch that
 * runs these scripts to the one the Electrobun 2.0.8 bootstrap installs
 * (0.31.0) and the one this template was checked with. Without it
 * `hutch run` fetches the newest launcher, which need not match the
 * Electrobun below: in September 2026, under Electrobun 2.0.1, the
 * newest launcher (0.26.0) expected a `cottontail-core` binary the
 * Cottontail of that release did not ship, and the distributable build
 * stopped with `CopySourceMissing`. Each Electrobun bootstrap names the
 * Hutch it pairs with (`PAIRED_HUTCH_VERSION` in its
 * `bin/resolve-hutch.cjs`). Move the pin and `electrobun.version`
 * together, and check `hutch run build` when you do.
 */
export default {
  // npm installs this project, not Hutch's own resolver. The vendored
  // Gesso packages ask each other for version ranges no registry can
  // answer, and `overrides` in package.json is what points those
  // requests at the tarballs in vendor/. Hutch's built-in resolver
  // resolves a relative `file:` override against the package that asked
  // rather than against this directory, and fails with `FileNotFound`;
  // npm resolves it from here. When the packages are published and
  // vendor/ goes, this line can go with it.
  packageManager: 'npm',
  scripts: {
    install: ['hutch', 'install'],
    // The main process is bundled by Electrobun, which gesso-vite-plugin
    // never sees, so the channel contracts are described ahead of time:
    // `gesso-channels` writes the module the main process imports, and
    // every script that builds runs it first.
    channels: 'hutch pm exec -- gesso-channels src/shared/Counter.ts --out src/shared/channels.described.ts',
    // `--mode development` puts the devtools in the window (`src/view/main.ts`);
    // `build` and `build:canary` leave them out.
    start:
      'hutch electrobun prepare && hutch run channels && hutch pm exec -- vite build --mode development && hutch electrobun dev',
    dev: 'hutch electrobun prepare && hutch run channels && hutch pm exec -- vite build --mode development && hutch electrobun dev --watch',
    // The window's assets on Vite's dev server, and the application
    // around them, so a change to a component reloads the webview
    // without rebuilding the native side.
    'dev:hmr': ['hutch', 'pm', 'exec', '--', 'concurrently', 'hutch run hmr', 'hutch run start'],
    hmr: 'hutch electrobun prepare && hutch pm exec -- vite --port 5173',
    build:
      'hutch electrobun prepare && hutch run channels && hutch pm exec -- vite build && hutch electrobun build --env=stable',
    // The same build on the canary channel: its own update feed, its
    // own installers marked `-canary`, and never promoted to stable.
    // `.github/workflows/release.yml` runs this for a tag like
    // `v1.2.0-canary.1`, and `build` for any other.
    'build:canary':
      'hutch electrobun prepare && hutch run channels && hutch pm exec -- vite build && hutch electrobun build --env=canary',
    // Fails when a contract changed and the described module did not.
    typecheck:
      'hutch electrobun prepare && hutch pm exec -- gesso-channels src/shared/Counter.ts --out src/shared/channels.described.ts --check && hutch pm exec -- tsc --noEmit'
  },
  electrobun: {
    version: '2.0.8'
  }
};
