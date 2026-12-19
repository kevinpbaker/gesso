---
description: 'How a Video plays on the canvas: the resolver that turns a source into a playback, where it decodes, how frames are paced and shared, reading long files in ranges, and sound.'
---

# Video on a canvas

A `Video` draws its clip into the canvas: there is no `<video>` element
in the page. A **video resolver** turns a source into a **playback**,
the render worker decodes it with WebCodecs, and the animation driver
decides which frame is due. This page explains that machinery and how
to supply sources. For the component's props and controls, see
[Video](/components/video).

<LiveExample id="mediavideo" height="300" />

<<< @/src/examples/MediaVideoExample.tsx#views

Both `Video`s name one clip, so they draw one playback and one picture.
Remove the cart line and the product clip plays on without a pause.
This site ships no video file, so the example supplies a resolver that
draws each frame on the spot. Everything above the resolver is the
framework's own.

## From a source to a picture

When a `Video` is built, it asks the runtime's video resolver for its
`src`. The default resolver, `DefaultVideoResolver`, then does this in
the render worker:

1. It fetches the file, whole or in ranges.
2. It reads the MP4's sample tables (`demuxMp4Video` in `gesso-core`).
3. It configures a WebCodecs `VideoDecoder` for the track's codec.
4. It decodes frames as the position asks for them, into a surface
   that the renderers draw.

Decoding runs on the thread that draws, so a decoded frame goes to the
GPU without crossing to the main thread. The default resolver's code
loads from `gesso-core/video` the first time a `Video` asks for one, so
an application with no video does not download it.

## Supplying a resolver

Declare a resolver in the worker entry with `useMedia`, beside the
tree. It is a function, and no function crosses a `postMessage`, so the
main thread cannot pass one:

```ts
import { DefaultVideoResolver } from 'gesso-core/video';

renderRoot(app).useMedia({
  videoResolver: new DefaultVideoResolver({ fetch: source => fetch(`/media/${source}`).then(r => r.arrayBuffer()) })
});
```

`DefaultVideoResolver` takes three options:

| Option       | Default         | What it does                                                |
| ------------ | --------------- | ----------------------------------------------------------- |
| `fetch`      | `fetch(source)` | Reads the whole file into one `ArrayBuffer`                 |
| `fetchRange` | none            | Reads `[start, end)` of a file, and the file's total length |
| `capacity`   | `4`             | How many playbacks to keep after their last holder lets go  |

A resolver you supply is yours: the runtime does not dispose it when
it shuts down, because you may share it between runtimes.

## One playback per source

A resolver counts its holders by source, as the image resolver does.
Two elements with one `src` get one playback, so the clip is decoded
once and both elements draw the same surface. The spec beside the
example checks that the two surfaces are the same object.

This is also how a clip continues across a route change. The new
screen's `Video` resolves the source that the old screen still holds,
gets the running playback, and continues from its position. When the
last holder lets go, the resolver keeps the playback (up to
`capacity`), because a navigation often gives the source a new holder a
moment later. A kept playback decodes nothing, because nothing asks it
for a frame.

## Frames follow the animation driver

A playback does not run on a clock. `present(positionMs)` shows the
frame that is due at a position and returns whether the picture
changed. The position comes from a repeating tween on the animation
driver, so a video is scheduled like every other animation and shows
in the frame profiler.

The tween is paced by the playback's `frameDurationMs`, not by the
display. A 12 fps clip in an app drawn at 120 Hz asks for a frame 12
times a second. The spec checks this: four frame intervals of the clock
give three new pictures, because the tween starts on the frame that is
already showing. When frames come late, the playback presents the
newest one that is due and closes the frames it skipped, so it drops
frames instead of falling behind.

The surface that a playback hands to the renderers keeps one identity
for the life of the clip, and counts its frames:

| Field             | What it is                                               |
| ----------------- | -------------------------------------------------------- |
| `frame`           | The picture to draw now, or `null` before the first one  |
| `version`         | Goes up by one with each new frame                       |
| `width`, `height` | The picture's size, known from the file before any frame |

The WebGPU renderer keeps one texture per surface and uploads into it
again when `version` changes. A new object for each frame would cost a
new texture each frame.

## A resolver of your own

`VideoResolver` has three methods: `resolve(source)`, which returns a
promise of a `VideoPlayback`, `release(source)` and `dispose()`. A
playback has a `surface`, a `width`, a `height`, a `duration` in
seconds, a `frameDurationMs`, a `positionMs`, and `present` and
`onError`. The example's resolver meets the whole contract without a
decoder:

<<< @/src/examples/MediaVideoExample.tsx#playback

Write your own resolver to fetch through your own stack, to draw frames
that you generate, or to put a test double in a spec. A spec gives the
resolver to `renderTest` as `media: { videoResolver }`.

## Reading a long file in ranges

With `fetch`, the resolver reads the whole file. That is right for a
looping clip of a few megabytes. With `fetchRange`, it reads only what
it needs, which is the only way to play an hour of video:

```ts
new DefaultVideoResolver({
  fetchRange: async (source, start, end) => {
    const response = await fetch(source, { headers: { Range: `bytes=${start}-${end - 1}` } });
    if (response.status !== 206) {
      throw new Error(`${source}: the server ignored the range`);
    }
    const total = Number(response.headers.get('Content-Range')?.split('/')[1]);
    return { data: await response.arrayBuffer(), total };
  }
});
```

The resolver reads the box headers at the top level of the file to
find the `moov`, at the front or at the end, and then fetches media in
blocks as the decoder asks for them. A fragmented MP4 is read whole in
one request, because its samples are listed through the file.

Two things are the server's to get right:

- **It must answer `206`.** A `blob:` URL ignores the `Range` header
  and answers `200` with the whole file. Check the status, as above.
- **Cross-origin, it must send `Access-Control-Expose-Headers:
Content-Range`.** Without it, `Content-Range` reads as null and every
  offset after the first block is wrong.

## What the demuxer reads

| Reads                                                           | Does not read                  |
| --------------------------------------------------------------- | ------------------------------ |
| Progressive MP4, with the `moov` first or last                  | Any container that is not MP4  |
| Fragmented MP4 (`moof` and `traf`)                              | A manifest such as HLS or DASH |
| H.264, HEVC, AV1 and VP9 tracks                                 |                                |
| Audio tracks, through `demuxMp4Audio`: AAC, Opus, ALAC and FLAC |                                |

What decodes depends on the browser. On 2026-11-27, on a Mac, the
repository's fixtures gave:

| Fixture             | Chrome | Firefox 161 | Safari 27.2 |
| ------------------- | ------ | ----------- | ----------- |
| H.264, `moov` first | yes    | yes         | yes         |
| H.264, `moov` last  | yes    | yes         | yes         |
| H.264, fragmented   | yes    | yes         | yes         |
| VP9                 | yes    | yes         | yes         |
| AV1                 | yes    | yes         | no decoder  |

## Sound

A worker cannot play sound: `AudioContext` exists only on a thread with
a window. So a `Video` decodes no audio. To play a clip's sound, play it
on the shell through `AudioService` from `gesso-framework`, and give the
`Video` a `clock` so the picture follows the sound:

```tsx
const audio = ctx.inject(AudioService);

// The shell plays the file's sound; the worker decodes its pictures.
<Video src="glazing-class.mp4" clock={audioClock(audio, 'glazing-class.mp4')} controls />;
```

The sound leads and the picture follows, because a dropped video frame
is invisible and a dropped audio sample is heard. `audioClock` also
sends the clip's play, pause, seek, rate, loop and volume to the sound,
so the `Video`'s own controls drive both.

## Limits

- **WebCodecs only.** `canDecodeVideo()` says whether the thread has a
  `VideoDecoder`. Where it has none, the `Video` fails and keeps its
  `placeholderColor`.
- **No hardware preference.** The decoder is configured with no
  `hardwareAcceleration` setting, because `prefer-hardware` fails
  wherever no hardware decoder exists for the codec.
- **A seek costs a group of pictures.** A seek starts at the keyframe
  before the target and decodes forward without showing the frames in
  between. Clips with short keyframe intervals (two seconds) scrub
  well; clips with long ones do not.

## Next

[Routing](/structure/routing) moves between screens, and a `Video` that
names the same source on both screens continues through the move.
