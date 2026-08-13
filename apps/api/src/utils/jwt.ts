import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "../config/env.js";
import { AppError } from "./AppError.js";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded !== "object" || decoded === null) {
      throw new AppError(401, "INVALID_TOKEN", "Invalid access token");
    }

    const { sub, email, role } = decoded as Partial<AccessTokenPayload>;
    if (!sub || !email || !role) {
      throw new AppError(401, "INVALID_TOKEN", "Invalid access token payload");
    }

    return { sub, email, role };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(401, "INVALID_TOKEN", "Invalid or expired access token");
  }
}
