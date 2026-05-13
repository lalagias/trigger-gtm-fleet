import { task, logger } from "@trigger.dev/sdk";
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import { WRITER_SYSTEM_PROMPT, WRITER_COPY_PROMPT } from "../prompts/writer.js";

/**
 * Zod schema for structured copy output.
 */
const CopySchema = z.object({
  coldEmail: z.object({
    subject: z.string().describe("Email subject line"),
    body: z.string().describe("Email body (under 100 words)"),
  }),
  followUp: z.object({
    subject: z.string().describe("Follow-up subject (usually Re: original)"),
    body: z.string().describe("Follow-up body (shorter than cold email)"),
  }),
  angleUsed: z.string().describe("Brief note on what signal/pain was used"),
  wordCount: z.number().describe("Word count of cold email body"),
});

type Copy = z.infer<typeof CopySchema>;

/**
 * Writer Task - Generate outreach copy based on Scout's research briefing.
 *
 * Input: { briefing: string, prospect: string }
 * Output: { coldEmail, followUp, angleUsed }
 */
export const gtmWriter = task({
  id: "gtm-writer",
  retry: {
    maxAttempts: 2,
    factor: 1.5,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },

  run: async (payload: { briefing: string; prospect: string }) => {
    const { briefing, prospect } = payload;

    logger.info("Generating copy", { prospect });

    // Generate structured copy using Claude
    const { object: copy } = await generateObject({
      model: anthropic("claude-sonnet-4-20250514"),
      schema: CopySchema,
      system: WRITER_SYSTEM_PROMPT,
      prompt: `${WRITER_COPY_PROMPT}

Prospect: ${prospect}

Research Briefing:
${briefing}`,
    });

    logger.info("Copy generated", {
      prospect,
      angleUsed: copy.angleUsed,
      wordCount: copy.wordCount,
    });

    // Warn if copy is too long
    if (copy.wordCount > 100) {
      logger.warn("Cold email exceeds 100 word limit", {
        prospect,
        wordCount: copy.wordCount,
      });
    }

    return {
      prospect,
      coldEmail: copy.coldEmail,
      followUp: copy.followUp,
      angleUsed: copy.angleUsed,
      formatted: formatCopyOutput(copy),
    };
  },
});

/**
 * Format copy for display/logging.
 */
function formatCopyOutput(copy: Copy): string {
  return `
COLD EMAIL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Subject: ${copy.coldEmail.subject}

${copy.coldEmail.body}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

FOLLOW-UP (Day 3)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Subject: ${copy.followUp.subject}

${copy.followUp.body}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ANGLE USED: ${copy.angleUsed}
WORD COUNT: ${copy.wordCount}
`.trim();
}
