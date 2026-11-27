# 6. Platform primitives and a strict Content-Security-Policy

## Context

The interface needs dialogs, toasts, form fields and buttons. Version 1 used shadcn/ui on Radix.

The app also wants a Content-Security-Policy strict enough to make injected markup inert: scripts
and stylesheets allowed only with a per-request nonce. Several popular UI libraries inject `<style>`
elements at runtime (for scroll locking, or to ship their own CSS), which such a policy blocks
unless each library is separately taught the nonce.

## Decision

Use what the browser provides and write the small remainder by hand.

- Dialogs are the native `<dialog>` element with `showModal()`.
- Toasts, fields, buttons and the dialog wrapper are a few hundred lines in `src/components/ui`.
- Styling is Tailwind with a closed set of design tokens.
- `motion` is the only UI dependency, used for the spring that unfolds the slip.

The policy is `script-src 'self' 'nonce-…' 'strict-dynamic'`, with stylesheets requiring the nonce
too. It is set in `src/proxy.ts`.

## Consequences

- Focus trapping, Escape handling, the inert background and stacking order are the browser's
  responsibility, and the browser gets them right.
- Nothing in the page injects styles, so the strict policy holds without exceptions for libraries.
- Fewer dependencies to update, audit and ship.
- Every page is rendered per request, because a prerendered page cannot carry a fresh nonce. For
  an app whose pages are all personal and dynamic anyway, that costs nothing.
- Inline `style` attributes are allowed, because animated elements are server-rendered with them.
  Styles cannot run code.
- Dialog transitions rely on `@starting-style` and `transition-behavior: allow-discrete`. Browsers
  without them still open and close dialogs correctly, just without the fade.
- More complex widgets (a combobox, a date-range picker) would be real work to build accessibly. If
  the app grows to need one, adopting a headless library for that widget is the right call.
