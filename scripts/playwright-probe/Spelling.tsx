import { percent, type UiChild } from 'gesso-core';

/**
 * Fields for `check-spelling-marks.ts`: black text on white, each line
 * 24px tall, and a caret nobody sees, so that what is black in a picture
 * of them is words and what is red is the browser's marks. The title is
 * in a font only the worker has, which the page has to be given.
 */
export const spelling: UiChild = (
  <column width={percent(100)} height={percent(100)} backgroundColor="#ffffff">
    {[
      {
        label: 'Note',
        value: 'Thank you for the lovley bowl. It arived today, and we eat',
        multiline: true,
        height: 144
      },
      { label: 'Title', value: '', multiline: false, height: 24 },
      { label: 'Code', value: '', multiline: false, height: 24 }
    ].map(({ label, value, multiline, height }) => (
      <editabletext
        label={label}
        value={value}
        multiline={multiline}
        spellCheck={label !== 'Code'}
        lang="en-US"
        width={260}
        height={height}
        flexShrink={0}
        fontFamily={label === 'Title' ? 'Inter' : 'sans-serif'}
        fontSize={16}
        lineHeight={24}
        color="#000000"
        caretColor="#ffffff"
        selectionColor="#ffffff"
      />
    ))}
  </column>
);
