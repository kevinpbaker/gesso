---
description: 'Video: play a clip in a box, with or without controls, and handle a clip that will not play.'
---

# Video

`Video` plays a clip in a rectangle, as part of the interface: a product
turning on the wheel, a looping preview, a class recording with a
transport over it. It takes the props [Image](/components/image) takes,
so changing one for the other changes one line. It loops and plays by
default, and draws no controls until you ask for them.

<LiveExample id="video" height="380" />

<<< @/src/examples/VideoExample.tsx#video

The three clips on this page are generated, not fetched. The example
supplies its own video resolver, which draws each frame on the spot and
has no file for the Moss planter. [Video on a canvas](/media/video)
explains the resolver and the decoder it stands in for.

## The props that matter

| Prop               | Type                                       | Default             | What it does                                                                      |
| ------------------ | ------------------------------------------ | ------------------- | --------------------------------------------------------------------------------- |
| `src`              | `string`                                   | required            | The MP4 the video resolver fetches. Read once: give a new clip a new `key`.       |
| `alt`              | `string`                                   | none                | What a screen reader reads. Without it, the clip is decorative.                   |
| `objectFit`        | `'fill' \| 'cover' \| 'contain' \| 'none'` | `'cover'`           | How each frame fits a box of another shape.                                       |
| `borderRadius`     | `number`                                   | `0`                 | Rounds the box and clips the picture to it.                                       |
| `loop`             | `boolean`                                  | `true`              | Start again at the end.                                                           |
| `autoplay`         | `boolean`                                  | `true`              | Play as soon as the clip is ready. `false` shows the first frame and stays on it. |
| `controls`         | `boolean \| VideoControlsOptions`          | off                 | Draw a transport over the bottom of the picture.                                  |
| `placeholderColor` | `UiColorValue`                             | `controlBackground` | The tint while there is no picture, and after a failure.                          |
| `poster`           | `string`                                   | none                | An image to show until the first frame is ready.                                  |
| `onState`          | `(state, error?) => void`                  | none                | Told when the clip loads, starts playing, or fails.                               |
| `pauseWhenHidden`  | `boolean`                                  | `true`              | Stop decoding while the clip is scrolled out of view.                             |
| `rate`             | `number`                                   | `1`                 | Playback speed, clamped to between 1/16 and 4.                                    |
| `volume`           | `number`                                   | `1`                 | The starting level, 0 to 1.                                                       |
| `muted`            | `boolean`                                  | `false`             | Whether it starts muted.                                                          |
| `onVolume`         | `(volume, muted) => void`                  | none                | Told when the level changes. Supplying it draws the volume control.               |
| `onTransport`      | `(transport: VideoTransport) => void`      | none                | Handed `play`, `pause`, `seek` and the position, to drive the clip from outside.  |
| `clock`            | `VideoClock`                               | none                | Takes the position from something else, such as the sound.                        |

`rate`, `poster`, `loop`, `autoplay` and `pauseWhenHidden` are read
once, when the component is built, like `src`.

## Controls

`controls={true}` draws play and pause, a scrubber along the top edge of
the bar, the elapsed and total time, and a fullscreen button. An object
turns parts off or keeps the bar up, as the class clip in the example
does:

```tsx
<Video src="glazing-class.mp4" alt="Glazing class" controls={{ alwaysVisible: true, fullscreen: false }} />
```

| Option          | Default | What it does                                                          |
| --------------- | ------- | --------------------------------------------------------------------- |
| `playPause`     | `true`  | The play and pause button.                                            |
| `scrubber`      | `true`  | The seek slider, the full width of the bar.                           |
| `time`          | `true`  | The elapsed and total time, as `0:12 / 6:00`.                         |
| `volume`        | wired   | A mute button and a level. Drawn only when sound is wired; see below. |
| `fullscreen`    | `true`  | Fills the screen with the clip, letterboxed on black.                 |
| `hideAfterMs`   | `1000`  | How long the pointer must be still before the bar goes.               |
| `alwaysVisible` | `false` | Keep the bar up instead of showing it on hover.                       |

Without `alwaysVisible`, the bar comes up when the pointer moves over
the clip and goes after `hideAfterMs` of stillness. It stays up while
the pointer rests on the bar, and while a control in it has focus.

A `Video` plays no sound: the decoder runs on a worker, where the
browser has no audio. So the volume control is drawn only when
`onVolume` or a `clock` carries the level to whatever plays the sound.
[Video on a canvas](/media/video) shows how to play the sound in the
shell and keep the picture in step with it.

## When a clip will not play

Before the first frame, the box shows `placeholderColor`, or `poster`
when you give one. A clip whose fetch fails, whose file the demuxer
cannot read, or whose thread has no `VideoDecoder` keeps that tint and
nothing else. There is no error slot: `onState` reports `'failed'` with
the error, and you draw the message, as the Moss planter row does with
"Clip unavailable".

## How it plays

A playing clip asks for a new frame at its own frame rate, not the
display's: a 10 fps clip in an app drawn at 60 fps paints 10 times a
second. Two `Video`s with one `src` share one decode, so a clip carried
through a route change keeps its place. A clip scrolled out of view
stops decoding and resumes where it stopped when it comes back.

It keeps playing when the reader asks for reduced motion, because a
clip frozen on its first frame looks like a clip that failed to load.
Pass `autoplay={false}` when you want it still, and give the reader a
way to start it.

## Keyboard, focus and screen readers

- **A bare `Video`** is not a tab stop and binds no keys. With `alt` it
  is an `image` named by `alt`; without it, it is not in the semantics
  tree at all, which suits a background loop.
- **A `Video` with controls** is a `group` named by `alt`. It holds a
  `toolbar` named "Video controls", and each control in it is an
  ordinary `button` or `slider`, reached with `Tab`. The play button's
  name is its action, "Play" or "Pause".
- Nothing announces that a clip started, ended or failed. When that
  matters, say it in text beside the clip.

## At a small width

The clip takes the size its layout gives it, and `objectFit` decides
what is cropped. The scrubber runs the full width of the bar, so it
stays usable on a narrow clip; at about 200 px wide, turn `time` off to
give the buttons room.

## When to use something else

- A still picture: [Image](/components/image).
- A clip that someone chooses to watch, with captions and a bar that
  stays up: [VideoPlayer](/components/video-player). It does not
  autoplay.
- Waiting for content to load: [Skeleton](/components/skeleton) or
  [Spinner](/components/spinner), not a looping clip.

## Next

[VideoPlayer](/components/video-player) adds captions to this. To
decode real files, play sound or stream a long clip in pieces, read
[Video on a canvas](/media/video).
