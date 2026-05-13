import { Octokit } from "@octokit/rest";

/**
 * GitHub file operations for pipeline state management.
 * Uses process.env.GITHUB_TOKEN - configured in Trigger.dev dashboard or .env locally.
 */

let octokitInstance: Octokit | null = null;

function getOctokit(): Octokit {
  if (!octokitInstance) {
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      throw new Error("GITHUB_TOKEN environment variable is required");
    }
    octokitInstance = new Octokit({ auth: token });
  }
  return octokitInstance;
}

function parseRepo(repo: string): { owner: string; repo: string } {
  const [owner, repoName] = repo.split("/");
  if (!owner || !repoName) {
    throw new Error(`Invalid repo format: ${repo}. Expected "owner/repo"`);
  }
  return { owner, repo: repoName };
}

/**
 * Read a file from the pipeline repository.
 * @param repo - Repository in "owner/repo" format (e.g., "guildaidev/gtm")
 * @param path - File path within the repo (e.g., "WORKING.md")
 */
export async function readPipelineFile(repo: string, path: string): Promise<string> {
  const octokit = getOctokit();
  const { owner, repo: repoName } = parseRepo(repo);

  try {
    const { data } = await octokit.repos.getContent({
      owner,
      repo: repoName,
      path,
    });

    if (Array.isArray(data)) {
      throw new Error(`Path ${path} is a directory, not a file`);
    }

    if (!("content" in data)) {
      throw new Error(`File ${path} has no content`);
    }

    return Buffer.from(data.content, "base64").toString("utf-8");
  } catch (error: any) {
    if (error.status === 404) {
      throw new Error(`File not found: ${repo}/${path}`);
    }
    throw error;
  }
}

/**
 * Update or create a file in the pipeline repository.
 * Handles SHA retrieval automatically for updates.
 * @param repo - Repository in "owner/repo" format
 * @param path - File path within the repo
 * @param content - New file content
 * @param message - Commit message (optional, defaults to "Update {path} via GTM Fleet")
 */
export async function updatePipelineFile(
  repo: string,
  path: string,
  content: string,
  message?: string
): Promise<void> {
  const octokit = getOctokit();
  const { owner, repo: repoName } = parseRepo(repo);

  // Get current SHA if file exists
  let sha: string | undefined;
  try {
    const { data } = await octokit.repos.getContent({
      owner,
      repo: repoName,
      path,
    });
    if (!Array.isArray(data) && "sha" in data) {
      sha = data.sha;
    }
  } catch (error: any) {
    if (error.status !== 404) {
      throw error;
    }
    // File doesn't exist, will create new
  }

  await octokit.repos.createOrUpdateFileContents({
    owner,
    repo: repoName,
    path,
    message: message ?? `Update ${path} via GTM Fleet`,
    content: Buffer.from(content).toString("base64"),
    sha,
  });
}

/**
 * Append content to an existing file in the pipeline repository.
 * Useful for adding entries to WORKING.md queues.
 */
export async function appendToPipelineFile(
  repo: string,
  path: string,
  contentToAppend: string,
  message?: string
): Promise<void> {
  const existing = await readPipelineFile(repo, path);
  const updated = existing.trimEnd() + "\n\n" + contentToAppend;
  await updatePipelineFile(repo, path, updated, message);
}
