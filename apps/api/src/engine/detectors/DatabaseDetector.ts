import type { AnalysisContext, DatabaseResult, IDetector } from "../types.js";

export class DatabaseDetector implements IDetector<DatabaseResult> {
  readonly name = "DatabaseDetector";

  async detect(context: AnalysisContext): Promise<DatabaseResult> {
    const indicators = new Set<string>();
    let technology: string | null = null;

    // Scan package.json files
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

          if (deps["pg"] || deps["@prisma/client"] || deps["pg-promise"] || deps["postgres"]) {
            indicators.add("PostgreSQL driver/client");
            if (!technology) technology = "PostgreSQL";
          }
          if (deps["mysql"] || deps["mysql2"]) {
            indicators.add("MySQL driver");
            if (!technology) technology = "MySQL";
          }
          if (deps["mongoose"] || deps["mongodb"]) {
            indicators.add("MongoDB client");
            if (!technology) technology = "MongoDB";
          }
          if (deps["ioredis"] || deps["redis"]) {
            indicators.add("Redis client");
            if (!technology) technology = "Redis";
          }
          if (deps["sqlite3"] || deps["better-sqlite3"]) {
            indicators.add("SQLite driver");
            if (!technology) technology = "SQLite";
          }
          if (deps["prisma"] || deps["@prisma/client"]) {
            indicators.add("Prisma ORM");
          }
          if (deps["typeorm"]) {
            indicators.add("TypeORM");
          }
          if (deps["drizzle-orm"]) {
            indicators.add("Drizzle ORM");
          }
          if (deps["sequelize"]) {
            indicators.add("Sequelize ORM");
          }
        } catch {
          // ignore
        }
      }
    }

    // Scan Python requirements.txt
    const pyReqFiles = context.blobPaths
      .filter((p) => p.endsWith("requirements.txt") || p.endsWith("pyproject.toml"))
      .slice(0, 2);

    for (const pyFile of pyReqFiles) {
      const content = await context.getFileContent(pyFile);
      if (content) {
        const lower = content.toLowerCase();
        if (lower.includes("psycopg") || lower.includes("asyncpg")) {
          indicators.add("PostgreSQL driver (Python)");
          if (!technology) technology = "PostgreSQL";
        }
        if (lower.includes("pymysql") || lower.includes("mysqlclient")) {
          indicators.add("MySQL driver (Python)");
          if (!technology) technology = "MySQL";
        }
        if (lower.includes("pymongo")) {
          indicators.add("MongoDB driver (Python)");
          if (!technology) technology = "MongoDB";
        }
        if (lower.includes("redis")) {
          indicators.add("Redis client (Python)");
          if (!technology) technology = "Redis";
        }
        if (lower.includes("sqlalchemy")) {
          indicators.add("SQLAlchemy ORM");
        }
      }
    }

    // Scan schema files or migrations
    for (const file of context.blobPaths) {
      const lower = file.toLowerCase();
      if (lower.endsWith("schema.prisma") || lower.includes("prisma/schema.prisma")) {
        indicators.add("Prisma schema file");
        const content = await context.getFileContent(file);
        if (content) {
          if (content.includes('provider = "postgresql"') || content.includes('provider = "postgres"')) {
            technology = "PostgreSQL";
          } else if (content.includes('provider = "mysql"')) {
            technology = "MySQL";
          } else if (content.includes('provider = "sqlite"')) {
            technology = "SQLite";
          } else if (content.includes('provider = "mongodb"')) {
            technology = "MongoDB";
          }
        }
      }
      if (lower.includes("migrations/") || lower.endsWith(".sql")) {
        indicators.add("SQL Migration files");
      }
    }

    return {
      database: {
        detected: indicators.size > 0 || technology !== null,
        technology: technology ?? (indicators.size > 0 ? "SQL Database" : null),
        indicators: Array.from(indicators),
      },
    };
  }
}
