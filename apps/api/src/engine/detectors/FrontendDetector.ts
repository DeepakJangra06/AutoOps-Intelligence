import type { AnalysisContext, FrontendResult, IDetector } from "../types.js";

export class FrontendDetector implements IDetector<FrontendResult> {
  readonly name = "FrontendDetector";

  async detect(context: AnalysisContext): Promise<FrontendResult> {
    let framework: string | null = null;
    let language: string | null = null;

    let hasTsxOrTs = false;
    let hasJsxOrJs = false;

    // Scan file tree indicators
    for (const file of context.blobPaths) {
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      if (/\.(tsx|ts)$/i.test(filename)) {
        hasTsxOrTs = true;
      }
      if (/\.(jsx|js)$/i.test(filename)) {
        hasJsxOrJs = true;
      }

      if (/^next\.config\.(js|mjs|ts)$/i.test(lowerFilename)) {
        framework = "Next.js";
      } else if (lowerFilename === "angular.json" && !framework) {
        framework = "Angular";
      } else if (/^svelte\.config\.(js|ts|cjs|mjs)$/i.test(lowerFilename) && !framework) {
        framework = "Svelte";
      } else if (/^nuxt\.config\.(js|ts)$/i.test(lowerFilename) && !framework) {
        framework = "Nuxt";
      } else if (/^gatsby-config\.(js|ts)$/i.test(lowerFilename) && !framework) {
        framework = "Gatsby";
      }
    }

    // Inspect package.json for frontend frameworks
    const pkgFiles = context.blobPaths.filter((p) => p.endsWith("package.json")).slice(0, 3);
    for (const pkgFile of pkgFiles) {
      const content = await context.getFileContent(pkgFile);
      if (content) {
        try {
          const json = JSON.parse(content) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
          };
          const deps = { ...json.dependencies, ...json.devDependencies };

          if (deps["next"]) {
            framework = "Next.js";
          } else if (deps["react"] && !framework) {
            framework = "React";
          } else if ((deps["vue"] || deps["nuxt"]) && !framework) {
            framework = deps["nuxt"] ? "Nuxt" : "Vue";
          } else if (deps["@angular/core"] && !framework) {
            framework = "Angular";
          } else if (deps["svelte"] && !framework) {
            framework = "Svelte";
          } else if (deps["@remix-run/react"] && !framework) {
            framework = "Remix";
          }
        } catch {
          // ignore JSON syntax error
        }
      }
    }

    if (framework || hasTsxOrTs || hasJsxOrJs) {
      language = hasTsxOrTs ? "TypeScript" : "JavaScript";
    }

    return {
      frontend: {
        framework,
        language,
      },
    };
  }
}
