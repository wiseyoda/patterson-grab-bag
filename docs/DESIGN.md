# Design

The visual system and the writing voice, and the reasoning behind both. The tokens themselves
live in `src/app/globals.css`; this document explains what they are for.

- [The idea](#the-idea)
- [Color](#color)
- [Type](#type)
- [Shape and space](#shape-and-space)
- [Motion](#motion)
- [Components](#components)
- [Voice](#voice)
- [Accessibility](#accessibility)

## The idea

A Secret Santa draw is names on slips of paper, pulled out of a hat. That is the picture
everybody already has, so it is the only picture the application uses.

**A slip of notepaper with a name written on it in pen** appears in exactly three places: scattered
on the home page, lying on the table on the organizer page (face up before the draw, turned face
down by it), and in a participant's hands, folded, then unfolded to show who they drew. Everything
else is quiet so that the slip can be the thing people remember.

There is no hat, no snow, no emoji and no red-and-green stripe. The app is used in December but it
should not look like a greeting card.

## Color

The palette comes from the same picture: white notepaper, blue-black pen ink, a dark green
tablecloth, and one berry-red accent.

| Token                            | Light                             | Dark                              | Used for                                                         |
| -------------------------------- | --------------------------------- | --------------------------------- | ---------------------------------------------------------------- |
| `paper`                          | `#f3f6f4`                         | `#0b1b16`                         | Page background: a cool white, not cream                         |
| `surface`                        | `#ffffff`                         | `#11261f`                         | Fields, dialogs, raised panels                                   |
| `sunken`                         | `#e8efeb`                         | `#08140f`                         | Hover states, inset notes                                        |
| `line` / `line-strong`           | `#d2ddd7` / `#a9bbb2`             | `#20392f` / `#3a584c`             | Dividers and control borders                                     |
| `ink` / `ink-soft` / `ink-faint` | `#10231d` / `#3a4d45` / `#586b62` | `#e8f0eb` / `#b6c7be` / `#8fa398` | Text, in three weights of emphasis                               |
| `accent`                         | `#1b4d3e`                         | `#8fd3b4`                         | Primary actions, links, progress, "opened"                       |
| `berry`                          | `#ad1f2c`                         | `#f4838b`                         | Errors and destructive actions; the pen underline                |
| `table`                          | `#0f2a22`                         | `#143329`                         | The tablecloth panels                                            |
| `slip`, `pen`                    | `#fffdf7`, `#1c2a52`              | same                              | Paper and ink. These do not change in dark mode: paper is paper. |

Tailwind's stock palette is removed in `globals.css` (`--color-*: initial`), so a color that is not
in this table cannot be used by accident.

**The tablecloth scope.** Anything inside an element with the class `on-table` (the draw panel, the
whole participant page) sees the ordinary tokens re-pointed at tablecloth colors. Shared components
need no dark variants of their own: a primary button placed on the table simply becomes
paper-colored. This is the one piece of cleverness in the stylesheet and it removes a great deal of
duplication.

All text and control colors meet WCAG AA contrast against the backgrounds they are used on, in
both modes. That is checked by axe in the browser tests, not asserted here.

## Type

Two typefaces, each with one job.

**Bricolage Grotesque** sets the entire interface. It is a variable grotesque with an optical-size
axis: at heading sizes its details (the notched joins, the slightly condensed capitals) give the
page character, and at body sizes it settles into a plain, legible sans. One family doing both jobs
keeps the page calm.

**Caveat** is handwriting, and is used only for names written on slips. It never appears in the
interface proper. If it showed up on a button it would stop meaning "this was written by a
person".

| Role            | Size                                | Weight | Tracking   |
| --------------- | ----------------------------------- | ------ | ---------- |
| Display (home)  | `clamp(2.5rem, 6vw + 1rem, 4.5rem)` | 600    | `-0.035em` |
| Page title      | `clamp(2rem, 4vw + 1rem, 3.25rem)`  | 600    | `-0.03em`  |
| Section heading | `1.5rem`                            | 600    | `-0.02em`  |
| Body            | `1rem`, line height 1.55            | 400    | 0          |
| Supporting      | `0.875rem` to `0.9375rem`           | 400    | 0          |

Headings use `text-wrap: balance` and paragraphs `text-wrap: pretty`. Prose is held to about 65
characters a line (`max-w-prose`). Numbers that update in place use tabular figures.

Fonts are downloaded at build time and served from the app's own origin, so no request goes to a
font service at runtime.

## Shape and space

- **Corners.** Controls are `0.625rem`, panels `1rem`, and slips `0.1875rem`, because cut paper has
  sharp corners. Three radii, each meaning something.
- **Sections are separated by space and hairlines, not boxes.** A page of identical rounded cards
  flattens the hierarchy. A box is used only where something genuinely is a contained object: a
  form you fill in, the notice about your link, the tablecloth.
- **Shadows** are reserved for things that are physically above the page: slips on the table,
  dialogs, toasts.
- **Width.** The organizer page is one column at `48rem`. It is a list and a few actions; a
  second column would only add travel.
- **Touch targets.** Buttons and fields are 44 pixels tall. The compact controls inside list rows
  are 36, with space around them.

## Motion

Motion is used where it shows what changed, and nowhere else.

| Moment                           | Motion                                                                                         | Why                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Home page loads                  | Slips drop onto the table, staggered                                                           | The single decorative animation in the app                   |
| Names are drawn                  | Every slip turns face down, staggered                                                          | It is literally what just happened: the names are now hidden |
| A participant unfolds their slip | The top half swings up on its fold; the name is wiped in left to right; the underline is drawn | The one moment worth savoring                                |
| A dialog opens                   | Fades and rises 12px (slides up as a sheet on phones)                                          | Shows where it came from                                     |
| Progress bars                    | Width eases to the new value                                                                   | Shows that the number moved                                  |

There are no hover lifts, no scroll-triggered reveals and no looping decoration. All of it is CSS
(the slip's spring is a `linear()` easing curve sampled from a damped spring), so with
`prefers-reduced-motion` every animation and transition collapses to a single frame.

## Components

The primitives are in `src/components/ui`. There is no component library underneath them
([why](decisions/0006-platform-primitives-and-strict-csp.md)).

- **`Button`**: `primary`, `soft` (a tinted primary for actions repeated down a list), `secondary`,
  `quiet`, `danger`. `pending` shows a spinner and blocks repeat presses. `SubmitButton` reads its
  form's pending state.
- **`TextField`, `TextAreaField`, `SelectField`**: label, control, hint and error wired together
  with `aria-describedby` and `aria-invalid`. Labels are always visible.
- **`Dialog`**: the native `<dialog>` element, so the browser supplies the focus trap, Escape, the
  inert page behind, and top-layer stacking. A centered panel on wide screens, a bottom sheet on
  phones. Entry and exit are CSS transitions (`@starting-style`, `allow-discrete`).
- **`Toast`**: short messages in a persistent live region. A confirmation leaves after three and a
  half seconds. An error stays until dismissed, because it may say something that has to be
  acted on, and one raised while a dialog is open appears inside that dialog, above its content:
  the browser makes everything outside a modal dialog inert and dims it, and on a phone the
  sheet would cover the usual spot.
- **`Slip`**: the paper slip. Ruled line, a hair of paper grain (an inline SVG noise filter), a
  shadow, and a tilt.
- **`LocalTime`**: an instant in the viewer's own time zone, without a hydration mismatch.

## Voice

The interface speaks plainly, in the second person, like a capable friend helping you run this.

- **Sentence case** everywhere, including buttons and headings.
- **Buttons say what happens.** "Draw names", "Save wishlist", "Delete forever". Never "Submit" or
  "OK".
- **The same words all the way through.** The button says "Draw names", the heading then says
  "Names are drawn", the toast says "Names drawn". The vocabulary is small on purpose: _exchange_,
  _people_, _draw_, _slip_, _link_, _wishlist_, _keep apart_.
- **Errors say what happened and what to do next.** "Ada is kept apart from everyone they could
  give to. Remove one of their exclusions." They do not apologize and are never vague.
- **Empty states point at the next action.** "Nobody yet. Start with yourself, then add everyone
  else."
- **Explain consequences before irreversible actions**, in the confirmation itself: who keeps the
  name they saw, who needs telling, what stops working.
- **A little warmth, in one or two places.** "Names in a hat, minus the hat." "Shh, Sam." It is a
  gift exchange, not a tax return. But never at the cost of clarity, and never in an error.
- **Singular "they"** for participants. The app does not know anyone's pronouns.

## Accessibility

Built in rather than checked afterwards:

- Semantic structure: one `h1` per page, real lists, real buttons and links, labeled regions.
- Everything works from the keyboard, with a visible focus ring. Tested.
- The slip's contents are announced through a live region; screen-reader users get the result
  without the animation.
- Color is never the only signal: statuses pair an icon with words.
- Both color schemes pass automated WCAG 2.2 AA checks on every screen and state.
- Layouts reflow down to 320 pixels wide and tolerate 200% text zoom.

What automated checks cannot establish, such as whether the reading order makes sense with a
screen reader or how the page behaves under voice control, has not been verified with real
assistive-technology users.
