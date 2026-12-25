import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { describeChannel } from '../channel/ChannelSchema';
import { defineChannel } from '../channel/ChannelToken';
import { serve } from '../channel/serveChannels';
import { agentSurface } from './AgentSurface';
import { briefSchema, firstSentence, viewFieldsText } from './viewFields';

describe('firstSentence', () => {
  it('ends at the first full stop a capital, a bracket or a backtick follows, or at the end', () => {
    expect(firstSentence('The frames. Each has a width.')).toBe('The frames.');
    expect(firstSentence('Sizes such as 1.5 or `a.b`, e.g. phone. Then more.')).toBe(
      'Sizes such as 1.5 or `a.b`, e.g. phone.'
    );
    expect(firstSentence('What is picked?\n  `null` when nothing is.')).toBe('What is picked?');
    expect(firstSentence('  One line,\n with no stop ')).toBe('One line, with no stop');
  });
});

describe('a view tool’s outputSchema', () => {
  const Board = defineChannel('board', {
    view: { frames: [] as readonly { name: string }[], picked: null as string | null, rows: [] as readonly number[] },
    commands: {} as Record<string, never>
  });
  describeChannel(Board, {
    view: {
      type: 'object',
      properties: {
        frames: {
          type: 'array',
          description: 'The frame sizes. Each is a name and a size, narrowest first.',
          items: {
            type: 'object',
            properties: { name: { type: 'string', description: 'What it is called. As the designer wrote it.' } }
          }
        },
        picked: {
          anyOf: [{ type: 'string' }, { type: 'null' }],
          description: 'What is picked on the board. Null when nothing is.'
        },
        rows: { type: 'array', description: 'Kept from agents.' }
      },
      required: ['frames', 'picked', 'rows']
    },
    hidden: ['rows'],
    commands: {}
  });

  it('gives each field its type and first sentence, and what is inside a field its types alone', () => {
    const served = serve(Board, {
      view: {
        frames: new BehaviorSubject<readonly { name: string }[]>([]),
        picked: new BehaviorSubject<string | null>(null),
        rows: new BehaviorSubject<readonly number[]>([])
      },
      commands: {}
    });
    const [view] = agentSurface([served]).tools();
    expect(view!.outputSchema).toEqual({
      type: 'object',
      properties: {
        frames: {
          type: 'array',
          description: 'The frame sizes.',
          items: { type: 'object', properties: { name: { type: 'string' } } }
        },
        picked: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'What is picked on the board.' }
      },
      required: ['frames', 'picked']
    });
  });

  it('leaves the whole of each description to viewFieldsText, the hidden keys left out', () => {
    expect(viewFieldsText(Board)).toBe(
      [
        'frames: The frame sizes. Each is a name and a size, narrowest first.',
        '  frames[].name: What it is called. As the designer wrote it.',
        'picked: What is picked on the board. Null when nothing is.'
      ].join('\n')
    );
    expect(viewFieldsText(defineChannel('bare', { view: {}, commands: {} }))).toBeUndefined();
  });

  it('keeps the types of what is inside a field, in lists, maps, options and definitions, and changes a schema with no prose not at all', () => {
    const plain = { type: 'object', properties: { a: { type: 'number' } } };
    expect(briefSchema(plain)).toEqual(plain);
    expect(
      briefSchema({
        description: 'The view. Long.',
        $defs: { row: { type: 'object', description: 'A row. Long.' } },
        properties: {
          byId: {
            type: 'object',
            description: 'By id. Long.',
            additionalProperties: { type: 'string', description: 'A value.' }
          },
          either: { oneOf: [{ type: 'string', description: 'One.' }, { type: 'null' }] }
        }
      })
    ).toEqual({
      description: 'The view.',
      $defs: { row: { type: 'object' } },
      properties: {
        byId: { type: 'object', description: 'By id.', additionalProperties: { type: 'string' } },
        either: { oneOf: [{ type: 'string' }, { type: 'null' }] }
      }
    });
  });
});
