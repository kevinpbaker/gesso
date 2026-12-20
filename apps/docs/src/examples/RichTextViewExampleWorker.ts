import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ConversationNotes } from './RichTextViewExample';

/** The render worker behind `<LiveExample id="richtextview" />`. */
renderRoot(exampleRoot(createComponent(ConversationNotes, {})));
