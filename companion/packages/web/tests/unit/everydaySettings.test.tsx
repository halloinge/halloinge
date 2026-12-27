// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import EverydaySettings from "../../src/components/SettingsApps/components/EverydaySettings";

const { update } = vi.hoisted(() => ({ update: vi.fn().mockResolvedValue({ data: {} }) }));
vi.mock("react-router-dom", () => ({
  useParams: () => ({ organization: "org" }),
  useLocation: () => ({ search: "" }),
}));
vi.mock("ducks/appsApi", () => ({
  appsApi: {
    name: "apps",
    useFindTvSeriesMutation: () => [() => {}, { data: { series: [
      { channel: "MDR", topic: "Garten", title: "Garten im April" },
    ] }, reset: () => {} }],
    useGetSingleAppsQuery: () => ({
      isSuccess: true,
      currentData: {
        id: "p",
        everyday: { channels: ["arte"], guides: [], recipes: [], facility: { name: "Haus am Park" } },
      },
    }),
    useCreateSingleAppsMutation: () => [],
    useUpdateSingleAppsMutation: () => [update, {}],
    useDeleteSingleAppsMutation: () => [],
    useGetPhotosQuery: () => ({ currentData: [
      { id: "a".repeat(24), contentType: "image/png" },
      { id: "b".repeat(24), contentType: "audio/mp4" },
    ] }),
    useGetPhotoContentMutation: () => [() => ({ unwrap: () => Promise.resolve("") })],
    useGetTransitStopsQuery: () => ({ currentData: [{ id: "de:14713:8010205", name: "Leipzig, Hbf" }] }),
  },
}));
vi.mock("components/SettingsContent/SettingsContentWrapper", () => ({
  default: ({ children, form, onSubmit }: any) => (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      {children}
      <button>Speichern</button>
    </form>
  ),
}));

let root: Root;
async function render(section: React.ComponentProps<typeof EverydaySettings>["section"]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(<EverydaySettings section={section} patient={{ id: "p" }} organization="org" />),
  );
}
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  document.body.innerHTML = "";
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const click = async (label: string) =>
  act(async () => {
    fireEvent.click(screen.getByText(label));
  });
const fill = async (label: string, value: string) =>
  act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });

test("changes favourites without overwriting other settings", async () => {
  await render("channels");
  await click("Das Erste");
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({
    id: "p",
    values: { organization: "org", everyday: { channels: ["arte", "daserste"] } },
  });
});

test("adds a series from the catalogue without storing an episode URL", async () => {
  await render("channels");
  await click("Als Kachel hinzufügen");
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({ id: "p", values: { organization: "org", everyday: {
    channels: ["arte"], tv: { favorites: [], links: [], series: [{ channel: "MDR", topic: "Garten", id: expect.any(String) }] },
  } } });
});

test("saves live TV separately from the programme guide", async () => {
  await render("channels");
  await click("ZDF live");
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({
    id: "p",
    values: { organization: "org", everyday: { channels: ["arte"], tv: { favorites: ["zdf"], links: [] } } },
  });
});

test("validates steps and persists a recipe timer", async () => {
  await render("recipes");
  await click("Rezept hinzufügen");
  await click("Speichern");
  expect(update).not.toHaveBeenCalled();
  await fill("Rezept 1", "Tee");
  await fill("Schritt 1", "Ziehen lassen");
  await fill("Timer in Minuten (optional)", "3");
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({
    id: "p",
    values: {
      organization: "org",
      everyday: {
        recipes: [{ title: "Tee", steps: [{ text: "Ziehen lassen", minutes: 3 }] }],
      },
    },
  });
});

test("shows only the facility name and clears a previous subscription", async () => {
  await render("facility");
  expect(screen.getByText(/Haus am Park/)).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  await click("Verbindung entfernen");
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({ id: "p", values: { organization: "org", everyday: { facility: null } } });
});

test("stores the selected transit stop rather than the search text", async () => {
  await render("stop");
  vi.useFakeTimers();
  const input = screen.getByRole("combobox");
  await act(async () => {
    fireEvent.change(input, { target: { value: "Leipzig" } });
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(450);
  });
  const result = screen.getByText("Leipzig, Hbf");
  await act(async () => {
    fireEvent.click(result);
  });
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({
    id: "p",
    values: {
      organization: "org",
      everyday: {
        stop: { id: "de:14713:8010205", name: "Leipzig, Hbf" },
      },
    },
  });
});

test("saves ingredients and existing family media in the recipe", async () => {
  await render("recipes");
  await click("Rezept hinzufügen");
  await fill("Rezept 1", "Apfelkuchen");
  await fill("Schritt 1", "Teig anrühren");
  const field = "Zutaten (eine pro Zeile, bis zu 24)";
  await fill(field, "B".repeat(81));
  await click("Speichern");
  expect(update).not.toHaveBeenCalled();
  await fill(field, "2 Äpfel\n  Zimt  \n\nZimt");
  await fill("Bild aus dem Fotoalbum", "a".repeat(24));
  await fill("Gesprochener Tipp aus dem Fotoalbum", "b".repeat(24));
  await click("Speichern");
  expect(update).toHaveBeenCalledWith({
    id: "p",
    values: { organization: "org", everyday: { recipes: [{
      title: "Apfelkuchen", ingredients: ["2 Äpfel", "Zimt"],
      steps: [{ text: "Teig anrühren", photoId: "a".repeat(24), audioId: "b".repeat(24) }],
    }] } },
  });
});
