/**
 * Copying and sharing that works on phones too. `navigator.clipboard` is refused on iOS when the
 * tap came from a menu (the menu closes and takes focus with it) or the page isn't focused, so
 * copying falls back to selecting the text in a hidden field inside the same tap.
 */

/** A phone or tablet: a touch screen with no hover, where the share sheet is the natural way. */
export function isTouchDevice(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(hover: none) and (pointer: coarse)").matches
  );
}

/**
 * Copies with a hidden text field and the browser's own copy command. Runs synchronously, so it
 * still counts as part of the tap. The field goes inside `within` (an open menu or dialog) so a
 * focus trap doesn't pull focus away before the copy.
 */
function copyWithSelection(text: string, within?: Element | null): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  // 16px keeps iOS from zooming in; off-screen so nothing flashes.
  field.style.cssText =
    "position:fixed;top:0;left:-9999px;opacity:0;font-size:16px;pointer-events:none;";
  (within ?? document.body).appendChild(field);
  const active = document.activeElement as HTMLElement | null;
  try {
    field.focus({ preventScroll: true });
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    active?.focus?.({ preventScroll: true });
  }
}

/**
 * Copies text. Call it straight from the click or menu select (not after an await), so the
 * browser still sees the tap. Resolves to whether it worked.
 */
export async function copyText(text: string, within?: Element | null): Promise<boolean> {
  if (copyWithSelection(text, within)) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * On a phone, opens the share sheet (it has Copy, Messages, WhatsApp, Mail…); elsewhere, or if
 * there's no share sheet, copies. Call it straight from the tap.
 */
export async function shareOrCopy(
  link: { url: string; title?: string },
  within?: Element | null,
): Promise<ShareResult> {
  if (isTouchDevice() && typeof navigator.share === "function") {
    try {
      await navigator.share({ url: link.url, title: link.title });
      return "shared";
    } catch (error) {
      // Closing the sheet isn't a failure.
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Refused (e.g. no tap in progress): copying is still worth a try.
    }
  }
  return (await copyText(link.url, within)) ? "copied" : "failed";
}
