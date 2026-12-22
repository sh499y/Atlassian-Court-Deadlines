// Daily scheduled trigger (F8): runs the escalation check as the app.
import { runEscalation } from '../service.js';

export async function runDailyEscalation() {
  await runEscalation('app');
  // Scheduled triggers expect a quick response; the work above is already done.
  return { statusCode: 204 };
}
