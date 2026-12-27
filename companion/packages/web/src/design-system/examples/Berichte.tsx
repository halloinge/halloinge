import { useState } from "react";
import { IconChartBar } from "@tabler/icons-react";
import { Hint, Pagination, Panel, SettingsIntro, Stack, UsageMeter } from "ui";

const reports = [
  { title: "Oktober", percent: 63 },
  { title: "November", percent: 75 },
  { title: "Dezember", percent: 92 },
];

export default function Reports() {
  const [page, setPage] = useState(0);
  const report = reports[page];

  return (
    <Stack>
      <SettingsIntro icon={<IconChartBar />} title="Monatliche Nutzung">
        <p>Hier siehst du, wie viel vom Gruppenbudget bereits verbraucht ist.</p>
      </SettingsIntro>
      <Panel as="article">
        <strong>{report.title}</strong>
        <UsageMeter label="Verbrauchtes Budget" percent={report.percent} />
        <Hint>{report.percent} % verbraucht</Hint>
      </Panel>
      <Pagination
        previousLabel="Zurück"
        nextLabel="Weiter"
        onPrevious={page > 0 ? () => setPage(page - 1) : undefined}
        onNext={page + 1 < reports.length ? () => setPage(page + 1) : undefined}
      >
        Seite {page + 1} von {reports.length}
      </Pagination>
    </Stack>
  );
}
