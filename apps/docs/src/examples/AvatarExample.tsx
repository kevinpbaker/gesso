import { percent, DefaultImageResolver, type ImageResolver, type UiChild, type UiImage } from 'gesso-core';
import { Avatar } from 'gesso-components';
import { Each } from 'gesso-framework';

import { juniper, type TeamMember } from './sample';

function member(name: string): TeamMember {
  const found = juniper.team.find(candidate => candidate.name === name);
  if (found === undefined) {
    throw new Error(`No team member named ${name}.`);
  }
  return found;
}

// #region resolver
/**
 * A team photo, painted rather than fetched.
 *
 * A documentation page has no business going to the network, so each
 * one is drawn into an `OffscreenCanvas` and handed over as an
 * `ImageBitmap`, which is exactly what `createImageBitmap` would have
 * produced from a downloaded JPEG. They are square, because that is
 * what an avatar's `cover` fit expects, and they differ in hue so that
 * two faces in a row are visibly two.
 *
 * Under a spec there is no `OffscreenCanvas` and nothing draws
 * anything: a stub with a size stands in, because the paint state
 * reads a bitmap's width and height and the recording canvas never
 * looks at its pixels.
 */
async function portrait(hue: number): Promise<UiImage> {
  const size = { width: 160, height: 160 };
  if (typeof OffscreenCanvas === 'undefined') {
    return { ...size, close: () => {} } as unknown as UiImage;
  }
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (context === null) {
    return { ...size, close: () => {} } as unknown as UiImage;
  }
  const wash = context.createLinearGradient(0, 0, 0, size.height);
  wash.addColorStop(0, `hsl(${hue}, 62%, 62%)`);
  wash.addColorStop(1, `hsl(${hue + 40}, 52%, 38%)`);
  context.fillStyle = wash;
  context.fillRect(0, 0, size.width, size.height);
  context.fillStyle = 'rgba(255, 255, 255, 0.72)';
  context.beginPath();
  context.arc(80, 62, 30, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(80, 176, 62, Math.PI, Math.PI * 2);
  context.fill();
  return canvas.transferToImageBitmap();
}

/** The team photos the studio has, with the hue each is painted in. Ruth's file was deleted, so it fails. */
const PHOTOS: Readonly<Record<string, number>> = { 'team/marisol.jpg': 24, 'team/kenji.jpg': 196 };

/**
 * The resolver every `Avatar` on this page is served by:
 * `DefaultImageResolver` with its fetch and decode replaced, so the
 * page goes to no network. A file it does not have fails, as a deleted
 * upload does.
 */
export function portraitResolver(): ImageResolver {
  return new DefaultImageResolver({
    fetch: source =>
      source in PHOTOS ? Promise.resolve(new Blob([source])) : Promise.reject(new Error(`'${source}' was not found.`)),
    decode: async blob => portrait(PHOTOS[await blob.text()] ?? 0)
  });
}
// #endregion resolver

// #region avatar
/** The team page's rows: who has a photo, and where it is. Ruth's link is broken and Sam never uploaded one. */
const TEAM = [
  { member: member('Marisol Vega'), photo: 'team/marisol.jpg' },
  { member: member('Kenji Arai'), photo: 'team/kenji.jpg' },
  { member: member('Ruth Abebe'), photo: 'team/ruth.jpg' },
  { member: member('Sam Whitaker'), photo: '' }
];

/**
 * The studio's team list, where each avatar sits beside the name it
 * shows and so is silent, and the support rota, where the avatars stand
 * alone and are announced. The empty slot has no one to name.
 */
export function TeamPage(): UiChild {
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <text text="Team" textStyle="title" />
      <Each of={TEAM} by={row => row.member.id}>
        {row => (
          <row gap={12} y="center">
            <Avatar src={row.photo} name={row.member.name} label="" />
            <column gap={2}>
              <text text={row.member.name} textStyle="body" />
              <text text={row.member.role} textStyle="bodySmall" color="textMuted" />
            </column>
          </row>
        )}
      </Each>
      <text text="Support today" textStyle="title" />
      <row gap={8} y="center">
        <Avatar name="Anika Sharma" size="small" />
        <Avatar name="Sam Whitaker" size="small" />
        <Avatar size="small" />
      </row>
      <row gap={12} y="center">
        <Avatar name="Fern and Clay Café" initials="FC" size="large" shape="square" label="" />
        <column gap={2}>
          <text text="Fern and Clay Café" textStyle="body" />
          <text text="Wholesale account" textStyle="bodySmall" color="textMuted" />
        </column>
      </row>
    </column>
  );
}
// #endregion avatar
