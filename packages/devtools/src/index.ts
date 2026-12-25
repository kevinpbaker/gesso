/**
 * `gesso-devtools` — what a Gesso application will not tell you by
 * itself.
 *
 * A canvas application hides its failures twice over: there is no DOM
 * to inspect, and the UI runs in a worker whose console a developer has
 * to know to go and select. The first thing in this package is
 * therefore the error overlay — the worker's exceptions, source-mapped,
 * drawn over the application that was running when they were thrown.
 *
 * Five tools in the page: the overlay, the node inspector, the frame
 * profiler, the store action log, and the proof strip — a main-thread
 * readout that a stranger can believe, with a button that blocks the
 * main thread to show the application carrying on without it. And one outside it: the devtools
 * panel, which shows the tree, a node's report, the workers' consoles,
 * the profiler and the action log through a port, so it can be a
 * browser extension's panel or a pane beside the application.
 * `mountDevtools(app)` puts that panel in the application's own page,
 * behind a button and a key, which is what the Vite plugin does in a dev
 * server; `connectDevtools(app)` is what a page does to be found by one
 * outside it.
 *
 * Two of them answer "why did that change" rather than "what is there"
 *: `tapRenderWorker` puts the action log
 * in the render worker, where the ports are in the worker
 * configuration, and gives every command the input that caused it; and
 * `createNodePicker` lets a click on the canvas pin a node in the
 * panel instead of reaching the application.
 */
export { ErrorOverlay, mountErrorOverlay, type ErrorOrigin, type ErrorOverlayOptions } from './ErrorOverlay';
export {
  createActionLog,
  forwardNewEntries,
  type ActionCause,
  type ActionEntry,
  type ActionLog,
  type ActionLogOptions,
  type ActionLogToken,
  type ChannelErrorEntry,
  type CommandEntry,
  type FrameEntry,
  type PatchEntry
} from './ActionLog';
export {
  actionGlyph,
  describeActionEntry,
  mountActionLogPanel,
  type ActionLogPanel,
  type ActionLogPanelOptions
} from './ActionLogPanel';
export {
  inputLabel,
  tapRenderWorker,
  type RenderWorkerHost,
  type RenderWorkerTap,
  type RenderWorkerTapOptions
} from './RenderWorkerTap';
export { createNodePicker, type DevtoolsPicker, type NodePickerOptions } from './NodePicker';
export { NODE_REPORT_STYLES, renderNodeReport, type NodeReportViewOptions } from './NodeReportView';
export { mountDevtools, type Devtools, type DevtoolsCorner, type DevtoolsOptions, type DevtoolsSide } from './Devtools';
export {
  connectDevtools,
  getDevtoolsHook,
  HOOK_PROPERTY,
  type ConnectDevtoolsOptions,
  type DevtoolsApp,
  type DevtoolsHook,
  type HookHost
} from './DevtoolsHook';
export {
  createDirectPorts,
  ENVELOPE_SOURCE,
  isEnvelope,
  windowPagePort,
  windowPanelPort,
  type DevtoolsAppInfo,
  type DevtoolsPort,
  type Envelope,
  type PageMessage,
  type PagePort,
  type PanelMessage,
  type PanelPort,
  type WindowLike
} from './PanelProtocol';
export {
  mountDevtoolsPanel,
  type DevtoolsPanel,
  type DevtoolsPanelButton,
  type DevtoolsPanelOptions,
  type DevtoolsPanelTab,
  type DevtoolsPanelTheme
} from './DevtoolsPanel';
export { idsToDepth, pathTo, rowLabel, treeRows, type TreeRow } from './TreeRows';
export { mountNodeInspector, type NodeInspector, type NodeInspectorOptions } from './NodeInspector';
export {
  mountFrameProfiler,
  summarize,
  type FrameProfiler,
  type FrameProfilerOptions,
  type FrameSample,
  type FrameSummary
} from './FrameProfiler';
export { codeFrame, type CodeFrame, type CodeFrameLine } from './codeFrame';
export {
  formatFrame,
  mapStack,
  parseStack,
  primaryFrame,
  shortenPath,
  type StackFrame,
  type StackLocation
} from './stackTrace';
export {
  decodeMappings,
  parseSourceMappingUrl,
  SourceMapConsumer,
  SourceMapStore,
  type OriginalPosition,
  type SourceMapV3
} from './sourceMap';
export {
  PROOF_RECORDING,
  ProofRecording,
  proofPanel,
  type ProofBlock,
  type ProofFrame,
  type ProofHandle,
  type ProofPanelOptions,
  type ProofReadout
} from './ProofPanel';
