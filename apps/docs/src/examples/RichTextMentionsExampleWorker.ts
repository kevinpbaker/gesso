import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { SupportNote } from './RichTextMentionsExample';

/** The render worker behind `<LiveExample id="richtextmentions" />`. */
renderRoot(exampleRoot(createComponent(SupportNote, {})));
