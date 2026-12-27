import { useState } from "react";
import { Stack, Search, Item, Avatar, Empty } from "ui";

export default function Contacts() {
  const [query, setQuery] = useState("");
  const names = ["Anna Berg", "Emil Roth", "Mira Wolf"];
  const matches = names.filter((name) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Stack>
      <Search
        labelText="Kontakte"
        placeholder="Nach Namen suchen"
        value={query}
        onChange={(_, value) => setQuery(value)}
      />
      <div aria-live="polite">
        {matches.map((name) => (
          <Item
            key={name}
            title={name}
            image={
              <Avatar
                initials={name
                  .split(" ")
                  .map((part) => part[0])
                  .join("")}
              />
            }
          />
        ))}
        {!matches.length && (
          <Empty title="Kein Treffer">Ändere oder lösche deine Suche.</Empty>
        )}
      </div>
    </Stack>
  );
}
