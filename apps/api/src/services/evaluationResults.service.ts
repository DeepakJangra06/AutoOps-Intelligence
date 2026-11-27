import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AppError } from "../utils/AppError.js";

const resultsDirectory = fileURLToPath(new URL("../../../../evaluation/results/", import.meta.url));
const components = new Set(["rag", "ml-risk", "incident", "self-healing", "infrastructure"]);
const dataClasses = new Set(["synthetic", "real"]);
const configurationKeys = new Set([
  "scoring_version",
  "retrieval_cutoffs",
  "human_annotations",
  "human_annotation_scale",
  "classification_threshold",
  "positive_class",
]);
const metricsByComponent: Record<string, Set<string>> = {
  rag: new Set([
    ...Array.from({ length: 20 }, (_, index) => index + 1)
      .flatMap((k) => [`precision_at_${k}`, `recall_at_${k}`]),
    "context_relevance",
    "answer_faithfulness",
    "citation_file_correctness",
  ]),
  "ml-risk": new Set(["accuracy", "precision", "recall", "f1_score", "roc_auc"]),
  incident: new Set([
    "root_cause_precision",
    "root_cause_recall",
    "root_cause_f1",
    "evidence_relevance_precision",
    "evidence_relevance_recall",
    "human_evaluator_rating",
    "unsupported_claim_rate",
  ]),
  "self-healing": new Set([
    "recovery_success_rate",
    "mean_time_to_recovery_seconds",
    "false_recovery_action_rate",
    "failed_recovery_rate",
    "policy_violation_count",
  ]),
  infrastructure: new Set([
    "yaml_validation_success",
    "dockerfile_validation_success",
    "configuration_completeness",
    "manual_correction_rate",
  ]),
};

export interface EvaluationMetric {
  value: number | null;
  sample_count: number;
  unit: string;
}

export interface EvaluationRun {
  schema_version: 1;
  run_id: string;
  component: string;
  evaluated_at: string;
  dataset: {
    name: string;
    data_class: "synthetic" | "real";
    sha256: string;
    record_count: number;
  };
  model_versions: Record<string, string>;
  configuration: Record<string, unknown>;
  metrics: Record<string, EvaluationMetric>;
  details: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseEvaluationRun(value: unknown, sourceFile: string): EvaluationRun {
  if (!isRecord(value) || value.schema_version !== 1) {
    throw new Error(`Unsupported evaluation result schema in ${sourceFile}.`);
  }
  const dataset = value.dataset;
  if (
    typeof value.run_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.run_id) ||
    typeof value.component !== "string" ||
    !components.has(value.component) ||
    typeof value.evaluated_at !== "string" ||
    !Number.isFinite(Date.parse(value.evaluated_at)) ||
    !isRecord(dataset) ||
    typeof dataset.name !== "string" ||
    dataset.name.length === 0 ||
    dataset.name.length > 255 ||
    /[\\/]/.test(dataset.name) ||
    typeof dataset.data_class !== "string" ||
    !dataClasses.has(dataset.data_class) ||
    typeof dataset.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(dataset.sha256) ||
    !Number.isInteger(dataset.record_count) ||
    (dataset.record_count as number) < 1 ||
    !isRecord(value.model_versions) ||
    !isRecord(value.configuration) ||
    !isRecord(value.metrics)
  ) {
    throw new Error(`Invalid evaluation result metadata in ${sourceFile}.`);
  }

  const metrics: Record<string, EvaluationMetric> = {};
  for (const [name, rawMetric] of Object.entries(value.metrics)) {
    if (!metricsByComponent[value.component].has(name)) {
      throw new Error(`Unknown metric "${name}" for ${value.component} in ${sourceFile}.`);
    }
    if (
      !isRecord(rawMetric) ||
      !(rawMetric.value === null || (typeof rawMetric.value === "number" && Number.isFinite(rawMetric.value))) ||
      !Number.isInteger(rawMetric.sample_count) ||
      (rawMetric.sample_count as number) < 0 ||
      typeof rawMetric.unit !== "string" ||
      !["ratio", "count", "seconds", "rating_1_to_5"].includes(rawMetric.unit)
    ) {
      throw new Error(`Invalid metric "${name}" in ${sourceFile}.`);
    }
    const metricValue = rawMetric.value as number | null;
    if (
      metricValue !== null &&
      (
        rawMetric.unit === "ratio" && (metricValue < 0 || metricValue > 1) ||
        (rawMetric.unit === "count" || rawMetric.unit === "seconds") && metricValue < 0 ||
        rawMetric.unit === "count" && !Number.isInteger(metricValue) ||
        rawMetric.unit === "rating_1_to_5" && (metricValue < 1 || metricValue > 5)
      )
    ) {
      throw new Error(`Metric "${name}" is outside its valid unit range in ${sourceFile}.`);
    }
    metrics[name] = {
      value: rawMetric.value as number | null,
      sample_count: rawMetric.sample_count as number,
      unit: rawMetric.unit,
    };
  }

  const modelVersions: Record<string, string> = {};
  for (const [name, version] of Object.entries(value.model_versions)) {
    if (
      !/^[A-Za-z0-9._-]{1,64}$/.test(name) ||
      typeof version !== "string" ||
      version.length > 128 ||
      /[\u0000-\u001f]/.test(version)
    ) {
      throw new Error(`Invalid model version "${name}" in ${sourceFile}.`);
    }
    modelVersions[name] = version;
  }
  if (Object.keys(modelVersions).length === 0) {
    throw new Error(`No model versions were recorded in ${sourceFile}.`);
  }

  const configuration: Record<string, unknown> = {};
  for (const [name, setting] of Object.entries(value.configuration)) {
    if (!configurationKeys.has(name)) continue;
    if (
      name === "scoring_version" && setting === 1 ||
      name === "classification_threshold" && typeof setting === "number" && Number.isFinite(setting) && setting >= 0 && setting <= 1 ||
      name === "positive_class" && setting === 1 ||
      name === "human_annotation_scale" && setting === "1_to_5" ||
      name === "retrieval_cutoffs" && Array.isArray(setting) && setting.length > 0 &&
        setting.length <= 20 && setting.every((cutoff) => Number.isInteger(cutoff) && cutoff >= 1 && cutoff <= 20) ||
      name === "human_annotations" && Array.isArray(setting) && setting.every(
        (annotation) => ["context_relevance", "answer_faithfulness", "supported_citation_files"].includes(String(annotation)),
      )
    ) {
      configuration[name] = setting;
    }
  }

  const details: Record<string, unknown> = {};
  if (isRecord(value.details) && isRecord(value.details.confusion_matrix)) {
    const matrix = value.details.confusion_matrix;
    if (
      JSON.stringify(matrix.labels) === JSON.stringify(["actual_success", "actual_failure"]) &&
      JSON.stringify(matrix.predicted_labels) === JSON.stringify(["predicted_success", "predicted_failure"]) &&
      Array.isArray(matrix.counts) &&
      matrix.counts.length === 2 &&
      matrix.counts.every(
        (row) => Array.isArray(row) && row.length === 2 && row.every(
          (count) => Number.isInteger(count) && count >= 0,
        ),
      ) &&
      matrix.counts.flat().reduce((total, count) => total + count, 0) === dataset.record_count
    ) {
      details.confusion_matrix = matrix;
    }
  }

  return {
    schema_version: 1,
    run_id: value.run_id,
    component: value.component,
    evaluated_at: value.evaluated_at,
    dataset: {
      name: dataset.name,
      data_class: dataset.data_class as "synthetic" | "real",
      sha256: dataset.sha256,
      record_count: dataset.record_count as number,
    },
    model_versions: modelVersions,
    configuration,
    metrics,
    details,
  };
}

export const evaluationResultsService = {
  parseEvaluationRun,

  async listRuns(): Promise<EvaluationRun[]> {
    try {
      const sourceDirectories = await readdir(resultsDirectory, { withFileTypes: true }).catch((error: unknown) => {
        if (isRecord(error) && error.code === "ENOENT") return [];
        throw error;
      });
      const files: string[] = [];
      for (const dataClass of ["synthetic", "real"] as const) {
        const directory = sourceDirectories.find((entry) => entry.isDirectory() && entry.name === dataClass);
        if (!directory) continue;
        const entries = await readdir(join(resultsDirectory, dataClass), { withFileTypes: true });
        files.push(
          ...entries
            .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
            .map((entry) => `${dataClass}/${entry.name}`),
        );
      }

      const runs = await Promise.all(files.map(async (relativePath) => {
        const filePath = join(resultsDirectory, relativePath);
        const parsed: unknown = JSON.parse(await readFile(filePath, "utf-8"));
        const run = parseEvaluationRun(parsed, relativePath);
        if (run.dataset.data_class !== relativePath.split(/[\\/]/)[0]) {
          throw new Error(`Dataset source does not match the result directory for ${relativePath}.`);
        }
        return run;
      }));
      return runs
        .sort((left, right) => Date.parse(right.evaluated_at) - Date.parse(left.evaluated_at))
        .slice(0, 500);
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        503,
        "EVALUATION_RESULTS_UNAVAILABLE",
        "Evaluation results could not be read. Check the evaluation results directory and result files.",
      );
    }
  },
};
