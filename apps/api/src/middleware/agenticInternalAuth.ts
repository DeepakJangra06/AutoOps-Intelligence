import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

export function authenticateAgenticInternal(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const expected = env.AGENTIC_HEALING_INTERNAL_TOKEN;
  const provided = req.get("X-Agentic-Internal-Token") ?? "";
  if (!expected) {
    next(new AppError(503, "INTERNAL_AUTH_NOT_CONFIGURED", "Internal workflow authentication is not configured."));
    return;
  }

  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  if (
    expectedBytes.length !== providedBytes.length ||
    !timingSafeEqual(expectedBytes, providedBytes)
  ) {
    next(new AppError(401, "UNAUTHORIZED", "Invalid internal workflow credentials."));
    return;
  }

  next();
}
