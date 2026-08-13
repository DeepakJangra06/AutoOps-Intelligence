import type { AnalysisContext, BackendResult, IDetector } from "../types.js";

export class BackendDetector implements IDetector<BackendResult> {
  readonly name = "BackendDetector";

  async detect(context: AnalysisContext): Promise<BackendResult> {
    let framework: string | null = null;
    let language: string | null = null;

    const hasTs = context.blobPaths.some((p) => p.endsWith(".ts"));
    const hasJs = context.blobPaths.some((p) => p.endsWith(".js"));
    const hasPy = context.blobPaths.some((p) => p.endsWith(".py"));
    const hasJava = context.blobPaths.some((p) => p.endsWith(".java") || p.endsWith("pom.xml"));
    const hasGo = context.blobPaths.some((p) => p.endsWith(".go") || p.endsWith("go.mod"));
    const hasCs = context.blobPaths.some((p) => p.endsWith(".cs") || p.endsWith(".csproj"));
    const hasRb = context.blobPaths.some((p) => p.endsWith(".rb") || p.endsWith("Gemfile"));
    const hasPhp = context.blobPaths.some((p) => p.endsWith(".php") || p.endsWith("composer.json"));

    // Check package.json for Node backend frameworks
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

          if (deps["@nestjs/core"]) {
            framework = "NestJS";
            language = "TypeScript";
          } else if (deps["express"]) {
            framework = "Express";
            language = hasTs ? "TypeScript" : "JavaScript";
          } else if (deps["fastify"]) {
            framework = "Fastify";
            language = hasTs ? "TypeScript" : "JavaScript";
          } else if (deps["hono"]) {
            framework = "Hono";
            language = hasTs ? "TypeScript" : "JavaScript";
          } else if (deps["koa"]) {
            framework = "Koa";
            language = hasTs ? "TypeScript" : "JavaScript";
          } else if (!framework && (deps["next"] || deps["nuxt"])) {
            framework = "Node.js";
            language = hasTs ? "TypeScript" : "JavaScript";
          }
        } catch {
          // ignore
        }
      }
    }

    // Check Python files
    const pyReqFiles = context.blobPaths
      .filter((p) => p.endsWith("requirements.txt") || p.endsWith("pyproject.toml"))
      .slice(0, 2);

    for (const pyFile of pyReqFiles) {
      const content = await context.getFileContent(pyFile);
      if (content) {
        const lower = content.toLowerCase();
        if (lower.includes("django")) {
          framework = "Django";
          language = "Python";
        } else if (lower.includes("fastapi")) {
          framework = "FastAPI";
          language = "Python";
        } else if (lower.includes("flask")) {
          framework = "Flask";
          language = "Python";
        } else if (!framework) {
          framework = "Python";
          language = "Python";
        }
      }
    }

    if (hasPy && !framework) {
      framework = "Python";
      language = "Python";
    }

    // Check Java pom.xml / build.gradle
    const pomFiles = context.blobPaths
      .filter((p) => p.endsWith("pom.xml") || p.endsWith("build.gradle"))
      .slice(0, 2);

    for (const pomFile of pomFiles) {
      const content = await context.getFileContent(pomFile);
      if (content) {
        if (content.includes("spring-boot")) {
          framework = "Spring Boot";
          language = "Java";
        } else if (!framework) {
          framework = "Java";
          language = "Java";
        }
      }
    }

    if (hasJava && !framework) {
      framework = "Java";
      language = "Java";
    }

    // Check Go go.mod
    const goModFile = context.blobPaths.find((p) => p.endsWith("go.mod"));
    if (goModFile) {
      const content = await context.getFileContent(goModFile);
      if (content) {
        if (content.includes("github.com/gin-gonic/gin")) {
          framework = "Gin (Go)";
          language = "Go";
        } else if (content.includes("github.com/gofiber/fiber")) {
          framework = "Fiber (Go)";
          language = "Go";
        } else if (content.includes("github.com/labstack/echo")) {
          framework = "Echo (Go)";
          language = "Go";
        } else {
          framework = "Go";
          language = "Go";
        }
      } else if (!framework) {
        framework = "Go";
        language = "Go";
      }
    }

    if (hasGo && !framework) {
      framework = "Go";
      language = "Go";
    }

    if (hasCs && !framework) {
      framework = "ASP.NET Core";
      language = "C#";
    }

    if (hasRb && !framework) {
      framework = "Ruby on Rails";
      language = "Ruby";
    }

    if (hasPhp && !framework) {
      framework = "Laravel / PHP";
      language = "PHP";
    }

    // Default Node fallback if package.json exists and no other framework was set
    if (!framework && pkgFiles.length > 0) {
      framework = "Node.js";
      language = hasTs ? "TypeScript" : "JavaScript";
    }

    return {
      backend: {
        framework,
        language,
      },
    };
  }
}
