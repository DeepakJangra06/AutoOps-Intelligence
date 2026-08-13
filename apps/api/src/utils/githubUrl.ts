import { AppError } from "./AppError.js";

export interface ParsedGithubUrl {
  owner: string;
  repositoryName: string;
  cleanUrl: string;
}

/**
 * Validates a GitHub repository URL and extracts owner & repositoryName.
 */
export function parseGithubUrl(rawUrl: string): ParsedGithubUrl {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new AppError(400, "INVALID_GITHUB_URL", "GitHub repository URL is required");
  }

  let formatted = rawUrl.trim();
  if (!formatted.startsWith("http://") && !formatted.startsWith("https://")) {
    formatted = `https://${formatted}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(formatted);
  } catch {
    throw new AppError(400, "INVALID_GITHUB_URL", "Invalid URL format provided");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== "github.com" && hostname !== "www.github.com") {
    throw new AppError(
      400,
      "INVALID_GITHUB_URL",
      "Repository URL must be a valid GitHub URL (github.com)",
    );
  }

  // Path parts: /owner/repo or /owner/repo.git
  const pathParts = parsed.pathname
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);

  if (pathParts.length < 2) {
    throw new AppError(
      400,
      "INVALID_GITHUB_URL",
      "GitHub repository URL must contain both owner and repository name",
    );
  }

  const owner = pathParts[0];
  let repositoryName = pathParts[1];

  if (repositoryName.endsWith(".git")) {
    repositoryName = repositoryName.slice(0, -4);
  }

  // Validate owner and repo name format (alphanumeric, hyphens, underscores, dots)
  const nameRegex = /^[a-zA-Z0-9_.-]+$/;
  if (!nameRegex.test(owner) || !nameRegex.test(repositoryName)) {
    throw new AppError(
      400,
      "INVALID_GITHUB_URL",
      "GitHub owner or repository name contains invalid characters",
    );
  }

  const cleanUrl = `https://github.com/${owner}/${repositoryName}`;

  return {
    owner,
    repositoryName,
    cleanUrl,
  };
}
