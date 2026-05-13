# GTM Mission Control Fleet on Trigger.dev

**A proof-of-concept port of Bryce's Guild GTM agent fleet to Trigger.dev + Vercel AI SDK.**

This demonstrates that the same multi-agent orchestration pattern works on Trigger.dev with:
- **Environment variables that just work** (`process.env.PIPELINE_REPO`)
- **Local development** (`npx trigger.dev dev`)
- **One-command deployment** (`npx trigger.dev deploy`)
- **Full observability** in the Trigger.dev dashboard

## The Point

Bryce's Guild agents have this hardcoded:

```typescript
// In Guild agent.ts - NOT portable
const PIPELINE_REPO = { owner: "guildaidev", repo: "gtm" };
const SLACK_CHANNEL = "C0B2G09HXK4";
```

This PoC shows the same pattern with configurable env vars:

```typescript
// In Trigger.dev task - PORTABLE
const pipelineRepo = process.env.PIPELINE_REPO!;  // Configured in dashboard
const slackChannel = process.env.SLACK_CHANNEL!;  // Configured in dashboard
```

## Architecture

```
Mission Control (Orchestrator)
├── Scout (Research) ─── Firecrawl + Claude
├── Writer (Copy) ─── Claude
├── Rep (Outreach) ─── Stub
└── Closer (Deals) ─── Stub

State: GitHub repo (WORKING.md, HEARTBEAT.md, STRATEGY-*.md)
Notifications: Slack (#gtm-agents)
Scheduling: Cron (8am weekdays)
```

## Quick Start

### 1. Install Dependencies

```bash
cd trigger-gtm-fleet
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

```env
# Get from Trigger.dev dashboard
TRIGGER_PROJECT_REF=proj_xxx

# Pipeline configuration - THE KEY POINT!
PIPELINE_REPO=your-org/your-repo
SLACK_CHANNEL=C0B2G09HXK4

# API keys
ANTHROPIC_API_KEY=sk-ant-xxx
GITHUB_TOKEN=ghp_xxx
SLACK_TOKEN=xoxb-xxx
FIRECRAWL_API_KEY=fc_xxx
```

### 3. Run Locally

```bash
npm run dev
# or
npx trigger.dev@latest dev
```

This starts the local Trigger.dev server. You can now:
- Test tasks from the dashboard
- See full traces and logs
- Iterate quickly without deploying

### 4. Deploy

```bash
npm run deploy
# or
npx trigger.dev@latest deploy
```

Then set your environment variables in the [Trigger.dev dashboard](https://cloud.trigger.dev) under **Environment Variables**.

## Tasks

| Task | ID | Description |
|------|-----|-------------|
| **Mission Control** | `gtm-mission-control` | Fleet coordinator - reads state, delegates work, posts standups |
| **Scout** | `gtm-scout` | Research agent - uses Firecrawl to find prospects, synthesizes with Claude |
| **Writer** | `gtm-writer` | Copy agent - generates cold emails and follow-ups |
| **Rep** | `gtm-rep` | Outreach agent (stub) |
| **Closer** | `gtm-closer` | Deal management (stub) |
| **Heartbeat** | `gtm-daily-heartbeat` | Scheduled trigger - 8am weekdays |

## Testing

### Route a New Lead

```bash
# From the Trigger.dev dashboard, trigger gtm-mission-control with:
{
  "action": "route-lead",
  "prospect": "Acme Corp"
}
```

This will:
1. Scout researches Acme Corp using Firecrawl
2. Scout posts findings to WORKING.md
3. Writer generates cold email and follow-up
4. Copy is posted to Slack for review

### Run Heartbeat

```bash
# Trigger manually:
{
  "action": "heartbeat"
}
```

Or wait for the scheduled cron (8am UTC weekdays).

### Check Status

```bash
{
  "action": "status"
}
```

## Comparison: Guild vs Trigger.dev

| Feature | Guild | Trigger.dev |
|---------|-------|-------------|
| **Env vars** | ❌ Hardcoded in agent.ts | ✅ Dashboard + .env |
| **Local dev** | ❌ No clear story | ✅ `npx trigger.dev dev` |
| **Deploy** | `guild agent save && publish` | ✅ `npx trigger.dev deploy` |
| **Child tasks** | Import agent as tool | ✅ `task.triggerAndWait()` |
| **Scheduling** | `guild trigger create` | ✅ `schedules.task()` |
| **Observability** | Guild dashboard | ✅ Full traces |
| **Retries** | Built-in | ✅ Configurable per-task |
| **Type safety** | TypeScript + Zod | ✅ TypeScript + Zod |

### What Guild Adds

Guild's value proposition is the **control plane layer**:
- Integration Hub (pre-built connections)
- Credential vaulting (secrets never reach agent)
- Agent identity & governance
- Cost tracking per agent

### The Question

If Guild's Integration Hub doesn't solve the env var problem, what does it add that's worth the tradeoff?

This PoC proves the **orchestration pattern works today** on Trigger.dev with:
- Configurable env vars
- Local development
- Production-ready deployment
- Full observability

The missing piece from Trigger.dev is the governance/credential layer. But if you're already managing secrets in a dashboard, does Guild's Integration Hub provide enough additional value?

## Project Structure

```
trigger-gtm-fleet/
├── package.json
├── trigger.config.ts
├── .env.example
├── trigger/
│   ├── lib/
│   │   ├── github.ts        # GitHub file operations
│   │   ├── slack.ts         # Slack posting
│   │   └── firecrawl.ts     # Credit-safe Firecrawl wrapper
│   ├── prompts/
│   │   ├── mission-control.ts
│   │   ├── scout.ts
│   │   └── writer.ts
│   └── gtm-fleet/
│       ├── mission-control.ts  # Orchestrator
│       ├── scout.ts            # Research
│       ├── writer.ts           # Copy
│       ├── rep.ts              # Stub
│       ├── closer.ts           # Stub
│       └── heartbeat.ts        # Scheduled trigger
└── README.md
```

## Credit Conservation

Scout uses Firecrawl with credit-safe defaults:
- `parsers: []` - Disables PDF parsing (huge credit saver)
- `limit: 5` - Limits search results
- `onlyMainContent: true` - Strips nav/footer
- `timeout: 15000` - Prevents runaway scrapes

See `trigger/lib/firecrawl.ts` for implementation.

## Next Steps

1. **Implement Rep and Closer** - Currently stubs
2. **Add human-in-the-loop** - Use Trigger.dev waitpoints for approval steps
3. **Connect real GitHub repo** - Replace stub WORKING.md with actual state file
4. **Add error handling** - Slack alerts on failures
5. **Compare costs** - Track Claude token usage vs Guild's cost tracking

## License

MIT - Use this to prove the point to Bryce.
