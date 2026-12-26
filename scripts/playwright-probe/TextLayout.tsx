import { percent, type UiChild } from 'gesso-core';

import { exampleRoot } from '../../apps/docs/src/examples/ExampleRoot.tsx';
import { PARAGRAPHS } from './paragraphs.ts';

/** The paragraphs of `paragraphs.ts`, one under another, for `textlayout.pw.ts` to hold beside the browser's own. */
export const textLayout: UiChild = exampleRoot(
  <column width={percent(100)} height={percent(100)}>
    {PARAGRAPHS.map(({ text, width, height, tabSize, hyphens, textAlign }) => (
      <text
        text={text}
        width={width}
        height={height}
        flexShrink={0}
        fontFamily="sans-serif"
        fontSize={16}
        lineHeight={24}
        letterSpacing={0}
        color="#000000"
        tabSize={tabSize}
        hyphens={hyphens}
        textAlign={textAlign}
      />
    ))}
  </column>
);
