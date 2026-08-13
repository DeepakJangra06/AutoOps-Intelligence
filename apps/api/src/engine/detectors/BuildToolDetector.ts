import type { AnalysisContext, BuildToolResult, IDetector } from "../types.js";

export class BuildToolDetector implements IDetector<BuildToolResult> {
  readonly name = "BuildToolDetector";

  async detect(context: AnalysisContext): Promise<BuildToolResult> {
    const buildTools = new Set<string>();

    for (const file of context.blobPaths) {
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      if (/^vite\.config\.(js|ts|mjs|cjs)$/i.test(lowerFilename)) {
        buildTools.add("Vite");
      } else if (/^webpack\.config\.(js|ts|cjs|mjs)$/i.test(lowerFilename)) {
        buildTools.add("Webpack");
      } else if (lowerFilename === "turbo.json") {
        buildTools.add("Turborepo");
      } else if (/^rollup\.config\.(js|ts|mjs)$/i.test(lowerFilename)) {
        buildTools.add("Rollup");
      } else if (/^esbuild\.config\.(js|ts)$/i.test(lowerFilename)) {
        buildTools.add("esbuild");
      } else if (/^babel\.config\.(js|json)$/i.test(lowerFilename) || lowerFilename === ".babelrc") {
        buildTools.add("Babel");
      } else if (lowerFilename === "tsconfig.json") {
        buildTools.add("tsc (TypeScript Compiler)");
      } else if (lowerFilename === "pom.xml") {
        buildTools.add("Maven");
      } else if (lowerFilename === "build.gradle" || lowerFilename === "build.gradle.kts") {
        buildTools.add("Gradle");
      } else if (lowerFilename === "cmakelists.txt") {
        buildTools.add("CMake");
      } else if (lowerFilename === "makefile") {
        buildTools.add("Make");
      }
    }

    // Inspect package.json build scripts or dependencies
    const pkgFiles = context.blobPaths.filter((p) => p.endsWith("package.json")).slice(0, 3);
    for (const pkgFile of pkgFiles) {
      const content = await context.getFileContent(pkgFile);
      if (content) {
        try {
          const json = JSON.parse(content) as {
            scripts?: Record<string, string>;
            devDependencies?: Record<string, string>;
            dependencies?: Record<string, string>;
          };
          const deps = { ...json.dependencies, ...json.devDependencies };

          if (deps["vite"]) buildTools.add("Vite");
          if (deps["webpack"]) buildTools.add("Webpack");
          if (deps["esbuild"]) buildTools.add("esbuild");
          if (deps["tsup"]) buildTools.add("tsup");
          if (deps["unbuild"]) buildTools.add("unbuild");
        } catch {
          // ignore
        }
      }
    }

    return {
      buildTools: Array.from(buildTools),
    };
  }
}
