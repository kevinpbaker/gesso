import type { BunFfi } from './awake';
import type { DialogFfi } from './saveDialogPortal';

const MIM_STYLE = 0x10;
const MIM_APPLYTOSUBMENUS = 0x8000_0000;
const MNS_NOTIFYBYPOS = 0x0800_0000;
const MF_BYPOSITION = 0x400;
/** `MENUINFO`, as 64-bit Windows lays it out. */
const MENUINFO_BYTES = 40;
/** Windows has no more menus than this at once, in all applications together. */
const HANDLES = 0xfffe;
/** Put over the low half of a handle, it stands for whatever the high half is. */
const ANY = 0xffff_0000;

/**
 * Lets a menu just given to Electrobun's `Tray` be chosen from on Windows.
 *
 * In Electrobun 2.0.8 it opens, and choosing from it does nothing
 * (blackboardsh/electrobun#649): the menu is made in a style in which
 * Windows answers with the item's place, which Electrobun then reads as
 * the item's id. So the style is taken off, before anyone can open it.
 * One that is made without it, by a later Electrobun, is left alone.
 *
 * Electrobun does not say which menu it made. It is found by the labels
 * in it, among all there are: only the low half of a handle has to be
 * right, and there are only so many of those. That is a few milliseconds
 * for each menu set. Nothing Windows is given here is kept by it after
 * the call.
 *
 * @returns whether there was such a menu.
 */
export function makeTrayMenuAnswer(labels: readonly (string | null)[], ffi: BunFfi): boolean {
  if (labels.length === 0) return false;
  const { dlopen, FFIType } = ffi as unknown as DialogFfi;
  const { u64: menu, u32, i32, ptr } = FFIType;
  const user32 = dlopen('user32.dll', {
    IsMenu: { args: [menu], returns: i32 },
    GetMenuItemCount: { args: [menu], returns: i32 },
    GetMenuStringW: { args: [menu, u32, ptr, i32, u32], returns: i32 },
    GetMenuInfo: { args: [menu, ptr], returns: i32 },
    SetMenuInfo: { args: [menu, ptr], returns: i32 }
  }).symbols;
  const info = new Uint8Array(MENUINFO_BYTES);
  const fields = new DataView(info.buffer);
  const text = new Uint16Array(Math.max(...labels.map(label => label?.length ?? 0)) + 2);

  const isIt = (handle: bigint): boolean => {
    if (Number(user32.GetMenuItemCount!(handle)) !== labels.length) return false;
    fields.setUint32(0, MENUINFO_BYTES, true);
    fields.setUint32(4, MIM_STYLE, true);
    if (!user32.GetMenuInfo!(handle, info) || (fields.getUint32(8, true) & MNS_NOTIFYBYPOS) === 0) return false;
    return labels.every((label, item) => {
      const length = Number(user32.GetMenuStringW!(handle, item, text, text.length, MF_BYPOSITION));
      return String.fromCharCode(...text.subarray(0, length)) === (label ?? '');
    });
  };

  let found = false;
  for (let index = 1; index <= HANDLES; index++) {
    const handle = BigInt(ANY + index);
    if (user32.IsMenu!(handle) && isIt(handle)) {
      fields.setUint32(4, MIM_STYLE | MIM_APPLYTOSUBMENUS, true);
      fields.setUint32(8, 0, true);
      user32.SetMenuInfo!(handle, info);
      found = true;
    }
  }
  return found;
}
