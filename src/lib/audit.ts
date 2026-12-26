import { prisma } from "./db";

/** Records a staff action that affects members or access (ADM-2). */
export async function audit(
  actor: { email: string },
  action: string,
  target: string,
  detail = "",
): Promise<void> {
  await prisma.auditLog.create({ data: { actorEmail: actor.email, action, target, detail } });
}
