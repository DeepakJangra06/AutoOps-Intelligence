import type { Request, Response } from "express";
import { authService } from "../services/auth.service.js";
import { AppError } from "../utils/AppError.js";
import type { LoginInput, RegisterInput } from "../validators/auth.validators.js";

export const authController = {
  async register(req: Request, res: Response) {
    const result = await authService.register(req.body as RegisterInput);
    res.status(201).json({
      success: true,
      data: result,
    });
  },

  async login(req: Request, res: Response) {
    const result = await authService.login(req.body as LoginInput);
    res.status(200).json({
      success: true,
      data: result,
    });
  },

  async me(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }
    const user = await authService.me(req.user.id);
    res.status(200).json({
      success: true,
      data: { user },
    });
  },
};
