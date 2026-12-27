import { SectionTitle } from "@/components/admin/section-title";
import { requireStaffPage } from "@/lib/auth";

/**
 * Admin shell. The role is checked here (not only in middleware), again in every
 * page, and again in every admin Server Action — spec §5. The sidebar and top
 * bar around it come from the root layout (AppFrame).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireStaffPage();

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-7 sm:px-7 print:max-w-none print:p-0">
      <SectionTitle />
      {children}
    </main>
  );
}
