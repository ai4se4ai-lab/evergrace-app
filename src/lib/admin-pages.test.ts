import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const ADMIN = path.resolve(__dirname, "../app/admin");
const pages = readdirSync(ADMIN, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("page.tsx"));

it.each(pages)("%s checks for staff itself, not only in the layout", (file) => {
  const source = readFileSync(path.join(ADMIN, file), "utf8");
  const [, body] = source.match(/export default (?:async )?function \w+\([\s\S]*?\) \{\n([\s\S]*)/)!;
  expect(body.trimStart()).toMatch(/^(const viewer = )?(await requireStaffPage\(\)|redirect\()/);
});
