import { schedules } from "@trigger.dev/sdk";
import { missionControl } from "./mission-control.js";

/**
 * Scheduled Heartbeat - Triggers Mission Control daily.
 *
 * This runs at 8am every weekday (Monday-Friday).
 * Mission Control will:
 * - Read WORKING.md and HEARTBEAT.md
 * - Check each agent queue for pending work
 * - Delegate work to appropriate agents
 * - Post standup summary to Slack
 *
 * Equivalent to Guild's trigger:
 *   guild trigger create \
 *     --agent guildai~gtm-mission-control \
 *     --schedule "0 8 * * 1-5" \
 *     --message "Run your heartbeat checklist..."
 */
export const dailyHeartbeat = schedules.task({
  id: "gtm-daily-heartbeat",
  // 8am UTC, Monday through Friday
  cron: "0 8 * * 1-5",

  run: async () => {
    // Trigger Mission Control's heartbeat action
    const result = await missionControl.triggerAndWait({
      action: "heartbeat",
    });

    return {
      heartbeatResult: result,
      triggeredAt: new Date().toISOString(),
    };
  },
});

/**
 * On-demand heartbeat - can be triggered manually via API or dashboard.
 */
export { missionControl };
