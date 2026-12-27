import { Empty, InlineLoading, LoadError } from "ui";

type DeviceQuery = {
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
};

/** Render only while no device is available for the selected patient. */
export default function DeviceAvailability({ query }: { query: DeviceQuery }) {
  if (query.isLoading) return <InlineLoading description="Geräte werden geladen …" />;
  if (query.isError) {
    return (
      <LoadError onReload={() => query.refetch()}>
        Die Geräte konnten nicht geladen werden.
      </LoadError>
    );
  }
  return (
    <Empty title="Kein Gerät zugeordnet">
      Kopple zuerst ein Gerät und ordne es diesem Patienten zu.
    </Empty>
  );
}
