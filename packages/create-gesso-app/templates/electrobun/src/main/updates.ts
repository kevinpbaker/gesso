/**
 * Updates: the application keeps itself on the newest release of its
 * channel, and on a Mac takes only one signed by the same Apple team.
 *
 * Electrobun checks that a download is whole and matches the release's
 * manifest, but not who signed it. So whoever can write to the release
 * host could ship an application signed by somebody else, or by nobody.
 * `verifyUpdate` closes that on a Mac: a Developer ID build looks at the
 * application Electrobun staged and refuses it unless `codesign` says it
 * is intact and signed by the team that signed this one. Elsewhere, and
 * in a build signed by no team, there is no signature to hold it to.
 *
 * The check reads `.electrobun-prepared-update.json`, which is
 * Electrobun's own record of the staged update and not a documented
 * API. Its shape here (schema 2: `staging_path`, a sibling directory
 * `<App>.app.prepared-<hash>` holding one `.app`, and `recipe_path`,
 * `<hash>.recipe.json` beside the record) is what Electrobun 2.0.8
 * writes, in `package/src/extractor/prepare_update.zig`; when
 * `electrobun.version` moves, check this still finds the staged
 * application, or every update on a Mac is refused.
 */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { Updater, Utils } from 'electrobun/main';
import { keepUpToDate, macSignedBySameTeam, messageBoxRestart, signingTeam } from 'gesso-electrobun/desktop';

export function startUpdates(appName: string) {
  return keepUpToDate(Updater, {
    ask: messageBoxRestart(Utils.showMessageBox, appName),
    verify: verifyUpdate
  });
}

async function verifyUpdate(): Promise<boolean> {
  if (process.platform !== 'darwin') return true;
  const team = signingTeam(run(['codesign', '-dv', runningApp()]));
  if (team === null) return true;

  const prepared = await preparedUpdate();
  const app =
    prepared !== null && existsSync(prepared.stage)
      ? readdirSync(prepared.stage).find(name => name.endsWith('.app'))
      : undefined;
  if (prepared === null || app === undefined) {
    throw new Error('Could not find the update Electrobun staged, so it cannot be checked.');
  }
  const staged = join(prepared.stage, app);
  const valid = Bun.spawnSync(['codesign', '--verify', '--deep', '--strict', staged]).success;
  if (macSignedBySameTeam(team, { valid, team: signingTeam(run(['codesign', '-dv', staged])) })) return true;

  // Refused: delete what Electrobun staged, so nothing can install it later.
  rmSync(prepared.stage, { recursive: true, force: true });
  rmSync(prepared.recipe, { force: true });
  rmSync(prepared.file, { force: true });
  return false;
}

/** The application bundle this process runs from: `<App>.app/Contents/MacOS/<runtime>`. */
function runningApp(): string {
  return resolve(dirname(process.execPath), '..', '..');
}

/** `codesign -dv` writes what it found to stderr, so both streams are read. */
function run(command: string[]): string {
  const done = Bun.spawnSync(command, { stdout: 'pipe', stderr: 'pipe', timeout: 120_000 });
  return `${done.stdout.toString()}${done.stderr.toString()}`;
}

async function preparedUpdate(): Promise<{ file: string; stage: string; recipe: string } | null> {
  const file = join(await Updater.appDataFolder(), 'self-extraction', '.electrobun-prepared-update.json');
  try {
    const record = JSON.parse(readFileSync(file, 'utf8')) as {
      schema_version?: unknown;
      staging_path?: unknown;
      recipe_path?: unknown;
    };
    const { schema_version: schema, staging_path: stage, recipe_path: recipe } = record;
    if (schema !== 2 || typeof stage !== 'string' || typeof recipe !== 'string') return null;
    // Only paths shaped the way Electrobun names them, since a refused update's are deleted.
    const shaped =
      /\.prepared-[a-z0-9]{1,13}$/.test(stage) && /\/[a-z0-9]{1,13}\.recipe\.json$/.test(recipe.replaceAll('\\', '/'));
    return shaped ? { file, stage, recipe } : null;
  } catch {
    return null;
  }
}
