import type { Metadata } from "next";

import { PostEditor } from "@/components/admin/post-editor";
import { Card } from "@/components/ui/card";
import { requireStaffPage } from "@/lib/auth";
import { getPostChoices } from "@/lib/queries";

export const metadata: Metadata = { title: "New post" };

export default async function NewPostPage() {
  await requireStaffPage();
  return (
    <Card>
      <PostEditor post={null} saved={null} {...await getPostChoices()} />
    </Card>
  );
}
