import type { AnalysisContext, DevOpsResult, IDetector } from "../types.js";

export class DevOpsDetector implements IDetector<DevOpsResult> {
  readonly name = "DevOpsDetector";

  async detect(context: AnalysisContext): Promise<DevOpsResult> {
    let docker = false;
    let kubernetes = false;
    let ciCd = false;
    let terraform = false;

    for (const file of context.blobPaths) {
      const lower = file.toLowerCase();
      const filename = file.split("/").pop() ?? file;
      const lowerFilename = filename.toLowerCase();

      // Docker detection
      if (
        lowerFilename === "dockerfile" ||
        lowerFilename.endsWith(".dockerfile") ||
        lowerFilename === "docker-compose.yml" ||
        lowerFilename === "docker-compose.yaml" ||
        /^docker-compose.*\.ya?ml$/i.test(lowerFilename)
      ) {
        docker = true;
      }

      // Kubernetes detection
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
        kubernetes = true;
      }

      // CI/CD detection
      if (
        (lower.startsWith(".github/workflows/") && /\.(yml|yaml)$/i.test(lowerFilename)) ||
        lowerFilename === ".gitlab-ci.yml" ||
        lower.startsWith(".circleci/") ||
        lowerFilename === "jenkinsfile" ||
        lowerFilename === "azure-pipelines.yml" ||
        lowerFilename === "bitbucket-pipelines.yml"
      ) {
        ciCd = true;
      }

      // IaC / Terraform detection
      if (
        /\.tf$/i.test(lowerFilename) ||
        /\.tfvars$/i.test(lowerFilename) ||
        lowerFilename === "pulumi.yaml" ||
        lower.includes("terraform/")
      ) {
        terraform = true;
      }
    }

    return {
      devops: {
        docker,
        kubernetes,
        ciCd,
        terraform,
      },
    };
  }
}
