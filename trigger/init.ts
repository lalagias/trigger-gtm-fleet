/**
 * Global initialization for Trigger.dev tasks.
 *
 * This file is automatically loaded when any task executes.
 * Use it for:
 * - Global lifecycle hooks
 * - Shared middleware
 * - Environment validation
 */

import { tasks, logger } from "@trigger.dev/sdk";

// Log when any task starts
tasks.onStartAttempt(({ ctx, task }) => {
  logger.info(`Task started: ${task}`, {
    runId: ctx.run.id,
    attemptNumber: ctx.run.attempt.number,
  });
});

// Log when any task succeeds
tasks.onSuccess(({ ctx, task }) => {
  logger.info(`Task succeeded: ${task}`, {
    runId: ctx.run.id,
  });
});

// Log when any task fails
tasks.onFailure(({ ctx, task, error }) => {
  logger.error(`Task failed: ${task}`, {
    runId: ctx.run.id,
    error: error.message,
  });
});

// Validate required environment variables at startup
const REQUIRED_ENV_VARS = [
  "ANTHROPIC_API_KEY",
  "GITHUB_TOKEN",
];

const OPTIONAL_ENV_VARS = [
  "PIPELINE_REPO",
  "SLACK_CHANNEL",
  "SLACK_TOKEN",
  "FIRECRAWL_API_KEY",
];

for (const envVar of REQUIRED_ENV_VARS) {
  if (!process.env[envVar]) {
    logger.warn(`Missing required environment variable: ${envVar}`);
  }
}

for (const envVar of OPTIONAL_ENV_VARS) {
  if (!process.env[envVar]) {
    logger.info(`Optional environment variable not set: ${envVar}`);
  }
}
