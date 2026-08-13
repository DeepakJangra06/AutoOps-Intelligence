import type { AnalysisContext, IDetector, PackageManagerResult } from "../types.js";

export class PackageManagerDetector implements IDetector<PackageManagerResult> {
  readonly name = "PackageManagerDetector";

  async detect(context: AnalysisContext): Promise<PackageManagerResult> {
    const managers = new Set<string>();

    for (const file of context.blobPaths) {
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      if (lowerFilename === "pnpm-lock.yaml") {
        managers.add("pnpm");
      } else if (lowerFilename === "yarn.lock") {
        managers.add("yarn");
      } else if (lowerFilename === "package-lock.json") {
        managers.add("npm");
      } else if (lowerFilename === "bun.lockb" || lowerFilename === "bun.lock") {
        managers.add("bun");
      } else if (lowerFilename === "poetry.lock") {
        managers.add("poetry");
      } else if (lowerFilename === "requirements.txt") {
        managers.add("pip");
      } else if (lowerFilename === "pom.xml") {
        managers.add("Maven");
      } else if (lowerFilename === "build.gradle" || lowerFilename === "build.gradle.kts") {
        managers.add("Gradle");
      } else if (lowerFilename === "cargo.lock" || lowerFilename === "cargo.toml") {
        managers.add("Cargo");
      } else if (lowerFilename === "go.mod") {
        managers.add("Go Modules");
      } else if (lowerFilename === "composer.json" || lowerFilename === "composer.lock") {
        managers.add("Composer");
      }
    }

    // Default Node fallback if package.json exists but no lockfile found
    if (managers.size === 0 && context.blobPaths.some((p) => p.endsWith("package.json"))) {
      managers.add("npm");
    }

    return {
      packageManagers: Array.from(managers),
    };
  }
}
