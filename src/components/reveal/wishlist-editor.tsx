"use client";

import { saveWishlistAction } from "@/app/reveal/[accessToken]/actions";
import { SubmitButton } from "@/components/ui/button";
import { FormMessage, TextAreaField } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { LIMITS } from "@/domain/limits";
import { formFeedback, useFormAction } from "@/lib/use-action";

interface WishlistEditorProps {
  readonly accessToken: string;
  readonly wishlist: string | null;
}

/** The participant's own gift hints, for whoever drew them. */
export function WishlistEditor({ accessToken, wishlist }: WishlistEditorProps) {
  const toast = useToast();
  const [state, formAction] = useFormAction(
    saveWishlistAction.bind(null, accessToken),
    (message) => {
      toast.success(message ?? "Wishlist saved");
    },
  );
  const { errors, values, message } = formFeedback(state);

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      <TextAreaField
        label="Your wishlist"
        name="wishlist"
        rows={4}
        // After a successful save the form keeps what was typed; `wishlist` is the saved value
        // from the server on the next load.
        defaultValue={values.wishlist ?? wishlist ?? ""}
        error={errors.wishlist}
        maxLength={LIMITS.wishlist}
        placeholder={"Sizes, colors, hobbies, things you'd never buy yourself…"}
        hint="Only the person who drew you can read this. Not the organizer, not anyone else."
      />
      <FormMessage>{message}</FormMessage>
      <div>
        <SubmitButton variant="secondary">Save wishlist</SubmitButton>
      </div>
    </form>
  );
}
