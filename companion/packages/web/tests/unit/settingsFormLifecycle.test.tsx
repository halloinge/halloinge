// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import useSettingsForm from "../../src/helpers/useSettingsFormNew";

vi.mock("react-router-dom", () => ({
  useParams: () => ({ organization: "example" }),
  useLocation: () => ({ search: "" }),
}));
vi.mock("ui/platform", () => ({ capitalizeFirstLetter: () => "Users" }));

it("preserves drafts on refetch, resets to the latest values on request and clears them for another record", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  let store: ReturnType<typeof useSettingsForm>;
  function Fields({ id, name }: { id: string; name: string }) {
    store = useSettingsForm({
      id,
      api: {
        name: "users",
        useGetSingleUsersQuery: () => ({ currentData: { id, name }, isSuccess: true }),
        useCreateSingleUsersMutation: () => [],
        useUpdateSingleUsersMutation: () => [],
        useDeleteSingleUsersMutation: () => [],
      },
      prepareFormEntry: (record) => ({ name: record.name }),
    });
    return <input {...store.register("name")} />;
  }
  try {
    await act(async () => root.render(<Fields id="a" name="Original" />));
    const reset = store!.resetForm;
    await act(async () => store!.setValue("name", "Draft", { shouldDirty: true }));
    await act(async () => root.render(<Fields id="a" name="Updated" />));
    expect(store!.form.getValues("name")).toBe("Draft");
    expect(store!.resetForm).toBe(reset);
    await act(async () => reset());
    expect(store!.form.getValues("name")).toBe("Updated");
    await act(async () => root.render(<Fields id="b" name="Other" />));
    expect(store!.form.getValues("name")).toBe("Other");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
