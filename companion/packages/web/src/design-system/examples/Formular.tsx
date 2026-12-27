import { useState } from "react";
import { Actions, Button, TextInput, InlineLoading, Form } from "ui";

export default function NameForm() {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"editing" | "invalid" | "saved">("editing");
  return (
    <Form
      stacked
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setStatus(name.trim() ? "saved" : "invalid");
        if (!name.trim()) event.currentTarget.querySelector("input")?.focus();
      }}
    >
      <TextInput
        required
        labelText="Anzeigename"
        value={name}
        invalid={status === "invalid"}
        invalidText="Gib einen Namen ein."
        onChange={(event) => {
          setName(event.currentTarget.value);
          setStatus("editing");
        }}
      />
      <Actions>
        <Button type="submit" disabled={status === "saved"}>
          Speichern
        </Button>
        {status === "saved" && <InlineLoading success description="Name gespeichert." />}
      </Actions>
    </Form>
  );
}
