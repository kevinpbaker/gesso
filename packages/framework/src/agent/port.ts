import type { AgentPortRequest, AgentPortResponse } from './remote';

/**
 * What a render worker keeps of the agent port before any agent asks:
 * the key it compares each handshake with, and how to say that the rest
 * did not load (`app/worker/agentTools`).
 *
 * In a module of its own because a bundler places whole modules:
 * imported from `remote.ts`, the key brought the surfaces and their
 * validator into every render worker.
 */

/** The port key a thread answers with its agent surface. */
export const AGENT_PORT = 'gesso:agent';

/**
 * Answers every request on a port with one error: for a thread whose
 * agent code did not load, so an agent hears why rather than waits.
 */
export function refuseAgentPort(port: Pick<MessagePort, 'postMessage' | 'onmessage'>, error: string): void {
  port.onmessage = event => {
    port.postMessage({ id: (event.data as AgentPortRequest).id, error } satisfies AgentPortResponse);
  };
}
