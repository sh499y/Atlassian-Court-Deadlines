// Opens the Rovo chat with our own "Court Deadlines" agent and a pre-filled
// question, so users do not have to pick the agent by hand. On sites without
// Rovo, rovoAvailable() is false and the buttons are not shown.
import { rovo } from '@forge/bridge';

const AGENT = { type: 'forge', agentName: 'Court Deadlines', agentKey: 'deadlines-agent' };

export async function rovoAvailable() {
  try {
    return Boolean(await rovo.isEnabled());
  } catch {
    return false;
  }
}

export function askAgent(prompt) {
  return rovo.open({ ...AGENT, prompt }).catch((e) => console.error('Could not open Rovo', e));
}
