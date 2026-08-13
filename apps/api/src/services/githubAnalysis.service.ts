import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { projectIntelligenceEngine } from "../engine/ProjectIntelligenceEngine.js";
import type { StructuredAnalysisResult } from "@autoops/shared-types";

export interface RepoMetadata {
  description: string | null;
  defaultBranch: string;
  stars: number;
  topics: string[];
  isPrivate: boolean;
  language: string | null;
}

export interface TreeItem {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

export interface AnalysisDetectionResult {
  metadata: RepoMetadata;
  detectedLanguages: string[];
  detectedFrameworks: string[];
  detectedTechnologies: string[];
  structuredAnalysis: StructuredAnalysisResult;
  detectedFiles: Array<{
    path: string;
    category: "frontend" | "backend" | "infrastructure" | "workflow" | "other";
    type: string;
  }>;
  totalFiles: number;
}

/**
 * Service to perform secure GitHub repository analysis via GitHub REST API without cloning.
 */
export const githubAnalysisService = {
  /**
   * Helper to make secure fetch requests to GitHub API using environment token if available.
   */
  async githubFetch(path: string, options: RequestInit = {}): Promise<Response> {
    const url = path.startsWith("http") ? path : `https://api.github.com${path}`;
    const headers: Record<string, string> = {
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "AutoOps-Intelligence-API",
      ...(options.headers as Record<string, string>),
    };

    if (env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    }

    try {
      const response = await fetch(url, { ...options, headers });
      return response;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error contacting GitHub API";
      throw new AppError(502, "GITHUB_API_ERROR", `Failed to reach GitHub API: ${msg}`);
    }
  },

  /**
   * Fetches repository metadata from GitHub.
   */
  async getRepositoryMetadata(owner: string, repo: string): Promise<RepoMetadata> {
    const res = await this.githubFetch(`/repos/${owner}/${repo}`);

    if (res.status === 404) {
      throw new AppError(
        404,
        "REPOSITORY_NOT_FOUND",
        `Repository ${owner}/${repo} was not found on GitHub. If it is private, please configure a server-side GITHUB_TOKEN.`,
      );
    }

    if (res.status === 401 || res.status === 403) {
      const rateLimitRemaining = res.headers.get("x-ratelimit-remaining");
      if (rateLimitRemaining === "0") {
        throw new AppError(
          429,
          "GITHUB_RATE_LIMITED",
          "GitHub API rate limit exceeded. Please configure a GITHUB_TOKEN in your environment for higher rate limits.",
        );
      }
      throw new AppError(
        403,
        "REPOSITORY_ACCESS_DENIED",
        `Access denied for repository ${owner}/${repo}. Check permissions or server GITHUB_TOKEN.`,
      );
    }

    if (!res.ok) {
      throw new AppError(
        res.status,
        "GITHUB_API_ERROR",
        `GitHub API returned status ${res.status} when fetching repository metadata`,
      );
    }

    const data = (await res.json()) as {
      description?: string | null;
      default_branch?: string;
      stargazers_count?: number;
      topics?: string[];
      private?: boolean;
      language?: string | null;
    };

    return {
      description: data.description ?? null,
      defaultBranch: data.default_branch ?? "main",
      stars: data.stargazers_count ?? 0,
      topics: data.topics ?? [],
      isPrivate: Boolean(data.private),
      language: data.language ?? null,
    };
  },

  /**
   * Fetches repository file tree recursively via GitHub Tree API (or contents fallback).
   */
  async getRepositoryTree(owner: string, repo: string, defaultBranch: string): Promise<TreeItem[]> {
    const treeRes = await this.githubFetch(
      `/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`,
    );

    if (treeRes.ok) {
      const data = (await treeRes.json()) as {
        tree?: Array<{ path?: string; type?: string; size?: number }>;
      };
      if (Array.isArray(data.tree)) {
        return data.tree
          .filter((item): item is { path: string; type: "blob" | "tree"; size?: number } =>
            Boolean(item.path && (item.type === "blob" || item.type === "tree")),
          )
          .map((item) => ({
            path: item.path,
            type: item.type,
            size: item.size,
          }));
      }
    }

    // Fallback: Use contents API recursively up to depth 3
    return this.getContentsTreeFallback(owner, repo, "", 0, 3);
  },

  /**
   * Fallback for tree fetching using Contents API if Git Trees API fails or is truncated.
   */
  async getContentsTreeFallback(
    owner: string,
    repo: string,
    path: string,
    currentDepth: number,
    maxDepth: number,
  ): Promise<TreeItem[]> {
    if (currentDepth > maxDepth) return [];

    const res = await this.githubFetch(`/repos/${owner}/${repo}/contents/${path}`);
    if (!res.ok) return [];

    const data = (await res.json()) as Array<{
      path: string;
      type: "file" | "dir";
      size?: number;
    }> | { path: string; type: "file" | "dir"; size?: number };

    const items = Array.isArray(data) ? data : [data];
    const results: TreeItem[] = [];

    for (const item of items) {
      if (item.type === "file") {
        results.push({ path: item.path, type: "blob", size: item.size });
      } else if (item.type === "dir") {
        results.push({ path: item.path, type: "tree" });
        if (currentDepth < maxDepth) {
          const subItems = await this.getContentsTreeFallback(
            owner,
            repo,
            item.path,
            currentDepth + 1,
            maxDepth,
          );
          results.push(...subItems);
        }
      }
    }

    return results;
  },

  /**
   * Fetches raw text content of a file from GitHub repository.
   */
  async getFileContent(owner: string, repo: string, filePath: string): Promise<string | null> {
    try {
      const res = await this.githubFetch(`/repos/${owner}/${repo}/contents/${filePath}`, {
        headers: { Accept: "application/vnd.github.raw" },
      });
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  },

  /**
   * Main analysis execution workflow for a GitHub repository.
   */
  async analyzeRepository(owner: string, repo: string): Promise<AnalysisDetectionResult> {
    // 1. Fetch metadata
    const metadata = await this.getRepositoryMetadata(owner, repo);

    // 2. Fetch repository file tree
    const treeItems = await this.getRepositoryTree(owner, repo, metadata.defaultBranch);
    const blobPaths = treeItems.filter((i) => i.type === "blob").map((i) => i.path);

    // Lists for detected items
    const detectedLanguages = new Set<string>();
    const detectedFrameworks = new Set<string>();
    const detectedTechnologies = new Set<string>();
    const detectedFiles: Array<{
      path: string;
      category: "frontend" | "backend" | "infrastructure" | "workflow" | "other";
      type: string;
    }> = [];

    // Include primary metadata language if present
    if (metadata.language) {
      detectedLanguages.add(metadata.language);
    }

    // Process file tree for language, framework, technology, and file detection
    for (const file of blobPaths) {
      const lower = file.toLowerCase();
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      // --- Project Languages Detection ---
      // JavaScript: .js, .jsx, .mjs, .cjs
      if (/\.(js|jsx|mjs|cjs)$/i.test(filename)) {
        detectedLanguages.add("JavaScript");
      }
      // TypeScript: .ts, .tsx
      if (/\.(ts|tsx)$/i.test(filename)) {
        detectedLanguages.add("TypeScript");
      }
      // Python: .py
      if (/\.py$/i.test(filename)) {
        detectedLanguages.add("Python");
      }
      // Java: .java or pom.xml / build.gradle
      if (/\.java$/i.test(filename) || lowerFilename === "pom.xml") {
        detectedLanguages.add("Java");
      }
      // Go: .go or go.mod
      if (/\.go$/i.test(filename) || lowerFilename === "go.mod") {
        detectedLanguages.add("Go");
      }
      // C++: .cpp, .hpp, .cxx, .cc, .c++, CMakeLists.txt
      if (/\.(cpp|hpp|cxx|cc|c\+\+)$/i.test(filename) || lowerFilename === "cmakelists.txt") {
        detectedLanguages.add("C++");
      }

      // --- FRONTEND FILES DETECTION ---
      // 1. package.json
      if (lowerFilename === "package.json") {
        detectedFiles.push({ path: file, category: "frontend", type: "package.json" });
        detectedTechnologies.add("Node.js");
      }
      // 2. vite.config (.js, .ts, .mjs, .cjs)
      if (/^vite\.config\.(js|ts|mjs|cjs)$/i.test(lowerFilename)) {
        detectedFiles.push({ path: file, category: "frontend", type: "vite.config" });
        detectedFrameworks.add("Vite");
      }
      // 3. next.config (.js, .mjs, .ts)
      if (/^next\.config\.(js|mjs|ts)$/i.test(lowerFilename)) {
        detectedFiles.push({ path: file, category: "frontend", type: "next.config" });
        detectedFrameworks.add("Next.js");
        detectedFrameworks.add("React");
      }
      // 4. angular.json
      if (lowerFilename === "angular.json") {
        detectedFiles.push({ path: file, category: "frontend", type: "angular.json" });
        detectedFrameworks.add("Angular");
      }

      // --- BACKEND FILES DETECTION ---
      // 1. requirements.txt / pyproject.toml
      if (lowerFilename === "requirements.txt" || lowerFilename === "pyproject.toml") {
        detectedFiles.push({ path: file, category: "backend", type: "requirements.txt" });
        detectedTechnologies.add("Pip / Python Package Manager");
      }
      // 2. pom.xml / build.gradle
      if (lowerFilename === "pom.xml" || lowerFilename === "build.gradle") {
        detectedFiles.push({ path: file, category: "backend", type: "pom.xml" });
        detectedTechnologies.add("Maven / Gradle");
      }
      // 3. go.mod
      if (lowerFilename === "go.mod") {
        detectedFiles.push({ path: file, category: "backend", type: "go.mod" });
        detectedTechnologies.add("Go Modules");
      }

      // --- INFRASTRUCTURE FILES DETECTION ---
      // 1. Dockerfile / *.dockerfile
      if (lowerFilename === "dockerfile" || lowerFilename.endsWith(".dockerfile")) {
        detectedFiles.push({ path: file, category: "infrastructure", type: "Dockerfile" });
        detectedTechnologies.add("Docker");
      }
      // 2. docker-compose.yml / docker-compose.yaml
      if (
        lowerFilename === "docker-compose.yml" ||
        lowerFilename === "docker-compose.yaml" ||
        /^docker-compose.*\.ya?ml$/i.test(lowerFilename)
      ) {
        detectedFiles.push({ path: file, category: "infrastructure", type: "docker-compose.yml" });
        detectedTechnologies.add("Docker Compose");
      }
      // 3. Kubernetes YAML files
      if (
        lower.includes("k8s/") ||
        lower.includes("kubernetes/") ||
        lower.includes("helm/") ||
        lowerFilename.endsWith(".k8s.yaml") ||
        lowerFilename.endsWith(".k8s.yml") ||
        lowerFilename === "deployment.yaml" ||
        lowerFilename === "deployment.yml" ||
        lowerFilename === "service.yaml" ||
        lowerFilename === "service.yml" ||
        lowerFilename === "ingress.yaml" ||
        lowerFilename === "ingress.yml"
      ) {
        detectedFiles.push({ path: file, category: "infrastructure", type: "Kubernetes YAML" });
        detectedTechnologies.add("Kubernetes");
      }
      // 4. Terraform files (*.tf, *.tfvars)
      if (/\.tf$/i.test(lowerFilename) || /\.tfvars$/i.test(lowerFilename)) {
        detectedFiles.push({ path: file, category: "infrastructure", type: "Terraform" });
        detectedTechnologies.add("Terraform");
      }
      // 5. GitHub Actions workflows (.github/workflows/*.yml / *.yaml)
      if (lower.startsWith(".github/workflows/") && /\.(yml|yaml)$/i.test(lowerFilename)) {
        detectedFiles.push({ path: file, category: "workflow", type: "GitHub Actions workflow" });
        detectedTechnologies.add("GitHub Actions");
      }
    }

    // Inspect dependency manifests for deeper framework detection (e.g. React, Express, Vue, NestJS, Flask, Django, Spring)
    const packageJsonFiles = detectedFiles.filter((f) => f.type === "package.json").slice(0, 3);
    for (const pkgFile of packageJsonFiles) {
      const content = await this.getFileContent(owner, repo, pkgFile.path);
      if (content) {
        try {
          const json = JSON.parse(content) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
          };
          const deps = { ...json.dependencies, ...json.devDependencies };

          if (deps["react"]) detectedFrameworks.add("React");
          if (deps["vue"]) detectedFrameworks.add("Vue.js");
          if (deps["@angular/core"]) detectedFrameworks.add("Angular");
          if (deps["express"]) detectedFrameworks.add("Express");
          if (deps["@nestjs/core"]) detectedFrameworks.add("NestJS");
          if (deps["next"]) detectedFrameworks.add("Next.js");
          if (deps["vite"]) detectedFrameworks.add("Vite");
          if (deps["tailwindcss"]) detectedTechnologies.add("Tailwind CSS");
          if (deps["prisma"] || deps["@prisma/client"]) detectedTechnologies.add("Prisma ORM");
        } catch {
          // ignore invalid json
        }
      }
    }

    const pythonReqFiles = detectedFiles.filter((f) => f.type === "requirements.txt").slice(0, 2);
    for (const pyFile of pythonReqFiles) {
      const content = await this.getFileContent(owner, repo, pyFile.path);
      if (content) {
        const lowerContent = content.toLowerCase();
        if (lowerContent.includes("django")) detectedFrameworks.add("Django");
        if (lowerContent.includes("flask")) detectedFrameworks.add("Flask");
        if (lowerContent.includes("fastapi")) detectedFrameworks.add("FastAPI");
        if (lowerContent.includes("pytest")) detectedTechnologies.add("PyTest");
      }
    }

    const pomFiles = detectedFiles.filter((f) => f.type === "pom.xml").slice(0, 2);
    for (const pomFile of pomFiles) {
      const content = await this.getFileContent(owner, repo, pomFile.path);
      if (content) {
        if (content.includes("spring-boot")) detectedFrameworks.add("Spring Boot");
      }
    }

    // Cache file content requests for engine analysis performance
    const contentCache = new Map<string, string | null>();
    const structuredAnalysis = await projectIntelligenceEngine.analyze({
      blobPaths,
      metadata,
      getFileContent: async (filePath: string) => {
        if (contentCache.has(filePath)) {
          return contentCache.get(filePath) ?? null;
        }
        const content = await this.getFileContent(owner, repo, filePath);
        contentCache.set(filePath, content);
        return content;
      },
    });

    // Merge engine detected languages, frameworks, and technologies into arrays
    const allLanguages = Array.from(new Set([...detectedLanguages, ...structuredAnalysis.languages]));
    const allFrameworks = Array.from(
      new Set([
        ...detectedFrameworks,
        ...(structuredAnalysis.frontend.framework ? [structuredAnalysis.frontend.framework] : []),
        ...(structuredAnalysis.backend.framework ? [structuredAnalysis.backend.framework] : []),
      ]),
    );
    const allTechnologies = Array.from(
      new Set([
        ...detectedTechnologies,
        ...structuredAnalysis.packageManagers,
        ...structuredAnalysis.buildTools,
        ...(structuredAnalysis.database.technology ? [structuredAnalysis.database.technology] : []),
      ]),
    );

    return {
      metadata,
      detectedLanguages: allLanguages,
      detectedFrameworks: allFrameworks,
      detectedTechnologies: allTechnologies,
      structuredAnalysis,
      detectedFiles,
      totalFiles: blobPaths.length,
    };
  },
};
