import { ConfirmEmailButton } from "@/components/account/confirm-email";
import { EmailSteps, LetterArt } from "@/components/account/email-steps";
import { ButtonLink } from "@/components/ui/button";
import { accountPath, findEmailChange } from "@/lib/account";
import type { Viewer } from "@/lib/auth";

/** Where the link sent to a new address opens, for members and staff. */
export async function ConfirmEmailPage({ viewer, token }: { viewer: Viewer; token: string }) {
  const change = await findEmailChange(viewer, token);
  return (
    <div className="mx-auto max-w-[620px] rounded-[20px] border-2 border-line bg-surface p-6 sm:p-10">
      {change ? (
        <>
          <LetterArt className="mx-auto mb-5 block w-[210px]" />
          <h2 className="m-0 mb-6 text-center text-[1.8em] leading-tight">Confirm your new address</h2>
          <EmailSteps at={2} />
          <dl className="my-7 grid gap-3 rounded-card bg-bg p-5">
            <div><dt className="text-muted">Now</dt><dd className="m-0 break-words font-semibold">{change.oldEmail}</dd></div>
            <div><dt className="text-muted">From now on</dt><dd className="m-0 break-words text-[1.15em] font-bold">{change.newEmail}</dd></div>
          </dl>
          <ConfirmEmailButton token={token} />
          <p className="m-0 mt-4 text-center">
            <ButtonLink href={`${accountPath(viewer.role)}#security`} variant="ghost" size="sm">Not now</ButtonLink>
          </p>
        </>
      ) : (
        <>
          <h2 className="m-0 mb-2 text-[1.8em] leading-tight">This link doesn’t work here</h2>
          <p className="mb-6 text-muted">
            It has expired, was already used, or belongs to another account. You are signed in as{" "}
            <strong className="break-words text-fg">{viewer.email}</strong>. You can ask for a new link in your account.
          </p>
          <ButtonLink href={`${accountPath(viewer.role)}#security`}>Open my account</ButtonLink>
        </>
      )}
    </div>
  );
}
