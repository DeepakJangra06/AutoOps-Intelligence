import type { Request, Response } from "express";
import { agenticRecoveryExecutor } from "../services/agenticRecoveryExecutor.js";
import type {
  InternalRecoveryExecutionInput,
} from "../validators/agenticHealing.validators.js";

export const agenticHealingInternalController = {
  async execute(req: Request, res: Response) {
    const result = await agenticRecoveryExecutor.execute(
      req.body as InternalRecoveryExecutionInput,
    );
    res.json(result);
  },

  async verify(req: Request, res: Response) {
    const result = await agenticRecoveryExecutor.verify(
      req.body.project_id as string,
      req.body.run_id as string,
    );
    res.json(result);
  },
};
