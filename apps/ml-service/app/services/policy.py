"""Configurable deployment risk policy (classification + actions)."""

from __future__ import annotations

import os
from typing import Literal, Tuple

RiskLevel = Literal["LOW", "MEDIUM", "HIGH"]
PolicyAction = Literal["AUTOMATIC_DEPLOYMENT", "MANUAL_APPROVAL", "BLOCK_DEPLOYMENT"]

DEFAULT_LOW_MAX = 30
DEFAULT_MEDIUM_MAX = 70


def load_policy_thresholds() -> Tuple[int, int]:
    """Load risk band cutoffs from environment (0-100 scale). Defaults: Low 0-30, Medium 31-70, High 71-100."""
    try:
        low_max = int(os.getenv("RISK_LOW_MAX", str(DEFAULT_LOW_MAX)))
        medium_max = int(os.getenv("RISK_MEDIUM_MAX", str(DEFAULT_MEDIUM_MAX)))
    except ValueError:
        return DEFAULT_LOW_MAX, DEFAULT_MEDIUM_MAX

    if 0 <= low_max < medium_max <= 100:
        return low_max, medium_max
    return DEFAULT_LOW_MAX, DEFAULT_MEDIUM_MAX


def classify_risk(risk_percentage: int, low_max: int | None = None, medium_max: int | None = None) -> Tuple[RiskLevel, PolicyAction]:
    """Map a 0-100 failure-probability percentage onto a policy band and action.

    Low  -> eligible for automatic deployment
    Medium -> require approval
    High -> block deployment pending review
    """
    if low_max is None or medium_max is None:
        low_max, medium_max = load_policy_thresholds()

    if risk_percentage <= low_max:
        return "LOW", "AUTOMATIC_DEPLOYMENT"
    if risk_percentage <= medium_max:
        return "MEDIUM", "MANUAL_APPROVAL"
    return "HIGH", "BLOCK_DEPLOYMENT"
