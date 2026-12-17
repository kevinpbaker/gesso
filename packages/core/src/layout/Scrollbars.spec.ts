import { describe, expect, it } from 'vitest';

import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import { LayoutEngine } from './LayoutEngine';
import { Constraints } from './LayoutTypes';
import { scrollbarThumbs, scrollbarZoneAt } from './Scrollbars';
import { CharacterCountTextMeasurer } from './TextMeasurer';

describe('scrollbarThumbs', () => {
  function scrolled(scrollbars?: 'auto' | 'none') {
    const graph = new UiGraph();
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    const root = graph.createNode('app', UiNodeType.Column);
    const scroll = graph.createNode('scroll', UiNodeType.ScrollView);
    scroll.setProperty('height', 100);
    if (scrollbars !== undefined) scroll.setProperty('scrollbars', scrollbars);
    const tall = graph.createNode('tall', UiNodeType.Box);
    tall.setProperty('height', 400);
    tall.setProperty('flexShrink', 0);
    graph.appendChild(root, scroll);
    graph.appendChild(scroll, tall);
    engine.layout(root, Constraints.tight(200, 300));
    return scrollbarThumbs(engine.recordFor(scroll)!);
  }

  it('gives a container whose content overflows a thumb', () => {
    expect(scrolled().vertical).not.toBeNull();
  });

  it('gives none to one set to show no scrollbars, so none is drawn or grabbed', () => {
    expect(scrolled('none')).toEqual({ vertical: null, horizontal: null });
  });

  /** A container 100 square at 0, 0, its content that much wider than it. */
  function wider(by: number) {
    const graph = new UiGraph();
    const engine = new LayoutEngine(new CharacterCountTextMeasurer());
    const root = graph.createNode('app', UiNodeType.Column);
    const scroll = graph.createNode('scroll', UiNodeType.Column);
    scroll.setProperty('width', 100);
    scroll.setProperty('height', 100);
    scroll.setProperty('overflow', 'auto');
    const content = graph.createNode('content', UiNodeType.Box);
    content.setProperty('width', 100 + by);
    content.setProperty('height', 40);
    content.setProperty('flexShrink', 0);
    graph.appendChild(root, scroll);
    graph.appendChild(scroll, content);
    engine.layout(root, Constraints.tight(200, 300));
    return engine.recordFor(scroll)!;
  }

  it('gives none for content a rounding error wider than its container', () => {
    // A dialog centred at a fraction of a pixel had content 1.1e-13
    // wider than itself, and drew a bar the length of it on hover.
    const rec = wider(1e-12);
    expect(rec.contentWidth).toBeGreaterThan(rec.width);
    expect(scrollbarThumbs(rec).horizontal).toBeNull();
    expect(scrollbarZoneAt(rec, 50, 95)).toBeNull();
  });

  it('gives one for content a pixel wider', () => {
    const rec = wider(1);
    expect(scrollbarThumbs(rec).horizontal).not.toBeNull();
    expect(scrollbarZoneAt(rec, 50, 95)).toBe('x');
  });
});
