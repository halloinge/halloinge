import React from "react";
import { useVideoCall } from "components/VideoCall";
import { appsApi } from "ducks/appsApi";
import { Actions, Button, Callout, Panel } from "ui";

const requests = { callback: "Rückruf", drink: "etwas zu trinken", company: "Gesellschaft", help: "Hilfe im Alltag" };
type Callback = {
  need?: keyof typeof requests;
  requestId: string;
  deviceId: string;
  createdAt: string;
  claimedBy: string | null;
  mine: boolean;
};

export default function CallbackRequest({ patientId, name }: { patientId: string; name: string }) {
  const { callState, startCall, isSignalingReady } = useVideoCall();
  const status = appsApi.useGetCallbackQuery({ patientId }, {
    pollingInterval: 15000, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const [change, result] = appsApi.useChangeCallbackMutation();
  const current: Callback | undefined = status.currentData?.request;
  if (!current || status.isError) return null;
  const update = (action: "claim" | "complete") =>
    change({ patientId, requestId: current.requestId, action });
  const busy = result.isLoading || status.isFetching;
  return (
    <Panel as="section" aria-label="Offene Bitte">
      <h3>{name || "Hallo Inge"} bittet um {requests[current.need ?? "callback"]}</h3>
      <p role="status">
        {new Date(current.createdAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}
        {" · "}{current.mine ? "Du hast die Bitte übernommen." : current.claimedBy
          ? current.claimedBy + " kümmert sich." : "Noch niemand hat übernommen."}
      </p>
      {result.isError && <Callout kind="warning" title="Änderung fehlgeschlagen. Bitte den aktuellen Stand prüfen." />}
      <Actions>
        {!current.claimedBy && (
          <Button type="button" disabled={busy} onClick={() => update("claim")}>Bitte übernehmen</Button>
        )}
        {current.mine && (
          <>
            <Button type="button" disabled={!isSignalingReady || callState.phase !== "idle"}
              onClick={() => void startCall({ id: "device." + current.deviceId, name: name || "Hallo Inge" })}>
              Jetzt anrufen
            </Button>
            <Button type="button" kind="secondary" disabled={busy}
              onClick={() => update("complete")}>Als erledigt markieren</Button>
          </>
        )}
      </Actions>
    </Panel>
  );
}
