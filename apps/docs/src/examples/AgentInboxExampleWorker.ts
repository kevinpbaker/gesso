import { createComponent, renderRoot } from 'gesso-framework';
import { agentSurface } from 'gesso-framework/agent';

import { exampleRoot } from './ExampleRoot';
import { Support, SupportInbox, supportSource } from './AgentInboxExample';

// #region surface
/**
 * The render worker behind `<LiveExample id="agentinbox" />`.
 *
 * One source, registered twice: as the channel the screen replicates,
 * and as the agent surface the assistant calls. An application hands
 * the same `{ token, source }` to `serveChannels` and to `agentSurface`.
 */
const support = { token: Support, source: supportSource() };
const surface = agentSurface([support]);

renderRoot(exampleRoot(createComponent(SupportInbox, { agent: { surface } }))).useChannel(Support, {
  source: support.source
});
// #endregion surface
