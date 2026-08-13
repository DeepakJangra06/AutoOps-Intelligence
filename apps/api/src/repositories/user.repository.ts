import type { Prisma, Role, User } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const userRepository = {
  findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { email } });
  },

  findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  },

  create(data: {
    name: string;
    email: string;
    passwordHash: string;
    role?: Role;
  }): Promise<User> {
    const payload: Prisma.UserCreateInput = {
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      ...(data.role ? { role: data.role } : {}),
    };
    return prisma.user.create({ data: payload });
  },
};
