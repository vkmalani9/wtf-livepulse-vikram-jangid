import { capacityBreach } from './rules/capacityBreach.js';
import { revenueDrop } from './rules/revenueDrop.js';
import { zeroCheckins } from './rules/zeroCheckins.js';

/**
 * Registered rules. Adding an anomaly type means adding a rule module here; the engine, the
 * detector job and the API need no changes.
 *
 * @type {readonly import('./types.js').AnomalyRule[]}
 */
export const ANOMALY_RULES = Object.freeze([zeroCheckins, capacityBreach, revenueDrop]);

/**
 * Decides which anomalies to raise and which to resolve. Pure: no I/O and no clock reads, so
 * every outcome is reproducible in unit tests.
 *
 * At most one unresolved anomaly exists per gym and type. While one is open (including a
 * dismissed warning) the rule is only asked whether it has cleared, never whether to raise it
 * again.
 *
 * @param {readonly import('./types.js').GymSnapshot[]} snapshots
 * @param {readonly import('./types.js').OpenAnomaly[]} openAnomalies
 * @param {import('./types.js').RuleContext} context
 * @param {readonly import('./types.js').AnomalyRule[]} [rules]
 * @returns {import('./types.js').Evaluation}
 */
export function evaluateAnomalies(snapshots, openAnomalies, context, rules = ANOMALY_RULES) {
  const openByKey = new Map(
    openAnomalies.map((anomaly) => [`${anomaly.gymId}:${anomaly.type}`, anomaly]),
  );
  /** @type {import('./types.js').Evaluation} */
  const evaluation = { toCreate: [], toResolve: [] };

  for (const snapshot of snapshots) {
    for (const rule of rules) {
      const open = openByKey.get(`${snapshot.gymId}:${rule.type}`);
      if (open) {
        if (rule.shouldResolve(snapshot, open, context)) {
          evaluation.toResolve.push(open);
        }
        continue;
      }
      const message = rule.detect(snapshot, context);
      if (message) {
        evaluation.toCreate.push({
          gymId: snapshot.gymId,
          type: rule.type,
          severity: rule.severity,
          message,
        });
      }
    }
  }
  return evaluation;
}
