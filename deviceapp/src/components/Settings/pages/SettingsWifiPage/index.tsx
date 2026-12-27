import { useKeyboardNavigation } from "@/lib/deviceKeyboard";
import { useKeyboardMode } from "@/lib/keyboardMode";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconAntennaBars5,
  IconCircleCheck,
  IconEye,
  IconEyeOff,
  IconRotate2,
  IconWifi,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import OnScreenKeyboard from "../../OnScreenKeyboard";
import {
  type KeyboardField,
  type StatusState,
  type WifiNetwork,
} from "../../settingsConfig";
import SettingsPagePanel from "../SettingsPagePanel";
import styles from "./page.module.scss";
import { Button, Callout, Form, NativeInput, ScreenState } from "@/components/DeviceUI";
import {
  connectWifi as connectWifiNetwork,
  loadWifiNetworks,
  type WifiNetworksResult,
} from "@/lib/wifiControl";

const FIELD_LABELS: Record<Exclude<KeyboardField, "prompt">, string> = {
  ssid: "SSID",
  identity: "Benutzer",
  passphrase: "Passwort",
};

type WifiKeyboardField = Exclude<KeyboardField, "prompt">;

function securityLabel(security?: string) {
  switch (security) {
    case "enterprise":
      return "Enterprise";
    case "wpa":
      return "WPA/WPA2";
    case "wep":
      return "WEP";
    case "none":
      return "Offen";
    default:
      return security || "Unbekannt";
  }
}

export default function SettingsWifiPage() {
  const fieldControlsRef = useRef<
    Partial<Record<WifiKeyboardField, HTMLInputElement>>
  >({});
  const fieldSelectionsRef = useRef<
    Partial<Record<WifiKeyboardField, { start: number; end: number }>>
  >({});
  const [networks, setNetworks] = useState<WifiNetwork[]>([]);
  const [ssid, setSsid] = useState("");
  const [identity, setIdentity] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [selectedSecurity, setSelectedSecurity] = useState<string>();
  const [isPassphraseVisible, setIsPassphraseVisible] = useState(true);
  const [wifiStatus, setWifiStatus] = useState<StatusState>({
    kind: "idle",
    message: "",
  });
  const [isConnecting, setIsConnecting] = useState(false);
  const [wifiController, setWifiController] = useState<
    WifiNetworksResult["controller"] | null
  >(null);
  const { webKeyboard: webKeyboardEnabled, inputMode } = useKeyboardMode();
  const webKeyboard = !useKeyboardNavigation() && webKeyboardEnabled;
  const [keyboardField, setKeyboardField] = useState<Exclude<
    KeyboardField,
    "prompt"
  > | null>(null);

  const selectedNetwork = useMemo(
    () => networks.find((network) => network.ssid === ssid),
    [networks, ssid],
  );
  const activeSecurity = selectedNetwork?.security || selectedSecurity;
  const needsIdentity = activeSecurity === "enterprise";
  const needsPassphrase = Boolean(activeSecurity && activeSecurity !== "none");
  const canEditPassphrase = activeSecurity !== "none";

  const getKeyboardFieldValue = (field: WifiKeyboardField) => {
    switch (field) {
      case "ssid":
        return ssid;
      case "identity":
        return identity;
      case "passphrase":
        return passphrase;
    }
  };

  const setKeyboardFieldValue = (field: WifiKeyboardField, value: string) => {
    switch (field) {
      case "ssid":
        updateSsid(value);
        break;
      case "identity":
        setIdentity(value);
        break;
      case "passphrase":
        setPassphrase(value);
        break;
    }
  };

  const rememberFieldSelection = (
    field: WifiKeyboardField,
    control: HTMLInputElement,
  ) => {
    fieldControlsRef.current[field] = control;
    fieldSelectionsRef.current[field] = {
      start: control.selectionStart ?? control.value.length,
      end: control.selectionEnd ?? control.value.length,
    };
  };

  const getFieldSelection = (field: WifiKeyboardField) => {
    const value = getKeyboardFieldValue(field);
    const fallback = value.length;
    const control = fieldControlsRef.current[field];
    const source =
      control && document.activeElement === control
        ? {
            start: control.selectionStart ?? fallback,
            end: control.selectionEnd ?? fallback,
          }
        : fieldSelectionsRef.current[field] || {
            start: fallback,
            end: fallback,
          };
    const start = Math.min(Math.max(source.start, 0), value.length);
    const end = Math.min(Math.max(source.end, 0), value.length);

    return {
      start: Math.min(start, end),
      end: Math.max(start, end),
    };
  };

  const restoreFieldSelection = (field: WifiKeyboardField, position: number) => {
    fieldSelectionsRef.current[field] = { start: position, end: position };
    window.requestAnimationFrame(() => {
      const control = fieldControlsRef.current[field];
      if (!control) return;
      control.focus({ preventScroll: true });
      control.setSelectionRange(position, position);
    });
  };

  const focusKeyboardField = (field: WifiKeyboardField) => {
    const position = getKeyboardFieldValue(field).length;
    fieldSelectionsRef.current[field] = { start: position, end: position };
    setKeyboardField(field);

    window.requestAnimationFrame(() => {
      const control = fieldControlsRef.current[field];
      if (!control) return;
      control.focus({ preventScroll: true });
      control.setSelectionRange(position, position);
    });
  };

  const appendKeyboardValue = (value: string) => {
    if (!keyboardField || !value) return;
    const current = getKeyboardFieldValue(keyboardField);
    const { start, end } = getFieldSelection(keyboardField);
    setKeyboardFieldValue(
      keyboardField,
      `${current.slice(0, start)}${value}${current.slice(end)}`,
    );
    restoreFieldSelection(keyboardField, start + value.length);
  };

  const removeKeyboardValue = () => {
    if (!keyboardField) return;
    const current = getKeyboardFieldValue(keyboardField);
    const { start, end } = getFieldSelection(keyboardField);
    if (start === 0 && end === 0) return;
    const deleteStart = start === end ? start - 1 : start;
    setKeyboardFieldValue(
      keyboardField,
      `${current.slice(0, deleteStart)}${current.slice(end)}`,
    );
    restoreFieldSelection(keyboardField, deleteStart);
  };

  const clearKeyboardValue = () => {
    if (!keyboardField) return;
    setKeyboardFieldValue(keyboardField, "");
    restoreFieldSelection(keyboardField, 0);
  };

  const updateSsid = (value: string) => {
    setSsid(value);
    const matchingNetwork = networks.find((network) => network.ssid === value);
    setSelectedSecurity(matchingNetwork?.security);
  };

  const selectNetwork = (network: WifiNetwork) => {
    setSsid(network.ssid);
    setSelectedSecurity(network.security);
    setWifiStatus({ kind: "idle", message: "" });

    if (network.security === "enterprise") {
      focusKeyboardField("identity");
      return;
    }

    if (network.security && network.security !== "none") {
      focusKeyboardField("passphrase");
      return;
    }

    setPassphrase("");
    setKeyboardField(null);
  };

  const loadNetworks = async () => {
    setWifiStatus({
      kind: "loading",
      message: "Netzwerke werden gesucht...",
    });

    try {
      const result = await loadWifiNetworks();
      const nextNetworks = result.networks;
      const usingMockNetworks = result.mock;
      setWifiController(result.controller);
      setNetworks(nextNetworks);

      if (!ssid && nextNetworks[0]) {
        setSsid(nextNetworks[0].ssid);
        setSelectedSecurity(nextNetworks[0].security);
      }

      setWifiStatus({
        kind: nextNetworks.length > 0 ? "success" : "idle",
        message:
          nextNetworks.length > 0
            ? usingMockNetworks
              ? `${nextNetworks.length} Demo-Netzwerke gefunden`
              : `${nextNetworks.length} Netzwerke gefunden`
            : "Keine Netzwerke gefunden",
      });
    } catch (error) {
      setWifiStatus({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "NetworkManager ist nicht erreichbar",
      });
    }
  };

  const connectWifi = async () => {
    if (!ssid.trim()) {
      setWifiStatus({ kind: "error", message: "Bitte eine SSID wählen." });
      focusKeyboardField("ssid");
      return;
    }

    if (activeSecurity === "enterprise" && !identity.trim()) {
      setWifiStatus({
        kind: "error",
        message: "Bitte den Enterprise-Benutzer eingeben.",
      });
      focusKeyboardField("identity");
      return;
    }

    if (needsPassphrase && !passphrase) {
      setWifiStatus({
        kind: "error",
        message: "Bitte das Netzwerk-Passwort eingeben.",
      });
      focusKeyboardField("passphrase");
      return;
    }

    setIsConnecting(true);
    setWifiStatus({
      kind: "loading",
      message: "Verbindung wird hergestellt...",
    });

    try {
      const result = await connectWifiNetwork({
        ssid: ssid.trim(),
        identity: identity.trim(),
        passphrase,
        security: activeSecurity,
        authentication: selectedNetwork?.authentication,
        encryption: selectedNetwork?.encryption,
      });

      setWifiStatus({
        kind: "success",
        message: result.mock
          ? "Demo-Verbindung erfolgreich simuliert."
          : result.controller === "windows-helper" ||
              result.controller === "electron-windows"
            ? "Verbindung wurde an Windows übergeben."
            : "Verbindung wurde an NetworkManager übergeben.",
      });
    } catch (error) {
      setWifiStatus({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Verbindung fehlgeschlagen",
      });
    } finally {
      setIsConnecting(false);
    }
  };

  useEffect(() => {
    void loadNetworks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`${styles.wifiPage} ${
        webKeyboard && keyboardField ? styles.pageWithKeyboard : ""
      }`}
    >
      <SettingsPagePanel
        headingId="wifi-heading"
        eyebrow={
          wifiController === "windows-helper" ||
          wifiController === "electron-windows"
            ? "Windows WLAN"
            : "NetworkManager"
        }
        title="Netzwerk auswählen"
        actions={
          <Button
            type="button"
            kind="secondary"
            onClick={() => void loadNetworks()}
            disabled={wifiStatus.kind === "loading"}
          >
            <AppIcon icon={IconRotate2} />
            Aktualisieren
          </Button>
        }
      >
        {wifiStatus.message ? (
          <Callout kind={wifiStatus.kind === "error" ? "warning" : "info"}>
            {wifiStatus.message}
          </Callout>
        ) : null}

        <div className={styles.wifiLayout}>
          <div className={styles.networkList}>
            {networks.length > 0 ? (
              networks.map((network) => (
                <Button
                  type="button"
                  key={`${network.ssid}-${network.security}`}
                  className={`${styles.networkButton} ${
                    ssid === network.ssid ? styles.networkButtonActive : ""
                  }`}
                  aria-pressed={ssid === network.ssid}
                  onClick={() => selectNetwork(network)}
                >
                  <AppIcon icon={IconAntennaBars5} />
                  <span>
                    <strong>{network.ssid}</strong>
                    <small>
                      {[
                        securityLabel(network.security),
                        typeof network.signal === "number"
                          ? `${network.signal}%`
                          : null,
                        network.active ? "Verbunden" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  {network.active ? (
                    <AppIcon icon={IconCircleCheck} />
                  ) : null}
                </Button>
              ))
            ) : (
              <ScreenState compact kind="empty" title="Keine Netzwerke in der Liste." icon={<AppIcon icon={IconWifi} />} />
            )}
          </div>

          <Form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void connectWifi();
            }}
          >
            <div className={styles.field}>
              <label htmlFor="wifi-ssid-input">
                <span>Netzwerkname</span>
                <small>SSID</small>
              </label>
              <NativeInput
                inputMode={inputMode}
                id="wifi-ssid-input"
                ref={(control) => {
                  if (control) fieldControlsRef.current.ssid = control;
                }}
                value={ssid}
                onChange={(event) => {
                  updateSsid(event.currentTarget.value);
                  rememberFieldSelection("ssid", event.currentTarget);
                }}
                onClick={(event) =>
                  rememberFieldSelection("ssid", event.currentTarget)
                }
                onFocus={(event) => {
                  setKeyboardField("ssid");
                  rememberFieldSelection("ssid", event.currentTarget);
                }}
                onKeyUp={(event) =>
                  rememberFieldSelection("ssid", event.currentTarget)
                }
                onSelect={(event) =>
                  rememberFieldSelection("ssid", event.currentTarget)
                }
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>

            {needsIdentity ? (
              <div className={styles.field}>
                <label htmlFor="wifi-identity-input">
                  <span>Benutzer</span>
                  <small>Enterprise</small>
                </label>
                <NativeInput
                inputMode={inputMode}
                  id="wifi-identity-input"
                  ref={(control) => {
                    if (control) fieldControlsRef.current.identity = control;
                  }}
                  value={identity}
                  onChange={(event) => {
                    setIdentity(event.currentTarget.value);
                    rememberFieldSelection("identity", event.currentTarget);
                  }}
                  onClick={(event) =>
                    rememberFieldSelection("identity", event.currentTarget)
                  }
                  onFocus={(event) => {
                    setKeyboardField("identity");
                    rememberFieldSelection("identity", event.currentTarget);
                  }}
                  onKeyUp={(event) =>
                    rememberFieldSelection("identity", event.currentTarget)
                  }
                  onSelect={(event) =>
                    rememberFieldSelection("identity", event.currentTarget)
                  }
                  autoCapitalize="none"
                  autoComplete="username"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
            ) : null}

            <div className={styles.field}>
              <label htmlFor="wifi-passphrase-input">
                <span>Passwort</span>
                <small>
                  {canEditPassphrase
                    ? isPassphraseVisible
                      ? "Sichtbar"
                      : "Verdeckt"
                    : "Nicht erforderlich"}
                </small>
              </label>
              <div className={styles.passwordField}>
                <NativeInput
                inputMode={inputMode}
                  id="wifi-passphrase-input"
                  ref={(control) => {
                    if (control) fieldControlsRef.current.passphrase = control;
                  }}
                  type={isPassphraseVisible ? "text" : "password"}
                  value={passphrase}
                  onChange={(event) => {
                    setPassphrase(event.currentTarget.value);
                    rememberFieldSelection("passphrase", event.currentTarget);
                  }}
                  onClick={(event) =>
                    rememberFieldSelection("passphrase", event.currentTarget)
                  }
                  onFocus={(event) => {
                    setKeyboardField("passphrase");
                    rememberFieldSelection("passphrase", event.currentTarget);
                  }}
                  onKeyUp={(event) =>
                    rememberFieldSelection("passphrase", event.currentTarget)
                  }
                  onSelect={(event) =>
                    rememberFieldSelection("passphrase", event.currentTarget)
                  }
                  autoCapitalize="none"
                  autoComplete="current-password"
                  autoCorrect="off"
                  disabled={!canEditPassphrase}
                  placeholder={
                    canEditPassphrase ? "Passwort eingeben" : "Offenes Netzwerk"
                  }
                  spellCheck={false}
                />
                <Button kind="secondary"
                  type="button"
                  className={styles.visibilityButton}
                  onClick={() =>
                    setIsPassphraseVisible((current) => !current)
                  }
                  onPointerDown={(event) => event.preventDefault()}
                  aria-label={
                    isPassphraseVisible
                      ? "Passwort verbergen"
                      : "Passwort anzeigen"
                  }
                  aria-pressed={isPassphraseVisible}
                  disabled={!canEditPassphrase}
                >
                  <AppIcon icon={isPassphraseVisible ? IconEyeOff : IconEye} />
                  <span>{isPassphraseVisible ? "Verbergen" : "Anzeigen"}</span>
                </Button>
              </div>
            </div>

            <Button
              type="submit"
              className={styles.primaryButton}
              disabled={isConnecting}
            >
              Verbinden
            </Button>
          </Form>
        </div>
      </SettingsPagePanel>

      {webKeyboard && keyboardField ? (
        <OnScreenKeyboard
          targetLabel={FIELD_LABELS[keyboardField]}
          onPress={appendKeyboardValue}
          onBackspace={removeKeyboardValue}
          onClear={clearKeyboardValue}
          onHide={() => setKeyboardField(null)}
        />
      ) : null}
    </div>
  );
}
