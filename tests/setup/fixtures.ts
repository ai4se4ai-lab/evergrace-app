import type { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";

import { createSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

let counter = 0;
const next = () => (counter += 1);

export function member(data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  const n = next();
  return prisma.user.create({ data: { email: `member${n}@example.com`, name: `Member ${n}`, ...data } });
}

export function staff(data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  return member({ email: `staff${next()}@example.com`, role: "ADMIN", ...data });
}

export const category = (name = `Category ${next()}`) => prisma.category.create({ data: { name } });
export const master = (name = `Master ${next()}`) => prisma.master.create({ data: { name } });
export const level = (name = `Level ${next()}`) =>
  prisma.level.create({ data: { name, description: "A level.", order: next() } });

export async function video(data: Partial<Prisma.VideoUncheckedCreateInput> = {}) {
  const n = next();
  const status = data.status ?? "PUBLISHED";
  return prisma.video.create({
    data: {
      title: `Video ${n}`,
      slug: `video-${n}`,
      intensity: "GENTLE",
      stance: "SEATED",
      duration: 600,
      publishedAt: status === "PUBLISHED" ? new Date() : null,
      ...data,
      status,
      categoryId: data.categoryId ?? (await category()).id,
    },
  });
}

type RequestState = { cookies: Map<string, string>; headers: Headers };
export const request = (globalThis as unknown as { testRequest: RequestState }).testRequest;

/** Makes the following actions and routes run as this person. */
export async function signInAs(user: { id: string } | null): Promise<void> {
  request.cookies.clear();
  if (user) await createSession(user.id);
}

/** Runs `work` as this person without affecting anyone else running meanwhile. */
export async function actingAs<T>(user: { id: string }, work: () => Promise<T>): Promise<T> {
  const { testIdentities } = globalThis as unknown as { testIdentities: AsyncLocalStorage<RequestState> };
  return testIdentities.run({ cookies: new Map(), headers: new Headers() }, async () => {
    await createSession(user.id);
    return work();
  });
}

export function http(path: string, init: { method?: string; body?: BodyInit; headers?: HeadersInit } = {}) {
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    ...init,
    ...(init.body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as ConstructorParameters<typeof NextRequest>[1]);
}

/** Runs an action that ends in `redirect()` and returns where it went. */
export async function redirectOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (digest?.startsWith("NEXT_REDIRECT")) return digest.split(";").slice(2, -2).join(";");
    throw error;
  }
  throw new Error("Expected a redirect.");
}

export function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

export async function reset(): Promise<void> {
  request.cookies.clear();
  await prisma.$executeRawUnsafe(`
    DO $$ DECLARE names text; BEGIN
      SELECT string_agg(format('%I', tablename), ', ') INTO names
      FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations';
      EXECUTE 'TRUNCATE ' || names || ' CASCADE';
    END $$`);
}
