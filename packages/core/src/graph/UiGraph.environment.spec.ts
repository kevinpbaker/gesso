import { describe, expect, it, vi } from 'vitest';

import { UiGraph } from './UiGraph';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { Box, Text } from '../composition/UiComponents';
import { UiNode } from './UiNode';
import { UiNodeType } from './UiNodeType';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import { darkTheme, lightTheme, themesEqual, type UiTheme } from '../environment/UiTheme';
import { defaultTextStyle } from '../properties/UiTextStyle';
import { UiBasicColors } from '../properties/UiColor';
import { DirtyFlags } from './DirtyFlags';

describe('UiGraph environment propagation', () => {
  it('builds a default environment for the root', () => {
    const graph = new UiGraph();
    expect(graph.root.environment).not.toBeNull();
    expect(graph.root.environment!.get(UiEnvironmentKeys.theme)).toBe(lightTheme);
    expect(graph.root.environment!.get(UiEnvironmentKeys.textStyle)).toBe(defaultTextStyle);
    expect(graph.root.environment!.get(UiEnvironmentKeys.contentColor)).toEqual(UiBasicColors.black);
  });

  it('builds a child environment that inherits from the parent', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    parent.setProperty('textStyle', {
      ...defaultTextStyle,
      fontSize: 24
    });
    graph.appendChild(graph.root, parent);
    const child = graph.createNode('child', UiNodeType.Text);
    graph.appendChild(parent, child);

    parent.environment = graph.buildNodeEnvironment(parent);
    child.environment = graph.buildNodeEnvironment(child);

    expect(child.environment!.get(UiEnvironmentKeys.textStyle).fontSize).toBe(24);
  });

  it('turns a theme given under one that says how, and leaves one under any other', () => {
    const graph = new UiGraph();
    const frame = graph.createNode('frame', UiNodeType.Box);
    const inner = graph.createNode('inner', UiNodeType.Box);
    graph.appendChild(graph.root, frame);
    graph.appendChild(frame, inner);
    const own = { ...lightTheme, density: 'compact' as const };
    inner.setProperty('theme', own);
    const themeIn = (theme: UiTheme) => {
      frame.setProperty('theme', theme);
      frame.environment = graph.buildNodeEnvironment(frame);
      return graph.buildNodeEnvironment(inner).get(UiEnvironmentKeys.theme);
    };
    expect(themeIn(lightTheme)).toBe(own);
    const below = (theme: UiTheme) => ({ ...theme, colors: darkTheme.colors });
    expect(themeIn({ ...lightTheme, below })).toEqual({ ...own, colors: darkTheme.colors });
    expect(themesEqual({ ...lightTheme, below }, lightTheme)).toBe(false);
  });

  it('detects environment changes', () => {
    const graph = new UiGraph();
    const node = graph.createNode('node', UiNodeType.Box);
    graph.appendChild(graph.root, node);
    const envA = graph.buildNodeEnvironment(node);
    node.environment = envA;
    const envB = envA.set(UiEnvironmentKeys.contentColor, UiBasicColors.red);
    expect(graph.setNodeEnvironment(node, envB)).toBe(true);
    expect(graph.setNodeEnvironment(node, envB)).toBe(false);
  });

  it('propagates environment changes to descendants', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    const child = graph.createNode('child', UiNodeType.Text);
    const grandchild = graph.createNode('grandchild', UiNodeType.Text);
    graph.appendChild(graph.root, parent);
    graph.appendChild(parent, child);
    graph.appendChild(child, grandchild);

    parent.environment = graph.buildNodeEnvironment(parent);
    child.environment = graph.buildNodeEnvironment(child);
    grandchild.environment = graph.buildNodeEnvironment(grandchild);

    parent.setProperty('theme', lightTheme);
    graph.propagateEnvironment(parent);

    expect(parent.isDirty()).toBe(true);
    expect(child.isDirty()).toBe(true);
    expect(grandchild.isDirty()).toBe(true);
  });

  it('processes environment dirty flags without losing other dirty flags', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    const child = graph.createNode('child', UiNodeType.Text);
    graph.appendChild(graph.root, parent);
    graph.appendChild(parent, child);

    parent.environment = graph.buildNodeEnvironment(parent);
    child.environment = graph.buildNodeEnvironment(child);

    graph.markDirty(parent, DirtyFlags.Environment | DirtyFlags.Layout);
    graph.markDirty(child, DirtyFlags.Paint);

    graph.processEnvironmentDirty();

    expect(parent.dirtyFlags & DirtyFlags.Environment).toBe(0);
    expect(parent.dirtyFlags & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
    expect(child.dirtyFlags & DirtyFlags.Paint).toBe(DirtyFlags.Paint);
  });

  it('does not mark descendants dirty when the environment is unchanged', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    const child = graph.createNode('child', UiNodeType.Text);
    graph.appendChild(graph.root, parent);
    graph.appendChild(parent, child);

    parent.environment = graph.buildNodeEnvironment(parent);
    child.environment = graph.buildNodeEnvironment(child);
    graph.clearDirty(parent);
    graph.clearDirty(child);

    graph.propagateEnvironment(parent);

    expect(parent.isDirty()).toBe(false);
    expect(child.isDirty()).toBe(false);
  });

  describe('a theme changed over a subtree', () => {
    /** A provider over a plain label and one that names a type role, settled under the light theme. */
    function themed() {
      const graph = new UiGraph();
      const provider = graph.createNode('provider', UiNodeType.Box);
      provider.setProperty('theme', lightTheme);
      graph.appendChild(graph.root, provider);
      const plain = graph.createNode('plain', UiNodeType.Text);
      const role = graph.createNode('role', UiNodeType.Text);
      role.setProperty('textStyle', 'title');
      graph.appendChild(provider, plain);
      graph.appendChild(provider, role);
      graph.propagateEnvironment(provider);
      for (const node of [provider, plain, role]) node.dirtyFlags = DirtyFlags.None;
      return { graph, provider, plain, role };
    }

    it('repaints it and lays nothing out when only colours, radii and shadows differ', () => {
      const { graph, provider, plain, role } = themed();
      provider.setProperty('theme', { ...darkTheme, typography: lightTheme.typography });
      provider.dirtyFlags = DirtyFlags.None;
      graph.propagateEnvironment(provider);
      for (const node of [provider, plain, role]) {
        expect(node.dirtyFlags, node.id).toBe(DirtyFlags.Paint);
      }
    });

    it('resolves a role a theme did not have once the new theme brings it', () => {
      const { graph, provider } = themed();
      const label = graph.createNode('label', UiNodeType.Text);
      label.setProperty('textStyle', 'productTitle');
      graph.appendChild(provider, label);
      graph.propagateEnvironment(provider);
      // Under a theme with no such role, the label keeps the type it inherits.
      expect(label.environment!.get(UiEnvironmentKeys.textStyle).fontSize).toBe(
        UiEnvironmentKeys.textStyle.defaultValue.fontSize
      );
      const productTitle = { ...lightTheme.typography.title, fontSize: 31 };
      provider.setProperty('theme', { ...lightTheme, typography: { ...lightTheme.typography, productTitle } });
      graph.propagateEnvironment(provider);
      expect(label.environment!.get(UiEnvironmentKeys.textStyle).fontSize).toBe(31);
      expect(label.dirtyFlags & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
    });

    it('still lays out the text whose role the new theme sets in another size', () => {
      const { graph, provider, plain, role } = themed();
      const title = { ...lightTheme.typography.title, fontSize: lightTheme.typography.title.fontSize + 8 };
      provider.setProperty('theme', { ...lightTheme, typography: { ...lightTheme.typography, title } });
      provider.dirtyFlags = DirtyFlags.None;
      graph.propagateEnvironment(provider);
      expect(role.dirtyFlags & DirtyFlags.Layout).toBe(DirtyFlags.Layout);
      expect(plain.dirtyFlags).toBe(DirtyFlags.Paint);
    });
  });

  it('builds a mounted tree its environments about once each, however deep it is', () => {
    const graph = new UiGraph();
    const build = vi.spyOn(graph, 'buildNodeEnvironment');
    const builder = new UiGraphBuilder(graph);
    let tree = Text({ text: 'leaf' });
    for (let depth = 0; depth < 60; depth++) {
      tree = Box({ theme: depth === 30 ? darkTheme : undefined }, tree);
    }
    let leaf = builder.build(tree);
    while (leaf.firstChild !== null) leaf = leaf.firstChild;
    expect(leaf.environment!.get(UiEnvironmentKeys.theme)).toBe(darkTheme);
    // Walked again at each level above, this was 1,900.
    expect(build.mock.calls.length).toBeLessThan(61 * 4);
  });

  it('gives a subtree moved within the tree the environment of its new place, nested nodes too', () => {
    const graph = new UiGraph();
    const [light, dark, box, text] = (['light', 'dark', 'box', 'text'] as const).map(id =>
      graph.createNode(id, id === 'text' ? UiNodeType.Text : UiNodeType.Box)
    );
    light.setProperty('theme', lightTheme);
    dark.setProperty('theme', darkTheme);
    graph.appendChild(graph.root, light);
    graph.appendChild(graph.root, dark);
    graph.appendChild(light, box);
    graph.appendChild(box, text);
    expect(text.environment!.get(UiEnvironmentKeys.theme)).toBe(lightTheme);
    graph.detachNode(box);
    graph.appendChild(dark, box);
    expect(text.environment!.get(UiEnvironmentKeys.theme)).toBe(darkTheme);
  });

  it('looks for a provider under every property the environment is built from', () => {
    // A node that provides nothing is handed its parent's environment on
    // sight, by a list of names. A property read while building one and
    // missing from that list would be ignored on a node that sets only it.
    const graph = new UiGraph();
    const reads = (name: string, value: unknown): Set<string> => {
      const node = new UiNode(`reads-${name}`, UiNodeType.Box);
      node.setProperty(name, value);
      const get = vi.spyOn(node, 'getProperty');
      graph.buildNodeEnvironment(node, graph.root);
      return new Set(get.mock.calls.map(([property]) => property as string));
    };
    const all = reads('provide', []);
    expect(all.size).toBeGreaterThan(20);
    for (const name of all) {
      expect(reads(name, undefined).size, name).toBeGreaterThan(0);
    }
    expect(reads('backgroundColor', '#000000').size).toBe(0);
  });

  it('keeps the same environment instance when nothing changed', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    const child = graph.createNode('child', UiNodeType.Text);
    graph.appendChild(graph.root, parent);
    graph.appendChild(parent, child);
    parent.setProperty('theme', lightTheme);
    graph.propagateEnvironment(parent);

    const parentEnvironment = parent.environment;
    const childEnvironment = child.environment;

    graph.propagateEnvironment(parent);

    // Identity has to survive a propagation that changed nothing:
    // environments are immutable snapshots, and consumers are entitled
    // to treat a stable instance as a stable value.
    expect(parent.environment).toBe(parentEnvironment);
    expect(child.environment).toBe(childEnvironment);
  });

  it('replaces the environment instance when a provider value changes', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    graph.appendChild(graph.root, parent);
    parent.setProperty('theme', lightTheme);
    graph.propagateEnvironment(parent);
    const before = parent.environment;

    parent.setProperty('theme', {
      ...lightTheme,
      colors: { ...lightTheme.colors, background: { r: 0, g: 0, b: 0, a: 1 } }
    });
    graph.propagateEnvironment(parent);

    expect(parent.environment).not.toBe(before);
    expect(parent.isDirty()).toBe(true);
  });

  it('rebuilds nested dirty providers in one walk from the topmost', () => {
    // A mock mounting on a board marks each of its nested providers; each
    // rebuilt the whole mock again, five walks of four thousand nodes.
    const graph = new UiGraph();
    const outer = graph.createNode('outer', UiNodeType.Box);
    const middle = graph.createNode('middle', UiNodeType.Box);
    const inner = graph.createNode('inner', UiNodeType.Box);
    const leaf = graph.createNode('leaf', UiNodeType.Text);
    graph.appendChild(graph.root, outer);
    graph.appendChild(outer, middle);
    graph.appendChild(middle, inner);
    graph.appendChild(inner, leaf);
    graph.propagateEnvironment(graph.root);
    for (const node of [graph.root, outer, middle, inner, leaf]) {
      graph.clearDirty(node);
    }

    outer.setProperty('textStyle', { ...defaultTextStyle, fontSize: 20 });
    inner.setProperty('textStyle', { ...defaultTextStyle, fontSize: 30 });
    graph.markDirty(inner, DirtyFlags.Environment);
    graph.markDirty(outer, DirtyFlags.Environment);
    const built = vi.spyOn(graph, 'buildNodeEnvironment');
    graph.processEnvironmentDirty();

    expect(built.mock.calls.map(([node]) => node.id)).toEqual(['outer', 'middle', 'inner', 'leaf']);
    expect(middle.environment!.get(UiEnvironmentKeys.textStyle).fontSize).toBe(20);
    expect(leaf.environment!.get(UiEnvironmentKeys.textStyle).fontSize).toBe(30);
    expect(inner.dirtyFlags & DirtyFlags.Environment).toBe(0);
    expect(leaf.isDirty()).toBe(true);
  });

  it('does not arm another frame while processing environment dirt', () => {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    const child = graph.createNode('child', UiNodeType.Text);
    graph.appendChild(graph.root, parent);
    graph.appendChild(parent, child);
    graph.propagateEnvironment(graph.root);
    graph.clearDirty(parent);
    graph.clearDirty(child);

    parent.setProperty('theme', lightTheme);
    graph.markDirty(parent, DirtyFlags.Environment);

    // The phase runs from inside the frame that is about to collect,
    // so the nodes it dirties belong to that frame already.
    let notifications = 0;
    graph.setDirtyListener(() => {
      notifications++;
    });
    graph.processEnvironmentDirty();

    expect(notifications).toBe(0);
    expect(child.isDirty()).toBe(true);
  });

  it('gives a subtree attached later the environment of the tree it joins', () => {
    const graph = new UiGraph();
    const provider = graph.createNode('provider', UiNodeType.Box);
    provider.setProperty('theme', darkTheme);
    graph.appendChild(graph.root, provider);
    graph.propagateEnvironment(graph.root);

    // A row a lazy list mounts as it scrolls, a keyed list's new item:
    // built and attached long after the root's environment was built.
    // Without inheriting at attach it kept `environment === null` and
    // resolved its palette names against the *default* theme, so a
    // chosen row in a dark table came out in the light theme's blue.
    const row = graph.createNode('row', UiNodeType.Box);
    const cell = graph.createNode('cell', UiNodeType.Text);
    graph.appendChild(row, cell);
    graph.appendChild(provider, row);

    expect(row.environment!.get(UiEnvironmentKeys.theme)).toBe(darkTheme);
    expect(cell.environment!.get(UiEnvironmentKeys.theme)).toBe(darkTheme);
  });

  it('re-resolves a node moved under a different provider', () => {
    const graph = new UiGraph();
    const light = graph.createNode('light', UiNodeType.Box);
    const dark = graph.createNode('dark', UiNodeType.Box);
    dark.setProperty('theme', darkTheme);
    graph.appendChild(graph.root, light);
    graph.appendChild(graph.root, dark);
    const node = graph.createNode('node', UiNodeType.Box);
    graph.appendChild(light, node);
    graph.propagateEnvironment(graph.root);
    graph.clearDirty(node);

    graph.detachNode(node);
    graph.appendChild(dark, node);

    expect(node.environment!.get(UiEnvironmentKeys.theme)).toBe(darkTheme);
    // It already existed and now paints differently, so it is dirty.
    expect(node.isDirty()).toBe(true);
  });

  it('keeps the reading direction through a text that names a type role', () => {
    // A container that reads right to left, and a label in it that asks
    // for the theme's `bodySmall`. The role is a size and a weight, not
    // a reading direction, as `font` in CSS does not reset `direction`;
    // looked up whole, it put the label back to left to right inside a
    // control that had mirrored around it.
    const graph = new UiGraph();
    const box = graph.createNode('box', UiNodeType.Box);
    box.setProperty('textDirection', 'rtl');
    graph.appendChild(graph.root, box);
    const label = graph.createNode('label', UiNodeType.Text);
    label.setProperty('textStyle', 'bodySmall');
    graph.appendChild(box, label);
    box.environment = graph.buildNodeEnvironment(box);
    label.environment = graph.buildNodeEnvironment(label);

    const style = label.environment!.get(UiEnvironmentKeys.textStyle);
    expect(style.fontSize).toBe(lightTheme.typography.bodySmall.fontSize);
    expect(style.textDirection).toBe('rtl');

    // A direction the node sets itself still wins over the one it reads in.
    label.setProperty('textDirection', 'ltr');
    label.environment = graph.buildNodeEnvironment(label);
    expect(label.environment!.get(UiEnvironmentKeys.textStyle).textDirection).toBe('ltr');
  });

  it('still mirrors every role of a theme that reads right to left', () => {
    const typography = Object.fromEntries(
      Object.entries(lightTheme.typography).map(([role, style]) => [role, { ...style, textDirection: 'rtl' }])
    ) as unknown as typeof lightTheme.typography;
    const graph = new UiGraph();
    const box = graph.createNode('box', UiNodeType.Box);
    box.setProperty('theme', { ...lightTheme, typography });
    box.setProperty('textStyle', 'body');
    graph.appendChild(graph.root, box);
    const label = graph.createNode('label', UiNodeType.Text);
    label.setProperty('textStyle', 'title');
    graph.appendChild(box, label);
    box.environment = graph.buildNodeEnvironment(box);
    label.environment = graph.buildNodeEnvironment(label);
    expect(label.environment!.get(UiEnvironmentKeys.textStyle).textDirection).toBe('rtl');
  });
});
