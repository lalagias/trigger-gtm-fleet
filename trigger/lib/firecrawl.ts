import Firecrawl from "@mendable/firecrawl-js";

/**
 * Firecrawl client wrapper with credit conservation defaults.
 * Uses process.env.FIRECRAWL_API_KEY - configured in Trigger.dev dashboard or .env locally.
 *
 * CREDIT CONSERVATION RULES (from Guild Firecrawl safety guidelines):
 * - Always set limit on search (default: 5)
 * - Always pass parsers: [] to disable PDF parsing
 * - Always set onlyMainContent: true
 * - Never scrape PDF URLs directly
 * - Set timeout to prevent runaway scrapes
 */

let firecrawlClient: Firecrawl | null = null;

function getFirecrawlClient(): Firecrawl {
  if (!firecrawlClient) {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (!apiKey) {
      throw new Error("FIRECRAWL_API_KEY environment variable is required");
    }
    firecrawlClient = new Firecrawl({ apiKey });
  }
  return firecrawlClient;
}

export interface SearchOptions {
  query: string;
  limit?: number;
}

export interface SearchResult {
  url: string;
  title?: string;
  description?: string;
  markdown?: string;
}

/**
 * Search the web using Firecrawl with credit-safe defaults.
 * @param options.query - Search query
 * @param options.limit - Max results (default: 5, max recommended: 10)
 */
export async function searchWeb(options: SearchOptions): Promise<SearchResult[]> {
  const client = getFirecrawlClient();

  const response = await client.search({
    query: options.query,
    limit: options.limit ?? 5,
    scrapeOptions: {
      // CRITICAL: Disable PDF parsing to conserve credits
      parsers: [],
      // Only get main content, skip nav/footer/etc
      onlyMainContent: true,
    },
  });

  if (!response.success) {
    throw new Error(`Firecrawl search failed: ${response.error}`);
  }

  return (response.data ?? []).map((result: any) => ({
    url: result.url,
    title: result.title,
    description: result.description,
    markdown: result.markdown,
  }));
}

export interface ScrapeOptions {
  url: string;
  timeout?: number;
}

/**
 * Scrape a single URL using Firecrawl with credit-safe defaults.
 * @param options.url - URL to scrape (avoid .pdf URLs!)
 * @param options.timeout - Timeout in ms (default: 15000)
 */
export async function scrapeUrl(options: ScrapeOptions): Promise<string> {
  const client = getFirecrawlClient();

  // Warn about PDF URLs
  if (options.url.toLowerCase().endsWith(".pdf")) {
    console.warn(
      `WARNING: Scraping PDF URL ${options.url} - this consumes many credits. Consider using an HTML alternative.`
    );
  }

  const response = await client.scrapeUrl(options.url, {
    // Only get markdown format
    formats: ["markdown"],
    // Disable PDF parsing
    parsers: [],
    // Only main content
    onlyMainContent: true,
    // Timeout to prevent runaway scrapes
    timeout: options.timeout ?? 15000,
  });

  if (!response.success) {
    throw new Error(`Firecrawl scrape failed: ${response.error}`);
  }

  return response.markdown ?? "";
}

/**
 * Search for prospect information with pre-built query patterns.
 * Optimized for B2B sales research.
 */
export async function searchProspect(
  companyName: string,
  options?: { includeNews?: boolean; includeHiring?: boolean }
): Promise<SearchResult[]> {
  const queryParts = [companyName, "company"];

  if (options?.includeNews) {
    queryParts.push("news funding announcement");
  }

  if (options?.includeHiring) {
    queryParts.push("hiring jobs careers");
  }

  // Add common B2B research sites
  queryParts.push("site:linkedin.com OR site:crunchbase.com OR site:pitchbook.com");

  return searchWeb({
    query: queryParts.join(" "),
    limit: 5,
  });
}
