import { createHmac } from "node:crypto";

import { env } from "../env";
import { secretsMatch } from "../secrets";

/** Works without signing in, because the link is opened from an inbox. */
function signature(userId: string): string {
  return createHmac("sha256", env.authSecret).update(`unsubscribe:${userId}`).digest("hex");
}

export function unsubscribeUrl(userId: string): string {
  return `${env.appUrl}/unsubscribe?${new URLSearchParams({ u: userId, t: signature(userId) })}`;
}

export function verifyUnsubscribe(userId: string, token: string): boolean {
  return secretsMatch(token, signature(userId));
}
