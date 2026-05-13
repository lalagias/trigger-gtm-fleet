import { WebClient } from "@slack/web-api";

/**
 * Slack posting utilities for GTM Fleet.
 * Uses process.env.SLACK_TOKEN - configured in Trigger.dev dashboard or .env locally.
 */

let slackClient: WebClient | null = null;

function getSlackClient(): WebClient {
  if (!slackClient) {
    const token = process.env.SLACK_TOKEN;
    if (!token) {
      throw new Error("SLACK_TOKEN environment variable is required");
    }
    slackClient = new WebClient(token);
  }
  return slackClient;
}

/**
 * Post a message to a Slack channel.
 * @param channel - Channel ID (e.g., "C0B2G09HXK4") or name (e.g., "#gtm-agents")
 * @param text - Message text (supports Slack mrkdwn)
 */
export async function postToSlack(channel: string, text: string): Promise<void> {
  const client = getSlackClient();

  await client.chat.postMessage({
    channel,
    text,
    mrkdwn: true,
  });
}

/**
 * Post a formatted standup message to Slack.
 */
export async function postStandup(
  channel: string,
  standup: {
    date: string;
    pipelineSummary: string;
    wins?: string[];
    blockers?: string[];
    needsAttention?: string[];
    nextActions?: string[];
  }
): Promise<void> {
  const sections = [
    `*━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━*`,
    `*DAILY STANDUP — ${standup.date}*`,
    `*━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━*`,
    "",
    `*PIPELINE SUMMARY*`,
    standup.pipelineSummary,
  ];

  if (standup.wins && standup.wins.length > 0) {
    sections.push("", "*WINS*");
    standup.wins.forEach((w) => sections.push(`• ${w}`));
  }

  if (standup.blockers && standup.blockers.length > 0) {
    sections.push("", "*BLOCKERS*");
    standup.blockers.forEach((b) => sections.push(`• ${b}`));
  }

  if (standup.needsAttention && standup.needsAttention.length > 0) {
    sections.push("", "*NEEDS ATTENTION*");
    standup.needsAttention.forEach((n) => sections.push(`• ${n}`));
  }

  if (standup.nextActions && standup.nextActions.length > 0) {
    sections.push("", "*NEXT ACTIONS*");
    standup.nextActions.forEach((a) => sections.push(`• ${a}`));
  }

  sections.push("", `*━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━*`);

  await postToSlack(channel, sections.join("\n"));
}

/**
 * Post a research complete notification to Slack.
 */
export async function postResearchComplete(
  channel: string,
  prospect: string,
  summary: string,
  signalCount: number
): Promise<void> {
  const message = [
    `✅ *Research Complete: ${prospect}*`,
    "",
    summary,
    "",
    `_${signalCount} buying signal(s) identified_`,
  ].join("\n");

  await postToSlack(channel, message);
}
