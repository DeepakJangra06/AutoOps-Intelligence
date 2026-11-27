# AutoOps evaluation framework

This framework computes aggregate measurements from labeled evaluation records and, for ML risk, runs the selected **existing** model artifact against labeled feature rows. It never trains a model, generates benchmark cases, calls an LLM as a judge, or creates result files until a runner is explicitly invoked.

## Dataset provenance and privacy

Datasets must be JSON Lines (`.jsonl`) under the matching source folder:

- `evaluation/datasets/synthetic/` — generated or manually authored synthetic cases. Reported runs are labeled `synthetic`; they are not production evidence.
- `evaluation/datasets/real/` — anonymized records from real deployments and actual service outputs. These files are locally ignored by Git (except this README and `.gitkeep`); do not put credentials, customer data, or secrets in evaluation data.

Use held-out cases not used to train or tune the evaluated model. Preserve the source and labeling process alongside your dataset, and do not relabel synthetic cases as real. The runner uses the declared source folder; it cannot independently verify whether a dataset is genuinely synthetic or production-derived. Every run stores the dataset filename, SHA-256, source class, and record count. Keep one model version per component and run. Result files contain aggregate metrics only, not dataset rows, prompts, logs, or generated configuration contents. Evaluation output under `evaluation/results/` is also ignored by Git.

There are deliberately no bundled benchmark records and no pre-populated results. Missing labels yield `null` / “Not measured”, never a fabricated zero. Human rubric labels must be supplied by an evaluator; the framework does not infer them.

## Input contracts

Every JSONL record has a unique non-empty `record_id`. Captured outputs must come from the component under evaluation; fields below are labels or observed outputs.

### RAG

Required lists: `retrieved_files`, `relevant_files`, `cited_files`, `supported_citation_files`. File references must use the exact path strings observed in the RAG corpus. `context_relevance` and `answer_faithfulness` are optional human labels in `[0,1]`. `model_versions` must identify the models used, or provide them with `--model-versions`. Precision@K divides by K (including missing results); recall@K divides by the number of labeled relevant files. Context relevance and faithfulness are reported only when annotated. Citation correctness is the share of emitted citations present in the evaluator-labeled `supported_citation_files`.

### ML risk

Required fields: `actual_failure` (`0` or `1`) and `features` (the raw deployment features accepted by `apps/ml-service/app/features/engineering.py`). The runner loads an already-trained version from `apps/ml-service/models/<version>/`; a missing artifact is an error and does not trigger training. `--threshold` is recorded and applied to the model's unrounded probability. ROC-AUC is `null` unless both classes occur. The confusion matrix is included with explicit actual/predicted label order.

### Incident investigation

Required lists: `predicted_root_cause_ids`, `expected_root_cause_ids`, `cited_evidence_ids`, and `relevant_evidence_ids`. IDs should refer to a separately controlled annotation guide, rather than raw incident text. Optional `human_evaluator_rating` is on a 1–5 scale and requires a non-identifying `evaluator_id`. `claim_count` and `unsupported_claim_count` are required integer counts from the human review rubric. Root cause quality is measured by micro precision/recall/F1 over the supplied cause labels.

### Self-healing

Required fields: `action_executed` (boolean), `outcome` (`success`, `failed`, or `not_executed`), and `policy_violation_count` (integer, zero only when an audit review found no violations). `action_necessary` is an optional human label. `time_to_recovery_seconds` is the observed elapsed time for successful recoveries. Rates use executed actions as the denominator, except false-action rate which uses actions with a reviewed necessity label. A simulation is not a successful recovery.

### Infrastructure generation

`artifacts` contains the actual generated file type (`yaml` or `dockerfile`) and the component validator's observed `validation_success` boolean. `required_configuration` and `present_configuration` are optional lists from an explicit configuration checklist. `manual_correction_required` is an optional human-observed boolean. No artifact content is copied to evaluation results.

## Running evaluations

From the repository root, using an environment with the ML service dependencies installed:

```powershell
# Evaluate captured RAG output and human relevance/faithfulness annotations.
python evaluation\run_evaluation.py --component rag --data-class synthetic --dataset evaluation\datasets\synthetic\rag.jsonl --top-k 1,3,5

# Evaluate the existing ML model on labeled deployment features.
python apps\ml-service\scripts\evaluate_model.py --data-class real --dataset evaluation\datasets\real\risk.jsonl --model-version v1.0.0 --threshold 0.5

# Other captured output datasets use the same runner.
python evaluation\run_evaluation.py --component incident --data-class real --dataset evaluation\datasets\real\incidents.jsonl
python evaluation\run_evaluation.py --component self-healing --data-class real --dataset evaluation\datasets\real\healing.jsonl
python evaluation\run_evaluation.py --component infrastructure --data-class synthetic --dataset evaluation\datasets\synthetic\infrastructure.jsonl
```

Each successful invocation writes one timestamped JSON aggregate to `evaluation/results/<data-class>/`. Captured-output records must include a `model_versions` object, or pass `--model-versions`. The result records the run ID, UTC timestamp, dataset fingerprint, model versions, scoring configuration, metric sample counts, metrics, and (for ML) a confusion matrix. Keep separate runs rather than overwriting them.

## Metric interpretation

All ratio metrics are in `[0,1]`; human incident rating uses the original 1–5 scale; MTTR is seconds; policy violations are a count. Each metric includes its measured sample count. A `null` value means the required observations or labels were not available, not zero performance.

The authenticated UI reads persisted aggregate result files only. It displays no synthetic defaults and does not initiate evaluation.
