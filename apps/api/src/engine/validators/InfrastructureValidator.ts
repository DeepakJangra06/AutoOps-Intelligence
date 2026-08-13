import type {
  GeneratedFile,
  InfrastructureValidationIssue,
  InfrastructureValidationSummary,
} from "@autoops/shared-types";

export interface FullValidationResult {
  validatedFiles: GeneratedFile[];
  passed: boolean;
  summary: InfrastructureValidationSummary;
}

export class InfrastructureValidator {
  /**
   * Validates all generated files for security violations, syntax issues, and best practices.
   */
  public validateAll(files: GeneratedFile[]): FullValidationResult {
    let totalErrors = 0;
    let totalWarnings = 0;

    const validatedFiles = files.map((file) => {
      const issues: InfrastructureValidationIssue[] = [];

      // 1. Security Scan (Runs across all files)
      this.scanForSecurityLeaks(file, issues);

      // 2. Format-specific validation
      if (file.fileType === "dockerfile" || file.filename.toLowerCase().startsWith("dockerfile")) {
        this.validateDockerfile(file, issues);
      } else if (file.category === "kubernetes" || (file.fileType === "yaml" && file.path.includes("k8s"))) {
        this.validateKubernetesManifest(file, issues);
      } else if (file.category === "cicd" || file.path.includes(".github/workflows")) {
        this.validateCICDWorkflow(file, issues);
      } else if (file.category === "terraform" || file.fileType === "hcl") {
        this.validateTerraformConfig(file, issues);
      }

      for (const issue of issues) {
        if (issue.severity === "error") totalErrors++;
        if (issue.severity === "warning") totalWarnings++;
      }

      return {
        ...file,
        validationIssues: issues,
      };
    });

    const totalFiles = files.length;
    // Calculate score: subtract 25 for error, 5 for warning (clamped between 0 and 100)
    const penalty = totalErrors * 25 + totalWarnings * 5;
    const score = Math.max(0, 100 - penalty);
    const passed = totalErrors === 0;

    return {
      validatedFiles,
      passed,
      summary: {
        totalFiles,
        totalErrors,
        totalWarnings,
        score,
      },
    };
  }

  private scanForSecurityLeaks(file: GeneratedFile, issues: InfrastructureValidationIssue[]): void {
    const lines = file.content.split("\n");

    const secretPatterns = [
      { pattern: /AKIA[0-9A-Z]{16}/, name: "AWS Access Key" },
      { pattern: /-----BEGIN PRIVATE KEY-----/, name: "RSA/Private Key" },
      { pattern: /ghp_[a-zA-Z0-9]{36}/, name: "GitHub Personal Access Token" },
      { pattern: /eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}/, name: "Hardcoded JWT Token" },
      { pattern: /password\s*=\s*['"][^'$"\${}]+['"]/i, name: "Plaintext Hardcoded Password" },
      { pattern: /postgres:\/\/[^:]+:[^@]+@/, name: "Hardcoded Database Connection String" },
    ];

    lines.forEach((line, index) => {
      // Ignore template comments or placeholders
      if (line.trim().startsWith("#") || line.includes("${") || line.includes("TEMPLATE FILE")) {
        return;
      }

      for (const item of secretPatterns) {
        if (item.pattern.test(line)) {
          issues.push({
            file: file.filename,
            severity: "error",
            code: "SECURITY_LEAK_DETECTED",
            message: `Potential hardcoded sensitive credential detected (${item.name}). Use environment variables or placeholders.`,
            line: index + 1,
          });
        }
      }
    });
  }

  private validateDockerfile(file: GeneratedFile, issues: InfrastructureValidationIssue[]): void {
    const content = file.content;
    const lines = content.split("\n");

    if (!lines.some((l) => l.trim().toUpperCase().startsWith("FROM"))) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "DOCKERFILE_NO_FROM",
        message: "Dockerfile missing required base image instruction (FROM).",
      });
    }

    if (!lines.some((l) => l.trim().toUpperCase().startsWith("USER"))) {
      issues.push({
        file: file.filename,
        severity: "warning",
        code: "DOCKERFILE_ROOT_USER",
        message: "Container runs as root user by default. Adding a non-root USER instruction is recommended for security.",
      });
    }

    if (!lines.some((l) => l.trim().toUpperCase().startsWith("EXPOSE"))) {
      issues.push({
        file: file.filename,
        severity: "warning",
        code: "DOCKERFILE_NO_EXPOSE",
        message: "No EXPOSE instruction found in Dockerfile.",
      });
    }

    if (!lines.some((l) => l.trim().toUpperCase().startsWith("WORKDIR"))) {
      issues.push({
        file: file.filename,
        severity: "warning",
        code: "DOCKERFILE_NO_WORKDIR",
        message: "Explicit WORKDIR definition missing. Files will be placed in root directory.",
      });
    }
  }

  private validateKubernetesManifest(file: GeneratedFile, issues: InfrastructureValidationIssue[]): void {
    const content = file.content;

    if (!content.includes("apiVersion:")) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "K8S_MISSING_APIVERSION",
        message: "Kubernetes manifest missing apiVersion declaration.",
      });
    }

    if (!content.includes("kind:")) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "K8S_MISSING_KIND",
        message: "Kubernetes manifest missing resource kind definition.",
      });
    }

    if (!content.includes("metadata:")) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "K8S_MISSING_METADATA",
        message: "Kubernetes manifest missing metadata section.",
      });
    }

    if (content.includes("kind: Deployment")) {
      if (!content.includes("resources:")) {
        issues.push({
          file: file.filename,
          severity: "warning",
          code: "K8S_NO_RESOURCE_LIMITS",
          message: "Deployment containers have no CPU/memory resource limits declared.",
        });
      }

      if (!content.includes("livenessProbe") && !content.includes("readinessProbe")) {
        issues.push({
          file: file.filename,
          severity: "warning",
          code: "K8S_NO_PROBES",
          message: "Deployment containers lack liveness or readiness probes.",
        });
      }
    }
  }

  private validateCICDWorkflow(file: GeneratedFile, issues: InfrastructureValidationIssue[]): void {
    const content = file.content;

    if (!content.includes("name:")) {
      issues.push({
        file: file.filename,
        severity: "warning",
        code: "CICD_MISSING_NAME",
        message: "GitHub Actions workflow missing top-level name attribute.",
      });
    }

    if (!content.includes("on:")) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "CICD_MISSING_TRIGGERS",
        message: "GitHub Actions workflow missing trigger definition (on:).",
      });
    }

    if (!content.includes("jobs:")) {
      issues.push({
        file: file.filename,
        severity: "error",
        code: "CICD_MISSING_JOBS",
        message: "GitHub Actions workflow missing jobs block.",
      });
    }
  }

  private validateTerraformConfig(file: GeneratedFile, issues: InfrastructureValidationIssue[]): void {
    const content = file.content;

    if (file.filename === "main.tf") {
      if (!content.includes("provider") && !content.includes("terraform")) {
        issues.push({
          file: file.filename,
          severity: "warning",
          code: "TF_MISSING_PROVIDER",
          message: "Terraform main.tf does not contain explicit provider configuration.",
        });
      }
    }
  }
}

export const infrastructureValidator = new InfrastructureValidator();
