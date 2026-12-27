import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import { useEventCallback } from "helpers/useEventCallback";
import React, { useEffect, useState } from "react";
import {
  Actions,
  Button,
  Callout,
  Disclosure,
  DisclosureTrigger,
  Form,
  InlineLoading,
  LoadError,
  NativeInput,
  Select,
  Stack,
  TextArea,
} from "ui";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import { devicesApi } from "ducks/devices";
import styles from "./styles.module.scss";

function DeviceAccess({ deviceId }: { deviceId: string }) {
  const status = devicesApi.useGetHomeAssistantStatusQuery(deviceId, {
    pollingInterval: 30000,
  });
  const [provision, provisionState] = devicesApi.useProvisionHomeAssistantMutation();
  const [disable, disableState] = devicesApi.useDisableHomeAssistantMutation();
  const [launch, launchState] = devicesApi.useLaunchHomeAssistantMutation();
  const [message, setMessage] = useState("");
  const [grant, setGrant] = useState<{ url: string; ticket: string } | null>(null);
  const [setup, setSetup] = useState("");
  const [rotate, setRotate] = useState(false);
  const clearCredentials = useEventCallback(() => {
    provisionState.reset();
    launchState.reset();
  });
  useEffect(() => clearCredentials, [clearCredentials]);
  useEffect(() => {
    if (!grant) return;
    const timeout = window.setTimeout(() => setGrant(null), 55000);
    return () => window.clearTimeout(timeout);
  }, [grant]);
  const run = async (action: "provision" | "disable" | "launch") => {
    setMessage("");
    setGrant(null);
    try {
      if (action === "provision") {
        const data = await provision(deviceId).unwrap();
        setSetup(`HA_REMOTE_DEVICE_ID=${data.deviceId}\nHA_REMOTE_TUNNEL_KEY=${data.tunnelKey}`);
        provisionState.reset();
        setRotate(false);
      } else if (action === "disable") {
        await disable(deviceId).unwrap();
        setSetup("");
        setMessage(
          "Fernzugriff deaktiviert. Bestehende Verbindungen werden spätestens nach 30 Sekunden getrennt.",
        );
      } else {
        setGrant(await launch(deviceId).unwrap());
        launchState.reset();
      }
      if (action !== "launch") await status.refetch();
    } catch (error: any) {
      setMessage(
        error?.data?.message ||
          "Die Anfrage ist fehlgeschlagen. Bitte Berechtigung und Verbindung prüfen und erneut versuchen.",
      );
    }
  };
  const busy = provisionState.isLoading || disableState.isLoading || launchState.isLoading;
  if (status.isLoading) return <InlineLoading description="Fernzugriff wird geprüft …" />;
  if (status.isError)
    return (
      <LoadError onReload={() => status.refetch()} retryLabel="Erneut versuchen">
        Der Status konnte nicht geladen werden.
      </LoadError>
    );
  if (!status.data?.configured)
    return <p>Der Home-Assistant-Fernzugriff muss zunächst auf dem Server eingerichtet werden.</p>;
  return (
    <Stack className={styles.content}>
      <p>
        {status.data.enabled
          ? "Fernzugriff ist freigegeben."
          : "Fernzugriff ist noch nicht freigegeben."}{" "}
        Home Assistant und der Tunnel-Dienst müssen auf dem Gerät laufen.
      </p>
      {status.data.enabled && (
        <Callout>
          {status.data.tunnelConnected
            ? "Der Geräte-Tunnel ist verbunden."
            : "Der Geräte-Tunnel ist derzeit nicht verbunden."}
        </Callout>
      )}
      <p>
        Die vollständige Home-Assistant-Oberfläche öffnet sich in einem eigenen Browser-Tab. Dort
        meldest du dich mit deinem Home-Assistant-Konto an. Der Zugang gilt für 15 Minuten; danach
        kannst du ihn hier erneut öffnen.
      </p>
      {message && <Callout>{message}</Callout>}
      {status.data.enabled && (
        <Actions>
          <Button disabled={busy} onClick={() => run("launch")}>
            Zugang vorbereiten
          </Button>
          <Button kind="secondary" disabled={busy} onClick={() => run("disable")}>
            Fernzugriff deaktivieren
          </Button>
        </Actions>
      )}
      {grant && (
        <Form
          action={grant.url}
          method="post"
          target="_blank"
          rel="noopener"
          onSubmit={() => window.setTimeout(() => setGrant(null), 0)}
        >
          <NativeInput type="hidden" name="ticket" value={grant.ticket} />
          <Button type="submit">Home Assistant öffnen ↗</Button>
        </Form>
      )}
      <Disclosure>
        <DisclosureTrigger>Fernzugriff auf dem Gerät einrichten</DisclosureTrigger>
        <p>
          Erzeuge einen Geräteschlüssel und hinterlege die beiden Werte in Balena als Variablen des
          Dienstes <code>home-assistant-remote</code>. Server und Domain werden gemäß
          Deployment-Anleitung konfiguriert.
        </p>
        {status.data.enabled && !rotate ? (
          <Button kind="secondary" onClick={() => setRotate(true)}>
            Geräteschlüssel ersetzen
          </Button>
        ) : (
          <>
            {rotate && (
              <p>
                Ein neuer Schlüssel beendet den bisherigen Fernzugriff. Anschließend musst du den
                neuen Schlüssel in Balena hinterlegen.
              </p>
            )}
            <Button disabled={busy} onClick={() => run("provision")}>
              {rotate ? "Neuen Schlüssel erzeugen" : "Fernzugriff einrichten"}
            </Button>
          </>
        )}
        {setup && (
          <div>
            <p>Diese Werte werden nur jetzt angezeigt. Behandle den Schlüssel vertraulich.</p>
            <TextArea
              className={styles.credentials}
              readOnly
              labelText="Balena-Gerätevariablen"
              value={setup}
              rows={3}
              onFocus={(event) => event.target.select()}
            />
            <Button kind="secondary" onClick={() => setSetup("")}>
              Schlüssel ausblenden
            </Button>
          </div>
        )}
      </Disclosure>
    </Stack>
  );
}
export default function HomeAssistantSettings({ patient }: { patient: any }) {
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const devices = deviceQuery.currentData || [];
  const candidates = devices.filter((device: any) => device.kind === "avatarmediki");
  const [selected, setSelected] = useState("");
  const deviceId =
    candidates.find((device: any) => device.id === selected)?.id || candidates[0]?.id;
  return (
    <AppSettingsPanel title="Smart Home">
      {!deviceId ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          {candidates.length > 1 && (
            <Select
              labelText="Gerät"
              value={deviceId}
              onChange={(event) => setSelected(event.target.value)}
            >
              {candidates.map((device: any) => (
                <option key={device.id} value={device.id}>
                  {device.name || device.deviceId || device.id}
                </option>
              ))}
            </Select>
          )}
          <DeviceAccess key={deviceId} deviceId={deviceId} />
        </>
      )}
    </AppSettingsPanel>
  );
}
