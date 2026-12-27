import { IconInfoCircle } from "@tabler/icons-react";
import { Stack, Actions, Accordion, AccordionItem, Tooltip } from "ui";

export default function MoreInformation() {
  return (
    <Stack>
      <Actions>
        <strong>Bedienung</strong>
        <Tooltip
          trigger="click"
          aria-label="Hinweis zur Bedienung"
          content="Diese Auswahl gilt nur für das verbundene Gerät."
        >
          <IconInfoCircle aria-hidden size={20} />
        </Tooltip>
      </Actions>
      <Accordion>
        <AccordionItem header="Was bedeutet „Direkt öffnen“?">
          Ein Tippen reicht aus, um eine App zu öffnen.
        </AccordionItem>
        <AccordionItem header="Wann hilft „Erst auswählen“?">
          Das erste Tippen markiert die App. Ein weiteres Tippen öffnet sie.
        </AccordionItem>
      </Accordion>
    </Stack>
  );
}
