import type { Request, Response } from "express";
import { projectService } from "../services/project.service.js";
import { AppError } from "../utils/AppError.js";
import type { CreateProjectInput } from "../validators/project.validators.js";

export const projectController = {
  async create(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const project = await projectService.createProject(
      req.user.id,
      req.body as CreateProjectInput,
    );

    res.status(201).json({
      success: true,
      data: project,
    });
  },

  async list(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const projects = await projectService.getProjects(req.user.id);

    res.status(200).json({
      success: true,
      data: projects,
    });
  },

  async getById(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const { id } = req.params;
    const project = await projectService.getProjectById(id);

    res.status(200).json({
      success: true,
      data: project,
    });
  },

  async analyze(req: Request, res: Response) {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required");
    }

    const { id } = req.params;
    const result = await projectService.analyzeProject(id);

    res.status(200).json({
      success: true,
      data: result,
    });
  },
};
