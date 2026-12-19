import { parseWebVtt, percent, type UiChild } from 'gesso-core';
import { VideoPlayer } from 'gesso-components';

export { ClipResolver } from './VideoExample';

// #region captions
/**
 * The class recording's caption track, as the text of a `.vtt` file.
 * Written out here because this page fetches nothing; an app fetches
 * the file and hands its text to `parseWebVtt`.
 */
const TRACK = parseWebVtt(`WEBVTT

00:00.000 --> 00:00.800
Hold the bowl by its foot.

00:00.800 --> 00:01.600
Dip it in one smooth motion,

00:01.600 --> 00:02.400
then turn it as you lift it out.
`).cues;
// #endregion captions

// #region player
/** A recording from the studio's glazing class, with captions. */
export function ClassRecording(): UiChild {
  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <VideoPlayer
        src="glazing-class.mp4"
        alt="Glazing class: dipping a bowl"
        captions={TRACK}
        borderRadius={8}
        width={percent(100)}
        maxWidth={480}
        height={240}
      />
    </column>
  );
}
// #endregion player
