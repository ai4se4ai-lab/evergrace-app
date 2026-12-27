import { PictureDialog } from "@/components/account/picture-dialog";
import { DevicesPanel, EmailPanel, PasswordPanel } from "@/components/account/security";
import { SectionNav } from "@/components/account/section-nav";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Security } from "@/lib/account";
import type { Viewer } from "@/lib/auth";

/** Who is signed in: picture, name, and what kind of account it is. */
export function IdentityBanner({ viewer, children }: { viewer: Viewer; children?: React.ReactNode }) {
  const name = viewer.name ?? viewer.email;
  return (
    <section aria-label="You" className="mb-7 overflow-hidden rounded-[20px] border-2 border-line bg-surface">
      {/* The hills behind the picture. */}
      <svg viewBox="0 0 900 96" preserveAspectRatio="xMidYMax slice" className="block h-24 w-full bg-accent-soft" aria-hidden>
        <circle cx="770" cy="44" r="20" fill="#f2b463" opacity=".8" />
        <path d="M0 66c120-46 240-30 360-4s260-40 540-6v40H0z" fill="var(--chart-2)" opacity=".28" />
        <path d="M0 84c180-26 320-14 470 0s290-16 430-2v14H0z" fill="var(--chart-2)" opacity=".5" />
      </svg>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 px-5 pb-6 sm:px-7">
        <div className="-mt-14"><PictureDialog name={name} avatar={viewer.avatar} /></div>
        <div className="min-w-0 flex-1 basis-[240px] pt-3">
          <p className="m-0 break-words font-display text-[1.7em] font-bold leading-tight">{name}</p>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-muted">
            {viewer.username ? <span className="font-semibold text-fg">@{viewer.username}</span> : null}
            {children}
            <span>Since {viewer.createdAt.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/** Beside the page on wide screens, above it on others. */
export function AccountColumns({ sections, children }: { sections: { id: string; label: string }[]; children: React.ReactNode }) {
  return (
    <div className="xl:grid xl:grid-cols-[210px_minmax(0,1fr)] xl:gap-8">
      <SectionNav sections={sections} />
      <div className="flex min-w-0 flex-col gap-10">{children}</div>
    </div>
  );
}

export function AccountSection({ id, title, hint, children, columns }: {
  id: string;
  title: string;
  hint: string;
  children: React.ReactNode;
  columns?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="m-0 text-[1.5em] leading-tight">{title}</h2>
      <p className="m-0 mb-4 mt-1 text-muted">{hint}</p>
      <div className={cn("grid gap-5", columns && "md:grid-cols-2")}>{children}</div>
    </section>
  );
}

/** The same for members and staff. */
export function SecuritySection({ security, children }: { security: Security; children?: React.ReactNode }) {
  return (
    <AccountSection id="security" title="Sign-in & security" hint="How you get in, and where you are signed in.">
      <Card>
        <h3 className="m-0 mb-3 text-[1.2em]">Email address</h3>
        <EmailPanel {...security} />
      </Card>
      <Card>
        <h3 className="m-0 mb-3 text-[1.2em]">Password</h3>
        <PasswordPanel {...security} />
      </Card>
      <Card>
        <h3 className="m-0 mb-3 text-[1.2em]">Your devices</h3>
        <DevicesPanel {...security} />
        {children}
      </Card>
    </AccountSection>
  );
}

export function EmailChangedBanner() {
  return (
    <p role="status" className="mb-6 rounded-card border-2 border-success bg-success-soft px-5 py-4 font-semibold text-success">
      ✓ Your new email address is confirmed. Use it the next time you sign in.
    </p>
  );
}
