import { startTransition, type FormEvent } from "react";

/**
 * Runs a form action without React clearing the fields afterwards, so someone
 * who mistypes their password does not have to type their email again.
 */
export function keepFields(action: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
}
