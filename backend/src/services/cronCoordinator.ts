import { checkDueCommitments } from './push.service';
import { runInitiativeEngine } from './assistant/assistantInitiative.service';
import { reconcilePendingAgentExecutionHistory } from './agentConversationTurn.service';
import { getEnvConfig } from '../config/env';
import { runTrialNotices } from './access.service';
import { runBudgetAlert } from '../admin/costs.service';
import { runPrivacyRetention } from './privacyRetention.service';

const env = getEnvConfig();
let hasScheduledJobs = false;
let hasAgentHistoryReconciler = false;
let isCheckingCommitments = false;
let isReconcilingAgentHistory = false;

function reconcileAgentHistory(): void {
    if (isReconcilingAgentHistory) {
        console.warn('[CronCoordinator] Agent history reconciliation skipped (previous run still in progress).');
        return;
    }
    isReconcilingAgentHistory = true;
    reconcilePendingAgentExecutionHistory()
        .then((summary) => {
            if (summary.scanned > 0) {
                console.info('[CronCoordinator] Agent execution history reconciliation completed.', summary);
            }
        })
        .catch((err) => console.error('[CronCoordinator] Agent execution history reconciliation failed:', err))
        .finally(() => {
            isReconcilingAgentHistory = false;
        });
}

export function startScheduledJobs() {
    if (!env.runCronJobs) {
        console.info('[CronCoordinator] Skipping scheduled jobs. Both RUN_CRON_JOBS and ENABLE_AUTOMATIONS must be true.');
        return;
    }

    if (hasScheduledJobs) {
        return;
    }

    console.info('[CronCoordinator] Starting scheduled background jobs.');
    setInterval(() => {
        if (isCheckingCommitments) {
            console.warn('[CronCoordinator] checkDueCommitments skipped (previous run still in progress).');
            return;
        }
        isCheckingCommitments = true;
        checkDueCommitments()
            .catch((err) => console.error('[CronCoordinator] checkDueCommitments failed:', err))
            .finally(() => {
                isCheckingCommitments = false;
            });
    }, 60_000);

    // Ping's own initiatives (daily summary). Each one is claimed in the
    // database, so a pass that overlaps a restart never sends it twice.
    setInterval(() => { void runInitiativeEngine(); }, 5 * 60_000);

    // Free-trial notices (7, 3 and 1 day before, and when it ends). Each one
    // is claimed in the database, so it is never sent twice.
    setInterval(() => {
        runTrialNotices().catch((err) => console.error('[CronCoordinator] runTrialNotices failed:', err));
        runBudgetAlert().catch((err) => console.error('[CronCoordinator] runBudgetAlert failed:', err));
    }, 60 * 60_000);

    // Erases what must not be kept any longer. Also soon after starting: the
    // free server sleeps at night and may never reach six hours awake.
    setTimeout(() => { void runPrivacyRetention(); }, 2 * 60_000).unref?.();
    setInterval(() => { void runPrivacyRetention(); }, 6 * 60 * 60_000);
    hasScheduledJobs = true;
}

/**
 * Starts only the durable execution-history repair loop. This is deliberately
 * independent from startScheduledJobs(): recovery must be enableable without
 * enabling reminders, push delivery, or morning routines.
 */
export function startAgentHistoryReconciler() {
    if (!env.agentHistoryReconciler) {
        console.info('[CronCoordinator] ENABLE_AGENT_HISTORY_RECONCILER=false, skipping Agent history reconciliation.');
        return;
    }

    if (hasAgentHistoryReconciler) return;

    console.info('[CronCoordinator] Starting Agent execution history reconciler.');
    // This job only projects already-completed domain executions. It never
    // executes tools and is safe to run on more than one web instance because
    // the conversation event key is idempotent in Postgres.
    reconcileAgentHistory();
    // A repair for the rare turn that was cut halfway: it can wait a little.
    setInterval(reconcileAgentHistory, 5 * 60_000);
    hasAgentHistoryReconciler = true;
}
