# Design system

The frontend uses one small set of tokens and components so every page looks and behaves the same. Tokens live in `frontend/tailwind.config.js`; base styles and shared classes live in `frontend/src/index.css`; components live in `frontend/src/components/`.

**Rule of thumb:** build a page from the components below. Reach for raw Tailwind classes only for layout (grid, flex, spacing) and use the semantic colour names, not arbitrary colours.

## Tokens

| Token | Value | Use |
|---|---|---|
| `brand-50 … brand-950` | The university's brown. `brand-700` = `#7a5c1c` | The only accent colour: primary buttons, links, selected menu item, focus ring. `brand-700` on white is 6.2:1 (WCAG AA for all text sizes). |
| `primary-*` | Alias of `brand-*` | Kept so older class names still work. Use `brand` in new code. |
| `slate-*` | Tailwind slate | Text (`slate-900` body, `slate-600` secondary, never lighter than `slate-500` for text), borders (`slate-200`), table headers (`slate-50`). |
| Status colours | green, amber, red, sky | Only for status: accepted / success, pending / warning, rejected / error / destructive, information. Always paired with text, never colour alone. |
| `canvas` | `#f6f5f2` | Page background behind cards. |
| `shadow-card`, `shadow-overlay` | Two shadows | Cards and tables; dialogs, menus and toasts. No other shadows. |
| `rounded-lg` / `rounded-xl` | 8 px / 12 px | Controls and buttons / cards and dialogs. |
| `z-header` 700, `z-drawer` 900, `z-dialog` 1000, `z-toast` 1100 | Stacking order | Fixed layers only; don't invent other z-indexes. |
| Font | System UI stack, base 16 px | Page title `text-2xl font-bold`, section title `.section-title` (`text-lg font-semibold`), body `text-sm`/`text-base`. |

Motion: transitions are short colour/opacity changes only. `prefers-reduced-motion` turns them off globally.

## Base styles (`index.css`)

- One global focus style: every focusable element shows a 2 px `brand-600` outline on `:focus-visible`. Don't remove outlines in components.
- `.card`, `.card-body`: white surface, `slate-200` border, `shadow-card`, `rounded-xl`.
- `.section-title`: the heading inside a card or section.
- `.field-label`, `.field-hint`, `.field-error`: the parts of a form field.
- `.control`: inputs, selects and textareas (40 px tall, `slate-300` border, brand focus). `aria-invalid="true"` turns the border red.
- The date picker (react-datepicker) is themed to match these tokens.

## Components

| Component | File | Notes |
|---|---|---|
| `Button` | `ui/Button.jsx` | Variants `primary`, `secondary`, `ghost`, `success`, `danger`, `danger-ghost`; sizes `sm` (32 px) and `md` (40 px). `loading` shows a spinner and disables it, which prevents double submits. Labels never wrap. |
| `TextField`, `SelectField`, `TextAreaField`, `Field` | `ui/Field.jsx` | A visible label tied to the control, optional hint, error linked with `aria-describedby`, `aria-invalid`, and a red `*` for required fields (outside the label, so the accessible name stays clean). `labelHidden` keeps the label for screen readers only (search boxes). |
| `Card` | `ui/Card.jsx` | Section with an optional `h2` title, description and actions. |
| `Notice` | `ui/Notice.jsx` | Inline message: `info`, `success`, `warning`, `error`. Errors are announced (`role="alert"`). |
| `Tabs` | `ui/Tabs.jsx` | WAI-ARIA tabs: arrow keys, Home/End, only the selected tab in the tab order. Scrolls sideways on small screens. |
| `Dialog` | `ui/Dialog.jsx` | Modal with focus trap, Escape, focus restore and an initial focus target. |
| `useConfirm`, `useToast` | `ui/FeedbackProvider.jsx` | Confirmation dialog (`alertdialog`, focus starts on Cancel) before every destructive action; toasts for results, announced politely (errors assertively). |
| `DataTable` | `ui/DataTable.jsx` | Table with a caption, header cells with `scope`, and horizontal scroll inside its own frame on narrow screens. |
| `DayGrid`, `EmptyCell` | `ui/DayGrid.jsx` | Facilities × 8 periods with a sticky first column. Empty cells show a faint dash and a screen-reader word ("Free", "Closed", "Past"). |
| `FilterChips` | `ui/FilterChips.jsx` | Single-choice filter as toggle buttons with counts. |
| `StatusBadge` | `ui/StatusBadge.jsx` | Pending / accepted / rejected / withdrawn: colour + dot + word. |
| `LoadingSpinner`, `ErrorState`, `EmptyState`, `QueryView` | `ui/LoadingSpinner.jsx`, `ui/States.jsx` | Every list shows one of loading, error (with *Try again*), empty or data. |
| `PageHeader` | `layout/PageHeader.jsx` | Page `h1` (defaults to the route's title), description, actions and an optional back link. |
| `AppLayout` | `layout/AppLayout.jsx` | Header, role menu (drawer below 1024 px), Account and Sign out. Sets the browser tab title. |

## Patterns

- **One primary action per view.** Other actions are `secondary` or `ghost`.
- **Row actions in tables and lists** are `ghost` / `danger-ghost`; the confirm dialog that follows uses the strong `danger` style.
- **Forms:** label above every field; errors under the field in plain language, shown after submit; the submit button shows `loading`.
- **Pages:** title and one-line description from `PageHeader`; content in cards; nothing wider than the screen on a 390 px phone except a table's own scroll area.
- **Long lists with a form:** the form opens in a `Dialog` from the chosen row or card, never below the list.
- **Menu sections** (`MenuGroup`) must not look like page links: small capitals, an arrow in front, a shaded panel around their pages while open.
- **Navigation:** menu entries, page titles and home shortcuts all come from `app/routes.js`, so they always match.
- **Text:** say what happened and what to do next ("This period has already started"), never show raw server errors or codes.
