/**
 * Copies text to the clipboard. Returns whether it worked, so the caller can say so honestly.
 *
 * The async Clipboard API needs a secure context and, in some browsers, a very recent tap. When
 * it refuses, fall back to selecting an off-screen field, which still works in those cases.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithSelection(text);
  }
}

function copyWithSelection(text: string): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  try {
    // Deprecated, but the only fallback that exists; used solely when the modern API refused.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
  }
}
