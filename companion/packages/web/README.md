# AvatarMediKi Companion Web

Caretaker-facing React/Vite application for managing AvatarMediKi patients,
pairing AvatarMediKi devices, configuring device apps, and viewing a connected
ANABOX smart medication plan.

```bash
corepack yarn dev:web
corepack yarn workspace @avatarmediki/companion-web test
corepack yarn workspace @avatarmediki/companion-web build
```

The development server uses port `9200`. Production browser requests are sent
to the AvatarMediKi companion API. ANABOX API keys are submitted once to that
backend. After validation, the caretaker selects the source organization and
user. The key is never stored in browser state after a successful connection.

The device detail page offers **Neu verbinden** when an AvatarMediKi is offline
and its last API contact was more than ten minutes ago. The button opens QR
pairing for that existing entry, with manual code entry as a fallback. Opening
or cancelling does not change the old pairing. Patient assignment, settings,
name and device ID remain intact; the old credential is replaced only when the
device exchanges the approved QR session. A confirmed scan is shown separately
from the device's live online status.

Patient-specific proactive check-ins and daily routines are configured under
`/<organization>/apps/daily-routines`. Caretakers choose the schedule, device
prompt, response buttons, and optional snooze interval, and can review the most
recent responses received from the paired device.

The Apps area also provides patient-specific editors for activation prompts,
gentle movement exercises, and biography conversations. Caretakers can order
the guidance through the editor, add up to eight steps or follow-up questions,
and configure duration, category, and movement safety details.

**Apps → Status & Wartung** (`apps/diagnostics`) shows the device configuration:
CPU model, architecture and logical cores, total RAM reported by the operating
system, and SIM/cellular modem detection. CPU identity requires an updated
Electron kiosk and device app. Modem detection uses the Linux/NetworkManager
device inventory, including disconnected modems; it does not verify an inserted
SIM. Unsupported platforms, older firmware and failed probes remain unknown.
Offline devices display the last received values while retained in the live
session. The companion API forwards these fields through the existing device
state channel without a schema change.

**Apps → Einnahmeerkennung** includes a patient-specific “Auswertung & Export”
section. It loads every stored observation in the selected inclusive Berlin
calendar-date range, with test runs excluded by default. The authenticated
`apps/:patientId/medication-intake-report` endpoint pages by record ID (100 per
page) and carries a creation cutoff between pages. It returns intake summaries,
dialogues and stored AI factors, without frame evaluations, images or system
logs. Completed observations should be used for reproducible research exports;
an ongoing observation can still receive analysis or feedback during loading.

Excel export runs locally in the browser and creates one sheet, `Einnahmen`.
The second column contains the selected patient’s first and last name; the AI
model is omitted. Each observation includes its complete dialogue in a single wrapped `Dialog`
cell, with speaker labels and blank lines between contributions. Dates in Excel are typed UTC dates, while the UI uses
Europe/Berlin. `not_recorded` denotes missing values; `none_recorded` denotes
no recorded problem. Zero and false remain measured values. Camera decisions
and patient self-reports are separate; these records are not independent ground
truth and do not establish adherence across all planned doses. Existing data
does not provide individual dialogue-turn timestamps, dialogue duration,
complete reminder chains or manual reference annotations.


## Companion interface

The [interactive catalog](http://localhost:9200/design-system) shows production
components with local data and copyable examples. See the [pattern guide](../../../docs/designsysteme.md)
for both apps. The web app builds Tailwind 4 with Vite and uses React Aria
in its local shadcn-style components.


The [local UI components](src/ui/index.ts) provide buttons, lists, fields,
dialogs and split views. Import them from `ui`. A `Button` inside a form
requires `type="submit"` to save. Keep labels on fields and pass registration
props to the control so keyboard focus and validation reach the native input.

[Shared styles](src/scss/ui.scss) define light and dark colors, fonts, radii
and safe-area insets. Use the semantic variables such as `--surface`, `--ink`
and `--accent` in screen-specific SCSS modules. The bottom navigation switches
to a sidebar at 992 px. Check the two layouts with long names and large type.

Today and Apps use the selected patient in the current group. Only display
data from the current request while switching patients. Calendar dates follow
the patient’s timezone. Run the commands above from `companion/`.
