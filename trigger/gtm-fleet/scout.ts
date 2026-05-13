import { task, logger } from "@trigger.dev/sdk";
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import { searchProspect } from "../lib/firecrawl.js";
import { appendToPipelineFile } from "../lib/github.js";
import { SCOUT_SYSTEM_PROMPT, SCOUT_RESEARCH_PROMPT } from "../prompts/scout.js";

/**
 * Zod schema for structured research output.
 * Using generateObject() ensures we get clean, typed data.
 */
const ResearchSchema = z.object({
  company: z.string().describe("Company name"),
  description: z.string().describe("One-line description of what they do"),
  employees: z.string().describe("Employee count or range"),
  funding: z.string().optional().describe("Funding stage and amount if known"),
  industry: z.string().describe("Primary industry"),
  signals: z
    .array(
      z.object({
        type: z.enum(["hot", "warm", "cold"]).describe("Signal temperature"),
        description: z.string().describe("What the signal is"),
        source: z.string().optional().describe("Where this was found"),
      })
    )
    .describe("Buying signals identified"),
  contacts: z
    .array(
      z.object({
        name: z.string().describe("Contact name"),
        title: z.string().describe("Job title"),
        relevance: z.string().describe("Why this person matters"),
      })
    )
    .describe("Key contacts identified"),
  recommendation: z
    .enum(["pursue", "nurture", "skip"])
    .describe("Overall recommendation"),
  recommendationReason: z
    .string()
    .describe("Why this recommendation"),
  suggestedAngle: z
    .string()
    .describe("Best angle for outreach if pursuing"),
  nextStep: z.string().describe("Specific recommended next action"),
});

type Research = z.infer<typeof ResearchSchema>;

/**
 * Scout Task - Research a prospect using Firecrawl + Claude.
 *
 * Input: { prospect: string, pipelineRepo: string }
 * Output: { briefing: string, research: Research, summary: string }
 */
export const gtmScout = task({
  id: "gtm-scout",
  retry: {
    maxAttempts: 2,
    factor: 1.5,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 10000,
  },

  run: async (payload: { prospect: string; pipelineRepo: string }) => {
    const { prospect, pipelineRepo } = payload;

    logger.info("Starting research", { prospect });

    // Step 1: Search for prospect info using Firecrawl
    const searchResults = await searchProspect(prospect, {
      includeNews: true,
      includeHiring: true,
    });

    logger.info("Search complete", {
      prospect,
      resultCount: searchResults.length,
    });

    // Step 2: Use Claude to synthesize research into structured output
    const { object: research } = await generateObject({
      model: anthropic("claude-sonnet-4-20250514"),
      schema: ResearchSchema,
      system: SCOUT_SYSTEM_PROMPT,
      prompt: `${SCOUT_RESEARCH_PROMPT}

Prospect: ${prospect}

Search Results:
${JSON.stringify(searchResults, null, 2)}`,
    });

    logger.info("Research synthesized", {
      prospect,
      recommendation: research.recommendation,
      signalCount: research.signals.length,
      contactCount: research.contacts.length,
    });

    // Step 3: Format briefing for Writer
    const briefing = formatBriefing(research);

    // Step 4: Update pipeline state in GitHub
    const workingEntry = formatWorkingEntry(prospect, research);
    await appendToPipelineFile(
      pipelineRepo,
      "WORKING.md",
      workingEntry,
      `Scout: Research complete for ${prospect}`
    );

    logger.info("Pipeline updated", { prospect });

    return {
      prospect,
      briefing,
      research,
      summary: `${research.recommendation.toUpperCase()}: ${research.recommendationReason}`,
    };
  },
});

/**
 * Format research into a briefing for Writer.
 */
function formatBriefing(research: Research): string {
  const signalIcons = { hot: "🔥", warm: "🌡️", cold: "❄️" };

  const sections = [
    `COMPANY: ${research.company}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    "",
    research.description,
    `${research.employees} employees | ${research.funding ?? "Funding unknown"} | ${research.industry}`,
    "",
    "SIGNALS",
    ...research.signals.map(
      (s) => `• ${signalIcons[s.type]} ${s.description}`
    ),
    "",
    "KEY CONTACTS",
    ...research.contacts.map(
      (c) => `→ ${c.name}, ${c.title} — ${c.relevance}`
    ),
    "",
    "RECOMMENDED ANGLE",
    research.suggestedAngle,
    "",
    "NEXT STEP",
    research.nextStep,
  ];

  return sections.join("\n");
}

/**
 * Format entry for WORKING.md.
 */
function formatWorkingEntry(prospect: string, research: Research): string {
  const timestamp = new Date().toISOString().split("T")[0];
  const signalSummary = research.signals
    .filter((s) => s.type === "hot" || s.type === "warm")
    .map((s) => s.description)
    .slice(0, 2)
    .join("; ");

  return `
## ${prospect} — Research Complete (${timestamp})
- **Status**: Ready for Writer
- **Recommendation**: ${research.recommendation}
- **Signals**: ${signalSummary || "None identified"}
- **Next Step**: ${research.nextStep}
`;
}
