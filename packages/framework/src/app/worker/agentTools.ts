/**
 * What a render worker needs to answer an agent, as one module to load
 * when an agent connects (`RenderWorkerApp.serveAgent`).
 *
 * One module rather than an `import()` of each, so it loads whole or
 * fails whole: no agent meets an application that has its screen tools
 * and not the one that draws a frame.
 */
export { errorNote, serveApplicationAgent } from '../../agent/app';
export { renderModule } from '../../agent/render';
