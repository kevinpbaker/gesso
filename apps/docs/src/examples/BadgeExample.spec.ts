import { describe, expect, it } from 'vitest';

import { Badge } from 'gesso-components';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SupportInbox } from './BadgeExample';

const mount = () => renderTest(createComponent(SupportInbox, {}), { width: 340, height: 420 });

/**
 * The Badge page claims: a live badge is a polite status named by
 * `name`, and follows its count; a plain badge declares nothing and is
 * read as the text inside it; a dot carries its meaning in `name`; a
 * count past `max` draws "99+"; and a badge takes no press.
 */
describe('the docs badge example', () => {
  it('announces the open count as a polite status with a name', () => {
    const ui = mount();
    const record = ui.getSemantics(ui.getByRole('status'));

    expect(record.live).toBe('polite');
    expect(record.label).toBe('4 open conversations');
  });

  it('follows the count as conversations are resolved', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Resolve' })[0]);
    ui.frame();

    expect(ui.getSemantics(ui.getByRole('status')).label).toBe('3 open conversations');
    expect(ui.getAllByRole('button', { name: 'Resolve' })).toHaveLength(6);
  });

  it('leaves a plain badge undeclared, read as its text', () => {
    const ui = mount();

    // Only the live count and the named dot declare a role.
    expect(ui.getAllByRole('status')).toHaveLength(1);
    expect(ui.getAllByRole('image')).toHaveLength(1);
    expect(ui.getAllByText('Waiting').length).toBeGreaterThan(0);
  });

  it('names the dot, which has no text of its own', () => {
    const ui = mount();

    expect(ui.getByRole('image', { name: 'Reply not sent' })).toHaveSemantics({
      role: 'image',
      name: 'Reply not sent'
    });
  });

  it('draws a count past max as max and a plus, and takes no press', () => {
    const ui = renderTest(createComponent(Badge, { count: 1284, max: 99 }), { width: 200, height: 40 });

    expect(ui.getByText('99+')).toBeDefined();
    expect(ui.getByText('99+').parent?.properties.get('hitTestable')).toBe(false);
  });
});
