# Device app design guidelines

These guidelines define the default design direction for the patient-facing
device app. They are the baseline for new screens and for changes to existing
screens. They do not apply to the caretaker-facing companion app, which has a
different audience and interaction density.

The current application is the primary reference. Preserve a screen's
established visual language unless a task explicitly asks for a broader
redesign. When these guidelines and an existing safety-critical interaction
conflict, preserve the safer behavior and document the exception.

The [interactive device catalog](http://localhost:3203/design-system) includes
the [everyday design rules](http://localhost:3203/design-system#Regeln) and
working examples with local data. The [pattern guide](../../docs/designsysteme.md)
explains how the two apps differ and how to add examples.

## Product experience

- Design for older people and people who may have reduced vision, hearing,
  memory, or motor precision.
- Keep the experience calm, clear, respectful, and adult. Avoid both clinical
  coldness and childish decoration.
- Give each screen one obvious purpose and one clearly dominant next action.
- Keep orientation visible through self-explanatory content and an obvious
  route back to the main menu or previous level. Do not add a separate feature
  header solely to repeat the app name.
- Prefer recognition over recall. Show the available choices instead of
  requiring the person to remember commands, symbols, or earlier state.
- Give immediate, plain-language feedback after an action. For failures, state
  what happened and what the person can do next.
- Do not expose technical identifiers, internal status codes, configuration
  details, or raw service messages in the patient interface.
- Photo and video captions must use the optional description edited in the
  Companion app. Never display a file name or a legacy caption generated from
  one. Without a description, show only the media position. Place a configured
  description in the navigation's centered title slot above the position,
  using `ContentNavigation.statusTitle` to bound longer titles to two lines.

## Senior UX principles for people with little computer experience

The intended experience is: "I understand what I can do and am not afraid of
making a mistake." Apply these principles to new and changed patient flows as
far as practical. Age alone does not imply reduced ability: consider digital
experience, vision, hearing, motor precision, and memory separately. Preserve
individual preferences and explain any necessary exception in the change.

- Keep one clear purpose and a dominant next action per screen. Use familiar
  everyday tasks, visible choices, and contact photos with names; do not require
  remembered commands or knowledge of computer conventions.
- Label important actions visibly, including menu access, starting a voice
  conversation, ending it, and restoring a minimized call. An `aria-label` or
  hover tooltip does not replace a visible label for a sighted touch user.
- Keep navigation, help, and choice ordering predictable. Do not reorder
  controls based on frequency of use or move the current selection during a
  background refresh.
- Give immediate visible feedback, explain waiting, and prevent repeated
  submission. Errors describe a useful next action in everyday German and
  preserve choices and input where safe.
- Prefer undo and safe cancellation for reversible actions. Use confirmation
  only for consequential actions that cannot otherwise be made safe; avoid
  routine confirmation fatigue.
- Let the person set the pace. Keep essential feedback until acknowledged or
  until its durable result is clearly visible. Avoid unnecessary timeouts and
  provide visible pause/resume controls for automatically advancing content.
- Combine speech with visible text and touch alternatives. Make listening,
  answering, connecting, and microphone-off states explicit; keep ending or
  pausing the interaction easy to find.
- Use adult, respectful language and preserve independence. Keep technical
  setup separate from everyday use, with transparent caregiver assistance.
- Follow the device app's [type scale](#typography) and [touch target sizes](#controls-and-interaction).
  Keep larger controls and text where established. Check physical readability
  and reach on the actual device at the intended viewing distance.
- Check contrast against the rendered background, including overlays on images.
  Require at least 4.5:1 for text below 24 CSS px and 3:1 from 24 CSS px up.
  Do not communicate essential meaning through color or sound alone.
  Support visible keyboard focus and simple taps without requiring dragging,
  swiping, long presses, or double taps in the default patient flow.
- Validate with people who have little computer experience: observe a concrete
  everyday task without first explaining the interface, including error
  recovery and recognizing completion. Repeat after a few days when possible.
  Distinguish source review, browser checks, hardware checks, and user tests;
  do not claim that one substitutes for the others.

Reference: [W3C older users](https://www.w3.org/WAI/older-users/) and
[WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Interaction model

- Touch is the primary input. An optional external controller must be able to
  operate the complete patient interface with exactly four semantic actions:
  `Menü (zurück)`, `Links`, `Rechts`, and `Auswählen`.
- External controller navigation is disabled by default and is enabled only by
  the corresponding setting in the Companion app. A normal keyboard always
  works. Show the selection during keyboard navigation or when a hardware
  controller is enabled. Touch alone keeps the highlight hidden. Navigation is
  visible by default, with or without an external controller, so sequences stay
  reachable by touch. Photo and video navigation also stays available during a
  slideshow. Normal touch activation and the visible hierarchical `Zurück`
  action remain available independently.
- The top-left `Zurück` moves one hierarchy level up. Left and right move the
  visible selection in a stable visual order. `Auswählen` opens or activates
  the selected item. Reaching either end of a sequence must not wrap around
  unexpectedly.
- While external controller navigation is enabled, every controller-operable
  screen needs one clearly visible selected item. Selection must never move to
  hidden, clipped, disabled, or off-screen content.
- Touch, controller, and voice must invoke the same semantic action handlers.
  Do not maintain separate behavior by simulating clicks for controller or
  voice input.
- For voice control, use the visible action names and offer only actions
  available in the active view. Distinguish an item (`Nächstes Foto`), a
  whole page (`Nächste Seite` in the main menu) and a hierarchy change
  (`Eine Ebene zurück`). At a boundary, explain why the selection stays put.
  Ask about ambiguous targets before acting. Confirm only a successful result.
- Always provide a touch and four-key path when the assistant is off or
  unavailable. Show listening, responding and microphone-off states in text
  and keep `Gespräch beenden` reachable. See the
  [voice action contracts](../../docs/sprachassistent.md#dynamischer-bildschirmkontext-in-react).
- While voice control continues after a safe visual action, reduce its modal to
  the compact top-right listening/status control so it does not obscure the
  newly opened content. Expanding or closing that control must remain directly
  available. End the voice session before an action hands audio, camera, a call,
  or native embedded content to another feature.
- The Companion app owns the touch activation preference. Offer `Direkt öffnen`
  as the default, `Erst auswählen, dann öffnen` for people who benefit from an
  explicit selection step, and `Mit Doppeltipp öffnen` only as an optional
  individual preference. This setting affects touch only; controller input
  always moves a selection and confirms it with `Auswählen`.

### Content per page

| Patient view | Limit per page | When there is more |
| --- | --- | --- |
| Guided task | One step, at most two short instruction sentences and one primary action | Split the task with `TaskStepper`. Keep essential safety information with the relevant action. |
| Choices with descriptive text | Up to three cards, as in news and providers | Show fewer if labels wrap. Open details separately and restore the selection on return. |
| Main menu | Up to eight app tiles in a 4 × 2 landscape grid | Continue in the same order on the next page. |
| Reading or daily list | One section that fits between the fixed controls at the current text size | Use `useReadingPages` for available height. Keep entries together where possible and make every line reachable. |

These are upper bounds for new and revised everyday screens. Reserve space
for navigation and status first. Offer visible `Zurück`, `Seite 2 von 5` and
`Weiter` for paginated content. Disable unavailable directions in place.
No manual scrolling, clipping or smaller type should be needed to finish.

### App flow and progressive disclosure

- Use `Main menu → Selection → Detail or action` as the default hierarchy when
  an app starts with a choice. Examples include choosing an instrument before
  playing it, a station before listening, or a contact before starting a call.
- Keep the selection level focused on comparing and choosing. Activating one
  item opens a separate detail or action screen; do not place the complete
  chooser and the full set of detailed controls on the same screen.
- On a detail or action screen, `Zurück` returns to the preceding selection and
  preserves the current choice. A second `Zurück` returns to the main menu.
- Prefer one additional, predictable hierarchy level over a crowded screen.
  Each level must still have one clear purpose and an obvious next action. Add
  a visible title only when the content does not identify the current context
  clearly enough by itself.
- Skip the selection level only when there is exactly one available target or
  the app performs one immediate action with no meaningful choice.

### Feature headers, activation, movement, and biography apps

- Do not render a separate feature header by default. A header is justified
  only when it adds information or an action that is essential to the current
  task and is not already communicated by the content or navigation. An
  eyebrow, repeated app title, decorative icon, introductory sentence, source
  count, or generic refresh action is not sufficient justification.
- When a short title is necessary for orientation, prefer the compact,
  single-row title strip used for “Ausmalbild wählen” in the painting app. Keep
  the inline `ReturnButton` and the title on the same vertical level, make the
  strip only as tall as the back control requires, and use an equally wide
  spacer on the opposite side when the title must remain truly centered. Do
  not add an eyebrow, icon, description, status, or action to this strip.
- Let automatically updating apps refresh in the background. Offer a manual
  retry action in an error or empty state instead of reserving permanent screen
  space for a refresh button.
- Keep the activation and biography screens focused directly on their current
  content without a separate feature header.
- Present the activation selection content directly on the app canvas without
  a surrounding card border, card background, or card shadow.
- Keep the gentle-movement content header because it provides exercise context
  and contains the optional camera-coach action.
- Structure the movement coach as `Selection → Preparation → Camera session`.
  Keep the selection focused on the camera exercises and omit separate feature
  headers as well as an “Übungen ohne Kamera” branch. Activating an exercise
  opens its preparation page; start the camera only from that page.
- Put static instructions, sitting or standing guidance, and safety information
  on the preparation page. Keep the running camera session limited to live
  feedback, progress, pausing, and camera states so it remains calm and focused.
- Use one large, text-free raster illustration per movement-coach exercise.
  The pose must communicate the movement at a glance, use an adult visual
  language, and remain readable against the dark card surface.

## Visual language

### Color

- Keep the existing dark, neutral canvas and device tokens from
  `src/scss/_device-ui.scss` as the default shell. Do not introduce a second global theme in a
  feature stylesheet.
- Use strong light-on-dark contrast for primary text. Secondary text must still
  remain readable; do not use low-opacity copy for essential information.
- Keep semantic color meanings stable: blue for focus and information, green
  for success or confirmation, amber for caution, and red for danger or urgent
  states. Never rely on color alone to communicate a state.
- Reserve colorful gradients mainly for app identity, such as main-menu icons.
  Controls and alerts should use their interaction or semantic color instead
  of decorative gradients.
- Prefer existing theme tokens, CSS custom properties, or a nearby component's
  established variables over new hard-coded colors. If a color is reused
  across screens, promote it to a shared token instead of copying the value.

### Typography

- Use `DeviceUI/ScreenTitle` for screen and selection headings, including titles
  in `PatientScreen` and `ScreenState`: centered, weight 800, responsive
  `clamp(2rem, 4vw, 3.5rem)`. Preserve semantic heading levels with `as`.
  Feature styles may set surrounding spacing, but must not override its type.

- Use the system font stack defined in `src/scss/global.scss`. Do not add a new
  typeface for a single feature.
- Use `$patient-text-min` (1.25rem) as the minimum for everyday text, including
  button labels, hints and status messages. Start longer reading passages at
  `$patient-text-reading` (1.5rem). With a 16 CSS px root these are 20 and
  24 CSS px. Keep these rem values as lower bounds in responsive `clamp()`
  rules so `html[data-large-text]` can scale them.
- Set reading paragraphs flush left with a line height of 1.5 and a maximum
  width of 60ch. Wrap long names and words. Shorten authored instructions or
  paginate full content before reducing space for readable text.
- Keep headings short, sentence case, and visually distinct. Avoid long lines,
  all-caps paragraphs, thin font weights, and dense blocks of text.
- Use tabular numerals for clocks, timers, medication times, and other values
  whose changing width would move the layout.

### Shape, spacing, and depth

- Reuse the spacing scale exposed through `src/scss/_meta.scss` and the radii
  already used by the surrounding screen. Typical controls and surfaces use
  clear rounded corners rather than sharp or pill-shaped containers everywhere.
- Leave generous space between unrelated actions. A visually compact layout is
  not a goal if it increases accidental taps or makes the reading order unclear.
- Use shadows only to establish hierarchy for floating or modal content. Avoid
  weak glass effects, excessive glow, and decoration that reduces contrast.
- Use named imports from `@tabler/icons-react` and render them with the
  `AppIcon` component from `DeviceUI`. It scales with the text and keeps
  decorative icons out of the accessibility tree.

## Layout and navigation

### Top-left back button

- Every patient screen with a parent view has exactly one `ReturnButton` in
  the upper-left corner. Keep its left arrow and visible `Zurück` label in
  place across pages. Reuse the host's button when it already provides one.
- A tap, Menu or Escape returns one level and restores the previous selection
  and page. The bottom `Zurück` moves within the sequence. In the
  [album example](http://localhost:3203/design-system#Standardflow), the top
  button leaves the album and the bottom button shows the previous photo.

### Navigation within a screen

- Use `StandardFlow` for full-screen sequences. The bottom bar shows `Zurück`,
  a centered description and position, and `Weiter`. Enter selects the
  highlighted item. Preserve a clear action label for a final confirmation
  or a task such as revealing a quiz answer.
- Use `DeviceShortcuts` to bind a collection to its existing handlers.
  The active layer owns the shortcuts. Keep native text editing, Tab order
  and focus restoration intact. Reserve disabled directions at boundaries.
- Use `ChoicePanel` with `ChoiceNavigation` for collections. The panel keeps the
  header and footer in view while the selected card scrolls into view.
  Arrows move the selection. Only Select or a tap should start playback,
  dial a contact or begin an exercise.
- For a screen with several independent actions, let arrows move the visible
  focus across all enabled controls. Set `controllerEnabled={false}` on its
  `ContentNavigation` so paging participates in focus order. Select activates
  the focused control. Keep the upper-left return action assigned to Menu.
  Single actions, live views and decision dialogs need no empty pagination.
- Use `useReadingPages` for a long list within a day. Show its section number
  and finish the list before advancing the date. Use the same reading order
  for touch and controller input.
- With four keys, `DeviceFieldEditor` opens a draft for an editable field.
  Confirm explicitly or discard it with Menu. Keep native typing available
  when entering by Tab or pointer. For a canvas, `PointPicker` lets arrows
  adjust one axis at a time and Select confirms each coordinate.
- See the [four-key checklist](vier-tasten.md) for screen-specific checks.
- The primary reference device is a 12-inch, 1920 × 1080 landscape touchscreen.
  The same hierarchy, physical legibility, and touch comfort must survive on
  smaller and larger landscape displays; do not optimize only for that pixel
  resolution.
- Treat the device app as a landscape, full-screen kiosk experience. Use
  `100dvh`, flexible grids, and bounded page regions instead of assuming a
  single pixel resolution.
- Keep global or navigational controls in stable positions. Reuse
  `ReturnButton` for returning from a full-screen app and preserve the main-menu
  control managed by `Wrapper`.
- When enabled by the Companion configuration, keep the compact voice-chat
  microphone action in the stable top-right corner. It starts the existing
  device assistant and must remain below warnings, calls, and other critical
  overlays.
- Configure Movement Coach announcements in the Companion app, not in the
  patient flow. Keep the immediate, offline system voice as the default; an
  optional network TTS voice must fall back to it automatically and disclose
  clearly on the preparation screen that the voice is AI-generated.
- Present the Movement Coach speech source as one explicit choice between the
  tablet's internal speech synthesis and the supported cloud TTS models. Show
  only voices compatible with the selected model and keep speed configurable.
- Use the existing main-menu tile pattern for top-level destinations. A tile
  needs a recognizable icon and a short German label; supporting text is
  optional and must not carry essential meaning by itself.
- Keep the primary content in one obvious region. Reduce, reorganize, or
  paginate content that does not fit instead of adding patient-facing scrolling.
- Use responsive grids based on `auto-fit`, `minmax()`, and `clamp()` before
  adding many device-specific breakpoints.
- Do not cover critical status, call, medication, or alert surfaces with feature
  controls. Preserve the existing global priority and overlay behavior.

## Controls and interaction

- Reuse `AccessibleButton` for prominent device-app actions and `ReturnButton`
  for the standard back action. Reuse `DeviceUI` components when an existing
  component already matches the interaction.
- Use `$touch-target` (5.5rem) for everyday button height and at least
  `$touch-target-prominent` (7rem) for primary actions. Leave at least
  `$space-2` (0.75rem) between action buttons. At the default root size these
  correspond to 88, 112 and 12 CSS px. Reserve `$touch-target-settings` (3rem)
  for caregiver setup and maintenance.
- Pair unfamiliar icons with visible text. Icon-only controls are acceptable
  only for universally understood actions and still require an accessible name.
- Start with simple, abstract symbols from the Tabler Icons library
  for actions and object choices. Use a familiar symbol, make it large enough
  for the normal device-viewing distance, and retain a clear text label.
- More complex custom illustrations are an optional enhancement when they are
  explicitly requested or when a simple symbol does not communicate the choice
  clearly enough. In that case, show the complete object at high contrast,
  avoid cropping and non-essential scenery, and retain the text label. Export
  standalone object illustrations as true transparent PNGs with an alpha
  channel; do not bake white, cream, or checkerboard backgrounds into the file.
- Every interactive element needs visible default, focus, pressed or selected,
  disabled, loading, success, and error behavior where those states apply.
- Keep a clearly visible `:focus-visible` treatment. Support the keyboard roles
  already provided by `AccessibleButton`, and do not make hover or swipe the
  only way to reach an action.
- Use native controls and semantic HTML. Simulated controls must reproduce the
  expected keyboard, focus, and assistive-technology behavior.
- Prevent repeated submission while an action is pending. For irreversible or
  externally visible actions, make the consequence clear in the action label.
- Avoid confirmation dialogs in normal patient flows. Actions should happen
  immediately; require confirmation only when an explicitly safety-critical or
  irreversible operation cannot be made safe through another design.
- Motion should explain a state change, not decorate idle screens. Respect
  `prefers-reduced-motion` and the Companion app's `Bedienung → Animationen
  reduzieren` setting (`deviceUi.reduceMotion`) when adding non-essential
  animation. Either preference disables device animations; the Companion
  setting must never override the operating system's reduced-motion preference.
  Global CSS handles both the media query and `html[data-reduced-motion]`;
  JavaScript animations use `prefersReducedMotion()` or `useReducedMotion()`.

## Unified component catalog

The device app uses Tailwind CSS 4 through Vite. Its local shadcn-style
components combine React Aria with the device tokens in `src/tailwind.css`.
Use the public components for actions and fields. Keep layout and specialized
media styles in the feature's SCSS module.


`ScreenTitle` (`src/components/DeviceUI/ScreenTitle.tsx`) is the shared screen
and selection heading. It owns heading typography and wrapping without adding
a header container. Use it inside existing layouts; do not add redundant titles.

`Unified component` means a canonical, reusable interface building block with
one stable responsibility. A component does not become unified merely because
it lives in `src/components/`. Feature screens, data providers, schedulers, and
domain-specific overlays remain feature components unless this catalog names
them explicitly.

Patient-facing screens import these components from the single public module
`@/components/DeviceUI`. The original component files remain implementation
details or compatibility entry points; features should not depend on their
historical folder placement.

| Need                                             | Canonical component or pattern                                                                       | Required use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Patient-facing action                            | `AccessibleButton`                                                                                   | Use for prominent device actions. Its `back`, `previous`, `next`, and `enter` roles connect the visible control to the four controller actions. Use only the semantic `neutral`, `primary`, `confirm`, and `danger` intents and the shared `busy` state. Visible patient buttons use the shared slightly rounded rectangle and four-pixel border; feature styles may vary size and semantic color, but not introduce pill buttons or thinner borders. The optional `appearance="light"` is reserved for controls placed on an intentionally light activity canvas; it must be enabled explicitly and must not change the app-wide default.                                                                                 |
| Related actions                                  | `ActionGroup`                                                                                        | Group the primary action with optional alternatives. Keep one obvious primary action and use `danger` only for a genuinely destructive or terminating action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| One hierarchy level up                           | `ReturnButton`                                                                                       | Use for the visible `Zurück` action on full-screen patient views. Supply a precise accessible destination label, but keep the visible label `Zurück`. Do not create another arrow-back button.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Full-screen sequence | `StandardFlow` | Combines the upper-left return action, optional task action, bounded content and bottom navigation. |
| Keyboard selection | `DeviceShortcuts` | Bind back, previous, next and enter to the screen's semantic actions. |
| Choice screens | `ChoicePanel`, `ChoiceNavigation` | Keep actions separate from card selection and show the position. |
| Long lists | `useReadingPages` | Traverse visible sections before the next date. |
| Four-key editing | `DeviceFieldEditor`, `PointPicker` | Edit a value or place a point without a physical keyboard or pointer. |
| Bounded previous/next navigation | `ContentNavigation` | Use for pages, slides, dates and items. Place the description above the position in the middle. Both buttons stay visible and disable at their boundaries. Keep the sequence available by touch, including during slideshows. |
| Guided multi-step task                           | `TaskStepper`                                                                                        | Use for a bounded sequence of instructions or exercises. It standardizes `Schritt n von m`, `Zurück`, `Weiter`, and the final `Abschließen` action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Full-screen patient view                         | `PatientScreen`                                                                                      | Use as the shared shell when a feature owns its full screen. It provides content, footer, and optional header and `ReturnButton` regions without owning feature navigation or data. Leave the header region unused unless it meets the feature-header rule above; when a title is necessary, use the compact single-row title-strip pattern from the painting app.                                                                                                                                                                                                                                                                                                                                                         |
| Two-column detail view                           | `SplitDetailLayout`                                                                                  | Use for patient-facing detail or playback views with one prominent visual on the left and one vertically centered content-and-action block on the right. Keep feature-specific sizing and styling in the feature; the shared layout owns the responsive split and narrow-screen stacking.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Loading, empty, offline, error, or success state | `ScreenState`                                                                                        | Use instead of feature-specific spinners and message cards. Supply a short title, optional explanation, and at most one recovery action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Selectable content                               | `SelectableCard` and `SelectableGrid`                                                                | Use for contacts, playlists, videos, modes, stations, or similar choices. The component owns its surface, focus, selected, disabled, and media treatment; the parent owns ordering and activation behavior. Images use the complete width of the media region above the text without a separate inner corner radius; the card clips them to its outer top corners. Use `mediaFit="contain"` for complete-object illustrations that must not be cropped. Its controller selection border and `Ausgewählt` mark are shown during keyboard navigation or while the external controller is enabled; semantic selection may remain available to assistive technology. The same explicit light-canvas restriction applies to `appearance="light"`. |
| Compact visible state                            | `StatusIndicator`                                                                                    | Use for connection, progress, success, warning, or error state that belongs beside content. Always show text with the icon and semantic color.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Audio or video transport                         | `MediaTransportControls`                                                                             | Use for the applicable previous, play/pause, next, labeled seek backward/forward, restart, and stop actions. Keep global volume behavior in the existing volume components.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Video playback surface | `VideoPlayerControls` | Wrap YouTube or native video content in the shared playback surface. It owns large play/pause and 10-second seek controls, touch reveal, six-second auto-hide, keyboard/controller visibility, errors, and the back action. Do not add a fullscreen button: the device already presents the video within its full-screen app. Pass playback state and callbacks from the media adapter; keep data fetching and navigation in the feature. Photo-album previous/next navigation and captions remain visible. |
| Top-level app destination                        | The tile registry and grid in `src/components/MainMenu`                                              | Add an app to the existing menu definition and configuration flow. Do not build a second launcher, home grid, or competing app-card style. Show at most eight apps per page in a stable four-column by two-row landscape grid. Main-menu destinations are the deliberate exception to the standard filled control surface: keep the touch target transparent and borderless so the colored icon and label stand on their own, while focus and controller selection retain a clear outline. Long labels must wrap inside their fixed grid cell and must never resize or overflow the grid. Extract a shared tile component only when the same tile must be rendered outside the launcher.                                   |
| Caregiver settings page on the device            | `src/components/Settings/pages/SettingsPagePanel`                                                    | Use as the common heading, action, and content frame for every maintenance settings detail page. The surrounding `Settings` shell owns navigation and maintenance state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Text entry on the touchscreen                    | `src/components/Settings/OnScreenKeyboard`                                                           | Use whenever the device must support direct text entry without a hardware keyboard. Do not add a feature-specific on-screen keyboard.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Caregiver forms, dialogs, loading, and callouts | `SettingsControls` exported from `@/components/DeviceUI` | Use `Button`, `TextInput`, `TextArea`, `Select` with native options, `Checkbox`, `Modal`, `InlineLoading`, and `Callout` for setup and diagnostics. Patient-facing full-screen states use `ScreenState`. |
| Grouped setup controls | `SettingsGroup` | Group related maintenance fields under a visible heading. Use `ScreenState compact` for a missing result inside a settings panel. |
| Volume control and feedback                      | `VolumeControl`, `usePlayerVolume`, and `DeviceControl` | Reuse the shared volume behavior and feedback. A media feature may provide contextual playback controls, but it must not implement a second global volume model.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Global warnings and notifications                | `Notifications`, `OfficialWarnings`, and the overlay order managed by `Wrapper`                      | Add new global status behavior through the existing orchestration. Feature pages must not render competing global alert layers or change their priority locally.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

`ReturnButton` and `ContentNavigation` currently live below `MainMenu` for
historical reasons, but they are application-wide components. Their location
does not limit their use to the main menu. Import them through `DeviceUI`.

Shared surface, text, semantic color, radius, touch-target, spacing, focus, and
reduced-motion values live in `src/scss/_device-ui.scss`. A feature stylesheet
may retain its decorative identity, but it must use these tokens when styling a
repeated interaction or shared surface.

The standard visible control is a rectangular surface with a small
`0.875rem` corner radius and a clear `0.25rem` border. Apply this geometry to
buttons, selectable cards, app tiles, and previous/next navigation. Preserve a
different shape only where the shape itself communicates the control, such as
a circular paint-color swatch.

### Component selection rules

Apply this order before writing new interface markup:

1. Reuse a canonical component from the table without copying its source or
   stylesheet.
2. If the meaning is the same, keep the same appearance. Do not add a variant
   merely to make the component match a feature theme or local layout idea.
3. If the behavior is feature-specific, keep the component beside that feature
   instead of prematurely adding it to the shared catalog.
4. Promote a feature component to this catalog only when it is used by at least
   two independent features, or when consistency is safety-critical, as with
   `Zurück` and controller navigation.

Before introducing a new unified component, search the repository for the same
interaction and document in the task why no catalog entry fits. If a
near-duplicate already exists, consolidate or extend it; do not leave both
versions active. A new unified component must replace the repeated pattern in
the same change and must be added to this catalog.

Unified components should own presentation, accessibility, and interaction
semantics, but not feature data fetching or business decisions. Pass labels,
state, and callbacks through typed properties. Keep navigation destinations and
API calls in the parent feature unless the component is explicitly the global
owner named above.

### Visual invariants and variants

A unified component must look and behave recognizably the same everywhere.
Its component stylesheet owns the following visual invariants:

- color roles, border, radius, shadow, and surface treatment;
- typography, icon size and icon position;
- internal spacing and minimum touch-target size;
- default, focus, selected, pressed, disabled, loading, success, and error
  states;
- labels and controller roles that carry a fixed navigational meaning.

A consuming feature may control only external layout such as placement,
available width, grid position, or surrounding space. A passed `className` must
not override the component's background, border, radius, typography, internal
padding, focus treatment, or semantic state colors. Decorative feature themes
belong around the unified component, not inside it.

New visual variants are exceptional. They are allowed only when the component
has a genuinely different semantic role that users must recognize everywhere,
such as a destructive action, and no existing component or state expresses
that meaning. A new variant must:

1. have a semantic name rather than a visual name, for example `danger` rather
   than `red` or `rounded`;
2. be implemented and documented centrally, with the same behavior in every
   feature;
3. include all relevant interaction and accessibility states;
4. replace any local versions of the same semantic treatment in the same
   change.

Do not add convenience variants such as `compact`, `large`, `soft`, `modern`,
`colorful`, or feature-named variants unless they describe an established,
application-wide semantic need. Prefer the default component. If content does
not fit, shorten or restructure the screen instead of shrinking or restyling a
standard control.

The following duplicate patterns are not allowed in new patient-facing work:

- a raw general-purpose `<button>` when `AccessibleButton` fits;
- a locally styled back arrow instead of `ReturnButton`;
- separate previous and next buttons instead of `ContentNavigation`;
- a custom spinner, callout, modal, checkbox, select, or text field when the
  corresponding `DeviceUI` control fits;
- local visual overrides or feature-specific skins for a unified component;
- another main-menu grid, global volume state, notification stack, or warning
  overlay inside a feature.

Small layout wrappers are not automatically components. Keep one-off grids,
spacing containers, and decorative surfaces in a feature stylesheet until they
have a stable shared meaning. This prevents both copied UI and an oversized
library of vague components such as `Box`, `Card2`, or `GenericPanel`.

## Language and content

- Patient-facing copy is German unless a task explicitly defines another
  language. Use short, concrete sentences and familiar words.
- Default to `Sie` in the patient-facing device app. Companion → Apps → Bedienung
  configures `deviceUi.addressMode` (`formal` / `informal`) per patient. Apply it
  consistently to authored screen copy and speech; never rewrite personal or
  external content. The companion app itself continues to use `du`.
- Label actions with what they do, for example `Anrufen`, `Erneut versuchen`,
  or `Zurück`, rather than generic labels such as `OK`, `Bestätigen`, or `Ja` when
  the outcome is not obvious.
- Keep instructions close to the control they describe. Prefer a short heading,
  one sentence of context, and the available action over a paragraph of prose.
- Error messages must not blame the person. Preserve entered choices when it is
  safe to retry.
- Medical information must remain descriptive and must not become diagnosis or
  treatment advice. Urgent and safety-critical wording takes priority over
  brand tone.

## Caregiver-only configuration

- Do not show technical settings as a normal item in the patient main menu.
  Main-menu contents, touch activation, controller behavior, voice behavior,
  and other everyday preferences belong in the Companion app.
- Prefer a Companion action that opens a clearly marked, time-limited
  maintenance mode on the device for a caregiver. Close that mode automatically
  after a short inactive period or when the caregiver exits it.
- Preserve an offline recovery path for pairing, network, and device repair.
  A suitable fallback is a documented long press on a fixed brand or status
  area followed by a caregiver PIN configured in the Companion app.
- Never use an unprotected invisible corner, an easy-to-trigger secret gesture,
  or a permanently visible settings tile as the only maintenance access.
- Caregiver controls may be less visually prominent, but they must still be
  accessible and must never weaken authentication or expose credentials.

## Implementation rules for future AI tasks

Before changing a visible screen:

1. Read this document and the nearest `AGENTS.md`.
2. Inspect the screen itself plus at least one neighboring screen that uses the
   same navigation or control pattern.
3. Identify existing components, theme tokens, and interaction states that can
   be reused.
4. Keep the change within the requested screen unless a shared component is the
   correct source of truth.

While implementing:

- Use `@/components/DeviceUI` components and co-located `*.module.scss` files, imported as
  `styles`, as required by `deviceapp/AGENTS.md`.
- Prefer class-based responsive styles over inline style objects.
- Do not add a UI dependency or create a second version of an existing shared
  control to solve a local styling problem.
- Keep decorative screen-specific themes possible for activities such as
  painting or music, but preserve navigation, focus, legibility, and semantic
  feedback across those themes.
- Do not perform an unsolicited global redesign while implementing a feature or
  bug fix.

## Design review checklist

For a user-visible change, verify the applicable items:

- A canonical component from the unified catalog is reused where applicable;
  any new shared component replaces the repeated pattern and is documented in
  the catalog.
- Unified components retain their canonical appearance; local styles affect
  only their external placement and available space.
- The screen has one clear purpose and an obvious primary action.
- Where a parent view exists, check the [top-left back button](#top-left-back-button)
  on the first and last pages. It must still work when paging back is disabled.
- Check compact and large landscape layouts with standard and large text
  (115%). Test long names, the last entry and both page boundaries. Verify the
  [page limits](#content-per-page), text size, contrast and wrapping.
- Primary actions are easy to tap without accidentally activating neighbors.
- Focus order follows the visual order and every action has a visible focus
  state and accessible name.
- The entire patient flow works with touch, with the four controller actions,
  and through the active screen's voice actions. Repeat with the assistant off
  and with an ambiguous request. Neither case should trigger an unintended action.
- Meaning does not depend on color, sound, hover, or an icon alone.
- Loading, empty, offline, success, and error states are covered where relevant.
- Copy is concise German, respectful, and free of technical implementation
  details.
- Existing global overlays and safety-critical flows still take priority.
- `npm run typecheck`, `npm run lint`, and `npm run build` are run for code
  changes. Documentation-only changes do not require the application build.

## Deliberate exceptions

Safety alerts, active calls, medication prompts, and guided activities may need
their own emphasis or visual environment. An exception is appropriate when it
improves recognition or safety, but it must retain the shared navigation,
legibility, focus, and interaction requirements above.

During film and photo-album video playback, the shared `VideoPlayerControls`
back and transport controls deliberately hide after
six seconds of inactivity, as requested for unobstructed viewing. A tap anywhere
on the film restores them without pausing. They stay visible while paused,
loading, on error, during keyboard use, and when external controller navigation
is enabled. The visible controls explain how to restore them.
