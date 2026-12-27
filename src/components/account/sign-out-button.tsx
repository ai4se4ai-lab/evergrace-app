import { signOut } from "@/actions/auth";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    <form action={signOut} className="mt-5">
      <Button type="submit" variant="outline">Sign out</Button>
    </form>
  );
}
