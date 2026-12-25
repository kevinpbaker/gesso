/**
 * AI agents: the channels the windows are served, served over MCP to an
 * agent on this machine, in a development build and with a token.
 *
 * Whoever can reach this server can read what a window reads and send
 * what a window sends. It listens on 127.0.0.1 and refuses web pages,
 * but every other program on the machine can reach it too, so it answers
 * only requests that carry this install's token, and a build made for
 * people (`hutch run build`) does not start it at all.
 *
 * To offer it in a release, make it something the person turns on: keep
 * their answer with your other settings, start this when it is yes, and
 * show them the line to connect with, since nobody reads the console of
 * an application they installed.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Updater, Utils } from 'electrobun/main';
import { messageBoxConfirm, serveDesktopAgent } from 'gesso-electrobun/desktop';
import type { ServedChannel } from 'gesso-framework';

export async function startAgent(appName: string, channels: readonly ServedChannel[]): Promise<void> {
  const { channel } = await Updater.getLocalInfo();
  if (channel !== 'dev') return;

  const token = installToken(await Updater.appDataFolder());
  const agent = serveDesktopAgent(channels, {
    name: appName,
    token,
    // A command marked `@confirm` in the contract is put to the person first.
    confirm: messageBoxConfirm(Utils.showMessageBox)
  });
  console.log(
    `AI agents can connect: claude mcp add --transport http ${appName} ${agent.url} --header "Authorization: Bearer ${token}"`
  );
}

/**
 * This install's token: made the first time and kept in the
 * application's data folder, readable by this person's account only, so
 * an agent stays connected from one run to the next. Delete the file to
 * have a new one made.
 */
function installToken(folder: string): string {
  const file = join(folder, 'agent-token');
  const kept = readToken(file);
  if (kept !== null) return kept;
  const token = randomBytes(32).toString('base64url');
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, token, { mode: 0o600 });
  return token;
}

function readToken(file: string): string | null {
  try {
    const token = readFileSync(file, 'utf8').trim();
    // A file cut short is not a token worth asking for.
    return token.length >= 32 ? token : null;
  } catch {
    return null;
  }
}
