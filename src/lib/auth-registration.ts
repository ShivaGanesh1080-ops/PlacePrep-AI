import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export const RegisterStudentSchema = z.object({
  name: z
    .string({ message: "Name is required." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be at most 100 characters."),
  email: z
    .string({ message: "Email is required." })
    .trim()
    .toLowerCase()
    .email("Please provide a valid email address."),
  password: z
    .string({ message: "Password is required." })
    .min(6, "Password must be at least 6 characters.")
    .max(128, "Password must be at most 128 characters."),
});

export type RegisterResult =
  | {
      ok: true;
      user: { id: string; name: string; email: string; role: string };
    }
  | {
      ok: false;
      status: 400 | 409;
      message: string;
    };

export async function registerStudentAccount(
  rawBody: unknown
): Promise<RegisterResult> {
  const parsed = RegisterStudentSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "Invalid registration details.";
    return { ok: false, status: 400, message: firstIssue };
  }

  const { name, email, password } = parsed.data;

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    return {
      ok: false,
      status: 409,
      message: "An account with this email already exists.",
    };
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      password: hashedPassword,
      role: "STUDENT",
      profile: {
        create: {
          skills: JSON.stringify(["Problem Solving", "Web Development"]),
          interests: JSON.stringify(["Software Engineering"]),
          strengths: JSON.stringify(["Core CS Fundamentals"]),
        },
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  return { ok: true, user };
}
