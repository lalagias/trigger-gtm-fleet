import { task, logger } from "@trigger.dev/sdk";
import { generateText } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { readPipelineFile, updatePipelineFile } from "../lib/github.js";
import { postToSlack, postStandup, postResearchComplete } from "../lib/slack.js";
import {
  MISSION_CONTROL_SYSTEM_PROMPT,
  MISSION_CONTROL_HEARTBEAT_PROMPT,
} from "../prompts/mission-control.js";
import { gtmScout } from "./scout.js";
import { gtmWriter } from "./writer.js";

/**
 * Mission Control Task - Fleet coordinator for GTM agent team.
 *
 * This is the orchestrator that:
 * - Reads pipeline state from GitHub
 * - Decides what work needs to happen
 * - Delegates to child tasks (Scout, Writer, Rep, Closer)
 * - Posts updates to Slack
 *
 * KEY POINT: All configuration comes from environment variables!
 * - process.env.PIPELINE_REPO
 * - process.env.SLACK_CHANNEL
 */
export const missionControl = task({
  id: "gtm-mission-control",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 2000,
    maxTimeoutInMs: 30000,
  },

  run: async (payload: {
    action: "heartbeat" | "route-lead" | "status";
    prospect?: string;
  }) => {
    // ENV VARS WORK NATURALLY - this is the whole point!
    const pipelineRepo = process.env.PIPELINE_REPO;
    const slackChannel = process.env.SLACK_CHANNEL;

    if (!pipelineRepo) {
      throw new Error("PIPELINE_REPO environment variable is required");
    }
    if (!slackChannel) {
      throw new Error("SLACK_CHANNEL environment variable is required");
    }

    logger.info("Mission Control activated", {
      action: payload.action,
      pipelineRepo,
      slackChannel,
    });

    // Read current pipeline state
    const working = await readPipelineFile(pipelineRepo, "WORKING.md");

    switch (payload.action) {
      case "heartbeat":
        return await runHeartbeat(pipelineRepo, slackChannel, working);

      case "route-lead":
        if (!payload.prospect) {
          throw new Error("prospect is required for route-lead action");
        }
        return await routeLead(
          pipelineRepo,
          slackChannel,
          payload.prospect
        );

      case "status":
        return await getStatus(slackChannel, working);

      default:
        throw new Error(`Unknown action: ${payload.action}`);
    }
  },
});

/**
 * Run the heartbeat check - analyze pipeline and delegate work.
 */
async function runHeartbeat(
  pipelineRepo: string,
  slackChannel: string,
  working: string
) {
  logger.info("Running heartbeat check");

  // Read heartbeat checklist
  let heartbeat: string;
  try {
    heartbeat = await readPipelineFile(pipelineRepo, "HEARTBEAT.md");
  } catch {
    heartbeat = "No heartbeat checklist found.";
  }

  // Ask Claude to analyze and decide what to do
  const { text: decision } = await generateText({
    model: anthropic("claude-sonnet-4-20250514"),
    system: MISSION_CONTROL_SYSTEM_PROMPT,
    prompt: `${MISSION_CONTROL_HEARTBEAT_PROMPT}

Current Pipeline State (WORKING.md):
${working}

Heartbeat Checklist (HEARTBEAT.md):
${heartbeat}`,
  });

  logger.info("Heartbeat decision", { decision });

  // Parse and execute DELEGATE commands
  const delegateCommands = parseDelegateCommands(decision);
  const results: any[] = [];

  for (const cmd of delegateCommands) {
    logger.info("Executing delegate command", cmd);

    if (cmd.agent === "scout") {
      // Trigger Scout (don't wait - let it run async)
      const handle = await gtmScout.trigger({
        prospect: cmd.target,
        pipelineRepo,
      });
      results.push({
        agent: "scout",
        target: cmd.target,
        runId: handle.id,
        status: "triggered",
      });
    }
    // Add other agents as they're implemented
  }

  // Check if nothing needed
  if (decision.includes("HEARTBEAT_OK") || delegateCommands.length === 0) {
    await postToSlack(slackChannel, "✅ Heartbeat OK - no action needed");
    return { status: "heartbeat_ok", decision };
  }

  // Post summary to Slack
  const summary = delegateCommands
    .map((c) => `• ${c.agent}: ${c.target}`)
    .join("\n");
  await postToSlack(
    slackChannel,
    `🫀 Heartbeat complete\n\nDelegated:\n${summary}`
  );

  return {
    status: "heartbeat_complete",
    decision,
    delegated: results,
  };
}

/**
 * Route a new lead through the full pipeline: Scout → Writer.
 */
async function routeLead(
  pipelineRepo: string,
  slackChannel: string,
  prospect: string
) {
  logger.info("Routing new lead", { prospect });

  await postToSlack(slackChannel, `🎯 Routing new lead: *${prospect}*`);

  // Step 1: Research with Scout (wait for result)
  const scoutResult = await gtmScout.triggerAndWait({
    prospect,
    pipelineRepo,
  });

  logger.info("Scout complete", {
    prospect,
    recommendation: scoutResult.research.recommendation,
  });

  await postResearchComplete(
    slackChannel,
    prospect,
    scoutResult.summary,
    scoutResult.research.signals.length
  );

  // Step 2: If worth pursuing, generate copy with Writer
  if (scoutResult.research.recommendation === "skip") {
    await postToSlack(
      slackChannel,
      `⏭️ Skipping ${prospect}: ${scoutResult.research.recommendationReason}`
    );
    return {
      status: "skipped",
      prospect,
      reason: scoutResult.research.recommendationReason,
    };
  }

  const writerResult = await gtmWriter.triggerAndWait({
    prospect,
    briefing: scoutResult.briefing,
  });

  logger.info("Writer complete", {
    prospect,
    angleUsed: writerResult.angleUsed,
  });

  // Post copy to Slack for human review
  await postToSlack(
    slackChannel,
    `✍️ Copy ready for *${prospect}*\n\n${writerResult.formatted}`
  );

  // Update pipeline state
  const timestamp = new Date().toISOString().split("T")[0];
  await updatePipelineFile(
    pipelineRepo,
    "WORKING.md",
    `Updated ${timestamp}: ${prospect} moved to Rep Queue`
  );

  return {
    status: "routed",
    prospect,
    research: scoutResult.research,
    copy: {
      coldEmail: writerResult.coldEmail,
      followUp: writerResult.followUp,
      angleUsed: writerResult.angleUsed,
    },
  };
}

/**
 * Get current pipeline status and post to Slack.
 */
async function getStatus(slackChannel: string, working: string) {
  const today = new Date().toISOString().split("T")[0];

  // Simple status - just post current WORKING.md content
  await postStandup(slackChannel, {
    date: today,
    pipelineSummary: working.slice(0, 500) + (working.length > 500 ? "..." : ""),
  });

  return { status: "posted", date: today };
}

/**
 * Parse DELEGATE:agent:target commands from Mission Control's decision.
 */
function parseDelegateCommands(
  decision: string
): Array<{ agent: string; target: string }> {
  const commands: Array<{ agent: string; target: string }> = [];
  const regex = /DELEGATE:(\w+):([^\n]+)/g;
  let match;

  while ((match = regex.exec(decision)) !== null) {
    commands.push({
      agent: match[1].toLowerCase(),
      target: match[2].trim(),
    });
  }

  return commands;
}
