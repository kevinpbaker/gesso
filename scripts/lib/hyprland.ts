/**
 * A place for a check's browser windows that is not the screen, on
 * Hyprland: a headless output, with a rule sending windows of one class
 * to its workspace without focusing them. The windows draw and get input
 * as on a real display, and nobody using the machine sees them open and
 * close. Hyprland paces a headless output's frames at 60 Hz, whatever
 * mode it is given.
 *
 * Elsewhere (another compositor, X11, CI) there is none, and the windows
 * open where the system puts them.
 */

import { execFileSync } from 'node:child_process';

export interface HiddenOutput {
  /** The output's name, as `hyprctl monitors` lists it. */
  readonly name: string;
  /** Removes the rule and the output. */
  close(): void;
}

/** Makes the output and the rule for windows of `windowClass` (a Wayland app id), or null off Hyprland. */
export function hiddenOutput(windowClass: string): HiddenOutput | null {
  if (process.env['HYPRLAND_INSTANCE_SIGNATURE'] === undefined) return null;
  const name = `GESSO-HIDDEN-${process.pid}`;
  try {
    hyprctl('output', 'create', 'headless', name);
  } catch {
    return null;
  }
  const remove = (): void => {
    try {
      hyprctl('output', 'remove', name);
    } catch {
      // Gone already.
    }
  };
  const monitor = (JSON.parse(hyprctl('monitors', '-j')) as { name: string; activeWorkspace: { id: number } }[]).find(
    candidate => candidate.name === name
  );
  if (monitor === undefined) {
    remove();
    return null;
  }
  const rule = `gesso-hidden-${process.pid}`;
  const workspace = `${monitor.activeWorkspace.id} silent`;
  // Hyprland configures in Lua since 0.57 (as here); before, with keywords.
  const lua = (enabled: boolean): string =>
    `hl.window_rule({ name = "${rule}", enabled = ${enabled}, match = { class = "^${windowClass}$" }, workspace = "${workspace}" })`;
  try {
    if (!hyprctl('eval', lua(true)).startsWith('ok')) throw new Error('no Lua');
  } catch {
    try {
      hyprctl('keyword', 'windowrule', `workspace ${workspace}, class:^${windowClass}$`);
    } catch {
      remove();
      return null;
    }
  }
  return {
    name,
    close: () => {
      try {
        hyprctl('eval', lua(false));
      } catch {
        // A keyword rule goes with the next config reload.
      }
      remove();
    }
  };
}

function hyprctl(...args: string[]): string {
  return execFileSync('hyprctl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
