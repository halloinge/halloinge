import { useState } from "react";
import {
  Avatar,
  Button,
  Item,
  Sidebar,
  SidebarHeader,
  SidebarScroll,
  SidebarContentHeader,
  SidebarContentBody,
  Pressable,
} from "ui";

export default function ContactList() {
  const [contact, setContact] = useState("");
  return (
    <Sidebar
      active={contact}
      sidebar={
        <>
          <SidebarHeader>
            <strong>Kontakte</strong>
          </SidebarHeader>
          <SidebarScroll>
            {["Anna", "Emil"].map((name) => (
              <Pressable
                type="button"
                className="ui-item-trigger"
                key={name}
                aria-pressed={name === contact}
                onClick={() => setContact(name)}
              >
                <Item
                  title={name}
                  active={name === contact}
                  image={<Avatar initials={name[0]} />}
                />
              </Pressable>
            ))}
          </SidebarScroll>
        </>
      }
    >
      <SidebarContentHeader>
        {contact ? (
          <Button kind="secondary" onClick={() => setContact("")}>
            Zurück
          </Button>
        ) : (
          "Details"
        )}
      </SidebarContentHeader>
      <SidebarContentBody>
        {contact ? (
          <Item title={contact} subContent="Im Telefonbuch des Geräts" />
        ) : (
          "Wähle einen Kontakt."
        )}
      </SidebarContentBody>
    </Sidebar>
  );
}
