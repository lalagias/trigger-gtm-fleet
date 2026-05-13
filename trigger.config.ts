import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF!,
  build: {
    // Don't bundle these packages - they have native dependencies or need special handling
    external: ["@mendable/firecrawl-js", "@slack/web-api"],
  },
  // Use small-2x for AI workloads (2 vCPU, 4GB RAM)
  machine: "small-2x",
});
