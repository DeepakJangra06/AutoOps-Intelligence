import type { Request, Response } from "express";
import { env } from "../config/env.js";

export const healthController = {
  get(_req: Request, res: Response) {
    res.status(200).json({
      status: "ok",
      service: "api",
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
    });
  },
};
