// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen, within } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import DeviceAvailability from "../../src/components/SettingsApps/DeviceAvailability";
import { useForm } from "react-hook-form";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import {
  Button,
  CallButton,
  FilePicker,
  Form,
  SettingsConflict,
  Checkbox,
  ModalWrapper,
  Pagination,
  ReorderActions,
  NumberInput,
  Select,
  SelectItem,
  TextArea,
  TextInput,
} from "../../src/ui";

import { useIsDesktop } from "../../src/ui/platform";

let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

test("registered fields focus the first error and submit the edited patient settings once", async () => {
  const save = vi.fn();

  function PatientForm() {
    const {
      register,
      handleSubmit,
      formState: { errors },
    } = useForm({
      defaultValues: { name: "", addressMode: "formal", sound: true, note: "" },
    });
    return (
      <Form onSubmit={handleSubmit((values) => save(values))}>
        <TextInput
          labelText="Vorname"
          helperText="Für die Anrede"
          invalid={errors.name}
          invalidText={errors.name?.message}
          {...register("name", { required: "Vorname fehlt" })}
        />
        <Select labelText="Anrede" {...register("addressMode")}>
          <SelectItem value="formal" text="Sie" />
          <SelectItem value="informal" text="Du" />
        </Select>
        <Checkbox labelText="Ton" {...register("sound")} />
        <TextArea labelText="Hinweis" {...register("note")} />
        <Button>Vorschau</Button>
        <Button type="submit">Speichern</Button>
      </Form>
    );
  }

  await act(async () => root.render(<PatientForm />));
  const submit = screen.getByRole("button", { name: "Speichern" });
  await act(async () => submit.click());
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toBe("Vorname fehlt");
  const name = screen.getByRole("textbox", { name: "Vorname" });
  const descriptions = name.getAttribute("aria-describedby")?.split(" ");
  expect(
    descriptions?.map((id) => document.getElementById(id)?.textContent)
  ).toEqual(["Für die Anrede", "Vorname fehlt"]);
  expect(document.activeElement).toBe(name);
  expect(name.getAttribute("aria-invalid")).toBe("true");

  await act(async () => {
    fireEvent.change(name, { target: { value: "Mia" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Anrede" }), {
      target: { value: "informal" },
    });
    screen.getByRole("checkbox", { name: "Ton" }).click();
    fireEvent.change(screen.getByLabelText("Hinweis"), {
      target: { value: "Besuch" },
    });
  });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(name.getAttribute("aria-invalid")).not.toBe("true");
  await act(async () =>
    screen.getByRole("button", { name: "Vorschau" }).click()
  );
  expect(save).not.toHaveBeenCalled();
  await act(async () => submit.click());
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith({
    name: "Mia",
    addressMode: "informal",
    sound: false,
    note: "Besuch",
  });
});

test("a cleared duration is distinct from zero and disabled controls cannot start a capture", async () => {
  const start = vi.fn();
  const inputRef = React.createRef<HTMLInputElement>();
  function Capture() {
    const [minutes, setMinutes] = useState(10);
    const [ready, setReady] = useState(false);
    return (
      <>
        <NumberInput
          labelText="Minuten"
          ref={inputRef}
          value={minutes}
          min={0}
          max={59}
          onChange={(_, value) => setMinutes(value)}
        />
        <Checkbox
          labelText="Bereit"
          checked={ready}
          onChange={(_, checked) => setReady(checked)}
        />
        <Button
          disabled={!ready || !Number.isFinite(minutes)}
          onClick={() => start(minutes)}
        >
          Starten
        </Button>
      </>
    );
  }

  await act(async () => root.render(<Capture />));
  const input = screen.getByRole("spinbutton", { name: "Minuten" });
  expect(inputRef.current).toBe(input);
  const startButton = screen.getByRole("button", { name: "Starten" });
  await act(async () => startButton.click());
  expect(start).not.toHaveBeenCalled();
  await act(async () =>
    screen.getByRole("checkbox", { name: "Bereit" }).click()
  );
  await act(async () => fireEvent.change(input, { target: { value: "" } }));
  expect(inputRef.current?.value).toBe("");
  await act(async () => startButton.click());
  expect(start).not.toHaveBeenCalled();
  await act(async () => fireEvent.change(input, { target: { value: "0" } }));
  await act(async () => startButton.click());
  expect(start).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith(0);
});

test("dialog cancellation and disabled confirmation never trigger a destructive action", async ({
  onTestFinished,
}) => {
  // jsdom models the open attribute but lacks the native dialog methods.
  const proto = HTMLDialogElement.prototype;
  if (!proto.showModal) {
    proto.showModal = function () {
      this.open = true;
    };
    proto.close = function () {
      this.open = false;
    };
    onTestFinished(() => {
      Reflect.deleteProperty(proto, "showModal");
      Reflect.deleteProperty(proto, "close");
    });
  }
  const i18n = createInstance();
  await i18n.init({ lng: "de", resources: {}, showSupportNotice: false });
  const remove = vi.fn();
  function DeleteDialog() {
    const [name, setName] = useState("");
    return (
      <I18nextProvider i18n={i18n}>
        <ModalWrapper
          customButton={<Button>Entfernen</Button>}
          modalHeading="Gerät entfernen?"
          primaryButtonText="Löschen"
          primaryButtonDisabled={name !== "Küche"}
          handleSubmit={remove}
          handleClose={() => setName("")}
        >
          <TextInput
            labelText="Gerätename"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </ModalWrapper>
      </I18nextProvider>
    );
  }
  await act(async () => root.render(<DeleteDialog />));
  const open = screen.getByRole("button", { name: "Entfernen" });
  await act(async () => open.click());
  const dialog = screen.getByRole("dialog", { name: "Gerät entfernen?" });
  expect(dialog.hasAttribute("open")).toBe(true);
  await act(async () =>
    within(dialog).getByRole("button", { name: "Löschen" }).click()
  );
  await act(async () =>
    fireEvent(dialog, new Event("cancel", { cancelable: true }))
  );
  expect(remove).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();

  await act(async () => open.click());
  await act(async () =>
    fireEvent.change(screen.getByLabelText("Gerätename"), {
      target: { value: "Küche" },
    })
  );
  await act(async () =>
    screen.getByRole("button", { name: "Löschen" }).click()
  );
  expect(remove).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).toBeNull();

  // The backend may reject deletion. Reopening must require a fresh confirmation.
  await act(async () => open.click());
  expect((screen.getByLabelText("Gerätename") as HTMLInputElement).value).toBe(
    ""
  );
  await act(async () =>
    screen.getByRole("button", { name: "Löschen" }).click()
  );
  expect(remove).toHaveBeenCalledTimes(1);
});

test("a conflict never submits or discards the draft on its own", async () => {
  const reload = vi.fn();
  const submit = vi.fn();
  await act(async () => root.render(
    <Form onSubmit={submit}>
      <TextInput name="contact" defaultValue="Anna" labelText="Kontakt" />
      <SettingsConflict onReload={reload} />
    </Form>
  ));
  expect(reload).not.toHaveBeenCalled();
  expect((screen.getByLabelText("Kontakt") as HTMLInputElement).value).toBe("Anna");
  const button = within(screen.getByRole("alert")).getByRole("button");
  await act(async () => fireEvent.click(button));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

test("call tools forward focus and fire once per activation", async () => {
  const action = vi.fn();
  const ref = React.createRef<HTMLButtonElement>();
  const tool = (disabled: boolean) => (
    <CallButton ref={ref} title="Anruf beenden" disabled={disabled} intent="end" onClick={action}>
      Auflegen
    </CallButton>
  );
  await act(async () => root.render(tool(false)));
  const button = screen.getByRole("button", { name: "Auflegen" });
  expect(ref.current).toBe(button);
  expect(button.title).toBe("Anruf beenden");
  await act(async () => button.click());
  await act(async () => root.render(tool(true)));
  await act(async () => button.click());
  expect(action).toHaveBeenCalledTimes(1);
});

test("list controls respect the first and last item without submitting their parent form", async () => {
  const move = vi.fn();
  const next = vi.fn();
  const save = vi.fn();
  await act(async () => root.render(
    <Form onSubmit={save}>
      <ReorderActions name="Klassik" index={0} count={2} onMove={move} />
      <Pagination previousLabel="Zurück" nextLabel="Weiter" onNext={next}>
        Seite 1 von 2
      </Pagination>
    </Form>
  ));

  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  expect(button("Klassik nach oben").disabled).toBe(true);
  expect(button("Klassik entfernen").disabled).toBe(true);
  expect(button("Zurück").disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("Seite 1 von 2");
  await act(async () => {
    button("Klassik nach unten").click();
    button("Weiter").click();
  });
  expect(move).toHaveBeenCalledWith(1);
  expect(next).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();

  await act(async () => root.render(
    <ReorderActions name="Jazz" index={1} count={2} onMove={move} />
  ));
  expect(button("Jazz nach unten").disabled).toBe(true);
  await act(async () => button("Jazz nach oben").click());
  expect(move).toHaveBeenLastCalledWith(-1);
});

test("device states distinguish a failed request from an empty device list", async () => {
  const refetch = vi.fn();
  const draw = (isLoading: boolean, isError: boolean) =>
    act(async () => root.render(<DeviceAvailability query={{ isLoading, isError, refetch }} />));
  await draw(true, false);
  expect(screen.getByRole("status").textContent).toContain("geladen");
  await draw(false, true);
  expect(screen.getByRole("alert").textContent).toContain("nicht geladen");
  await act(async () => screen.getByRole("button", { name: "Erneut laden" }).click());
  expect(refetch).toHaveBeenCalledTimes(1);
  await draw(false, false);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("heading", { name: "Kein Gerät zugeordnet" })).toBeTruthy();
});

test("a single file selection can be repeated or cancelled without submitting the parent", async () => {
  const select = vi.fn();
  const submit = vi.fn();
  const image = new File(["image"], "Kontakt.png", { type: "image/png" });
  await act(async () => root.render(
    <Form onSubmit={submit}>
      <FilePicker label="Kontaktbild" accept="image/png" onSelect={select}>
        Bild ändern
      </FilePicker>
    </Form>
  ));
  const input = screen.getByLabelText("Kontaktbild") as HTMLInputElement;
  const click = vi.spyOn(input, "click");
  await act(async () => screen.getByRole("button", { name: "Bild ändern" }).click());
  expect(click).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
  await act(async () => {
    for (const files of [[], [image], [image]]) fireEvent.change(input, { target: { files } });
  });
  expect(select).toHaveBeenCalledTimes(2);
  expect(select).toHaveBeenLastCalledWith(image);
  expect(input.value).toBe("");
});

test("dropped files and the picker share one handler which is locked while uploading", async () => {
  const select = vi.fn();
  const files = [new File(["1"], "a.png"), new File(["2"], "b.png")];
  const draw = (disabled: boolean) => act(async () => root.render(
    <FilePicker multiple label="Fotos" accept="image/png" dropHint="PNG" disabled={disabled} onSelect={select}>
      Bilder auswählen
    </FilePicker>
  ));
  await draw(false);
  const input = screen.getByLabelText("Fotos") as HTMLInputElement;
  const zone = screen.getByRole("button");
  const dataTransfer = { types: ["Files"], files };
  await act(async () => fireEvent.dragOver(zone, { dataTransfer }));
  expect(zone.getAttribute("data-dragging")).toBe("true");
  await act(async () => fireEvent.drop(zone, { dataTransfer }));
  expect(zone.hasAttribute("data-dragging")).toBe(false);
  await act(async () => fireEvent.change(input, { target: { files } }));
  expect(select.mock.calls).toEqual([[files], [files]]);
  await draw(true);
  await act(async () => fireEvent.drop(zone, { dataTransfer }));
  expect(input.disabled).toBe(true);
  expect(select).toHaveBeenCalledTimes(2);
});

test("the desktop breakpoint reacts to viewport changes and releases its listener", async () => {
  const events = new EventTarget();
  const unsubscribe = vi.spyOn(events, "removeEventListener");
  const media = Object.assign(events, { matches: false });
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal("matchMedia", matchMedia);
  function Layout() {
    return useIsDesktop() ? "desktop" : "mobile";
  }
  await act(async () => root.render(<Layout />));
  expect(matchMedia).toHaveBeenCalledWith("(min-width: 992px)");
  expect(screen.getByText("mobile")).toBeTruthy();
  await act(async () => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(screen.getByText("desktop")).toBeTruthy();
  await act(async () => root.render(null));
  expect(unsubscribe).toHaveBeenCalledWith("change", expect.any(Function));
});
