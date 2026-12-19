/**
 * `gesso-sync` and Yjs, for the collaboration example.
 *
 * The docs site does not list either as a dependency, so this module
 * reaches the workspace package's source. Yjs must be loaded once, and
 * the dev server bundles the copy that package imports, so the Yjs
 * classes are taken from a document that package made rather than
 * imported a second time. An application imports both by name instead:
 *
 *   import { createRoom } from 'gesso-sync';
 *   import * as Y from 'yjs';
 */
import type { Doc as YjsDoc, Map as YjsMap } from '../../../../packages/sync/node_modules/yjs';
import { createMemoryRelay } from '../../../../packages/sync/src/index.ts';

export * from '../../../../packages/sync/src/index.ts';

const probe = createMemoryRelay();
const probeDoc = probe.doc('probe');

export const Doc = probeDoc.constructor as typeof YjsDoc;
export const YMap = probeDoc.getMap('probe').constructor as typeof YjsMap;
export type YMap<T> = YjsMap<T>;

probe.destroy();
