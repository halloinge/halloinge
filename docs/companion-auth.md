# Companion-App selbst hosten

Die Companion-API verwaltet Anmeldung und Sitzungen mit Better Auth in MongoDB. Eine lokale Installation benötigt keinen externen Identitätsanbieter. Die Device-App verwendet weiterhin ihre eigene Kopplung. Für eine Neuinstallation empfiehlt sich der [vollständige Dokploy-Stack](dokploy.md). Er konfiguriert das Routing und die Datenbank automatisch.

## Companion-App separat in Dokploy installieren

Beide Docker-Builds verwenden `companion/` als Kontext. Für die Beispiele ist die öffentliche Adresse `https://companion.example.org`. Ersetze sie durch deine eigene Domain.

| Dienst | Dockerfile im Build-Kontext | Interner Port | Routing |
| --- | --- | --- | --- |
| Companion-API | `packages/api/Dockerfile` | 3000 | `/v1` mit unverändertem Pfad einschließlich WebSocket-Upgrades |
| Companion-App | `packages/web/Dockerfile` | 80 | alle übrigen Pfade |

Konfiguriere die spezifische Regel für `/v1` vor dem SPA-Fallback. Die interne API-Prüfung ist `GET /health`. Lass MongoDB im privaten Netz. Verwende zunächst eine API-Instanz, da Anrufräume und offene WebSocket-Verbindungen im Prozess liegen. Unterdrücke Anfrageparameter, Header und Bodies in Zugriffsprotokollen, insbesondere bei OIDC und Einladungen.

Setze **beim Web-Build** `COMPANION_SELF_HOST_ORIGIN=https://companion.example.org` ohne abschließenden Schrägstrich. Damit werden die drei öffentlichen Web-, API- und Rückleitungsadressen aus derselben Domain abgeleitet. Ohne diese Option bleibt die Prüfung gegen [release-target.ts](../companion/packages/web/release-target.ts) aktiv.

Konfiguriere **nur in der API** die folgenden Laufzeitvariablen. Hinterlege die Datenbankverbindung und die beiden unabhängig erzeugten Zufallswerte als Secrets. `openssl rand -hex 32` erzeugt jeweils einen Wert.

```dotenv
MONGODB_URL=mongodb://mongo:27017/companion
BETTER_AUTH_URL=https://companion.example.org
BETTER_AUTH_SECRET=
BETTER_AUTH_SETUP_TOKEN=
COMPANION_APP_URL=https://companion.example.org
CORS_WHITELIST=https://companion.example.org
FHIR_PUBLIC_BASE_URL=https://companion.example.org/v1/fhir/R4
```

1. Starte die API mit Schreib- und Indexrechten auf der eigenen Datenbank. Die Anmeldung verwendet eigene Sammlungen neben den bestehenden Gruppen und Patienten. Ein einzelner MongoDB-Server genügt.
2. Öffne die Companion-App, wähle **Neues Konto** und gib den Einrichtungscode und ein Passwort mit mindestens zwölf Zeichen ein. Der Code gilt nur für die erste lokale Registrierung bei leerem Kontobestand. Entferne danach `BETTER_AUTH_SETUP_TOKEN` aus der Umgebung. `BETTER_AUTH_SECRET` muss dauerhaft gesichert bleiben. Sichere Geheimnis und Datenbank getrennt.
3. Lege eine Gruppe an. Das Anlegen einer Gruppe verleiht keine globalen Systemrollen. Weitere lokale Zugänge werden über Einladungslinks mit der jeweils eingeladenen Adresse angelegt. Versende einen Link nur an die verifizierte Zielperson. Für den E-Mail-Versand gelten die bestehenden Mail-Einstellungen.
4. Aktiviere für lokale Konten unter **Konto** die Zwei-Faktor-Anmeldung. Hinterlege den angezeigten Schlüssel in der Authenticator-App, verwahre die Wiederherstellungscodes getrennt und bestätige mit einem aktuellen Code. Ein E-Mail-Passwortreset ist bisher nicht eingerichtet.

Lokal können API und Vite auf `http://localhost:9002` und `http://localhost:9200` laufen. Verwende durchgängig denselben Hostnamen. Die API-Adresse für Vite ist dann `REACT_APP_SERVER_BASE_URL=http://localhost:9002/v1/`. Prüfe bestehende lokale Umgebungsdateien vor Eingabe von Zugangsdaten.

## Mobile Companion-App und optionale Benachrichtigungen

Für die verpackte App eine feste HTTPS-Adresse beim Build verwenden. Die Web-Variante mit `same-origin` ist dafür ungeeignet. In `CORS_WHITELIST` der API die tatsächlich verwendeten Ursprünge der eigenen App zusätzlich zum Web-Frontend einzeln erlauben. Die Standardwerte der aktuellen Pakete sind `capacitor://localhost` für iOS und `https://localhost` für Android. Keine Platzhalter oder fremden Domains zulassen. Die [Anmeldung](../companion/packages/web/src/helpers/identityRequest.ts) nutzt den nativen HTTP-Client für das Sitzungscookie, der Browser weiterhin Fetch. Anmeldeanfragen folgen keinen automatischen Weiterleitungen im nativen Client. Die externen Anmeldeanbieter brauchen für die jeweilige App eine eigene Abnahme.

Für optionale Hinweise nur im API-Dienst `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` und `FIREBASE_PRIVATE_KEY_BASE64` als Geheimnisse des passenden Firebase-Projekts konfigurieren. Die App-Pakete benötigen die zugehörigen Firebase-Clientkonfigurationen. Für iOS müssen zusätzlich Signatur, Push-Berechtigung und APNs-Anbindung stimmen. Niemals den privaten Schlüssel in eine App oder Vite-Variable übernehmen.

Unter **Konto** lässt sich der Versand pro Anmeldung aktivieren und abschalten. `GET /v1/mobile/push` zeigt den Status. `PUT` speichert nach Zustimmung Plattform und Token, `DELETE` entfernt die Zuordnung. Alle drei Aufrufe erfordern eine Benutzersitzung. Ohne Versandkonfiguration bleiben Anfragen in der App verfügbar.

## Erstes Konto mit Docker-Freigaben

Der [Selfhosting-Stack mit Runner](dokploy.md#selfhosting-mit-docker-runner) aktiviert `OMAT_RUNNER_BOOTSTRAP_ADMIN=true` für die Companion-API. Bei eingerichteter Image-Verwaltung bekommt ausschließlich das erste lokale Konto, das auf einer leeren Instanz mit `BETTER_AUTH_SETUP_TOKEN` registriert wird, die Zusatzrolle `runner-admin`. Für Freigaben im App-Store muss dieses Konto auch die Apps der gewählten Person verwalten dürfen. Die globale Rolle `admin` wird dabei nicht vergeben.

Die Instanz gilt nur als leer, wenn noch keine anderen Anmeldekonten, Gruppenmitglieder oder Identitätszuordnungen vorhanden sind. Einladungen, OIDC-Anmeldungen und die Zuordnung bestehender Konten lösen die Vergabe nicht aus. Mit `OMAT_RUNNER_BOOTSTRAP_ADMIN=false` vor der Erstregistrierung lässt sie sich ausschalten. Eine spätere Änderung des Schalters ändert vorhandene Rollen nicht. Zum gezielten Vergeben oder Entziehen siehe [Betreiberkonto verwalten](../tools/omat-runner/README.md#betreiberkonto-verwalten).

## Optionales OIDC, beispielsweise Keycloak

Verwende einen eigenen vertraulichen Client mit Authorization Code Flow, PKCE S256, OIDC Discovery und einer verifizierten E-Mail-Adresse. Beschränke die Anmeldung beim Anbieter auf die berechtigten Nutzer. Die MFA-Richtlinie für diese Personen liegt beim Anbieter. Eine Installation von OpenHealth oder ein gemeinsam genutzter Realm ist keine Voraussetzung.

```dotenv
OIDC_ISSUER=https://login.example.org/realms/companion
OIDC_CLIENT_ID=companion
OIDC_CLIENT_SECRET=
```

Setze alle drei Variablen oder lasse alle weg. Der Issuer muss exakt dem Discovery-Dokument entsprechen. Die Anbieter-ID enthält die ersten 16 Hex-Zeichen des SHA-256-Wertes des Issuers. Die exakte Callback-URL lässt sich vor dem ersten Start im API-Container ermitteln.

```sh
node -e 'const {createHash}=require("node:crypto"); console.log(new URL("/v1/auth/callback/oidc-"+createHash("sha256").update(process.env.OIDC_ISSUER).digest("hex").slice(0,16),process.env.BETTER_AUTH_URL).href)'
```

Registriere nur diese exakte URL beim Anbieter. Nach dem Neustart gibt `GET /v1/session/config` die öffentliche Anbieter-ID zurück. Ein erster OIDC-Login erstellt ein eigenes Konto ohne Gruppenzuordnung. Gleiche E-Mail-Adressen führen zu keiner automatischen Verknüpfung. Bei einem Wechsel des Issuers ist eine neue Identitätsprüfung nötig. Lokale Abmeldung beendet die Companion-Sitzung. Eine noch gültige Sitzung beim Identitätsanbieter kann eine erneute Anmeldung erlauben.

## Optional mit Apple oder Google anmelden

Die Anmeldung im Browser lässt sich je Anbieter unabhängig für die Companion-API aktivieren. Verwende die öffentliche HTTPS-Adresse der API einschließlich des folgenden Rückgabepfads. Die Werte gehören nur in die Serverkonfiguration.

| Anbieter | API-Variablen | Rückgabepfad |
| --- | --- | --- |
| [Google](https://www.better-auth.com/docs/authentication/google) | `COMPANION_GOOGLE_CLIENT_ID` und `COMPANION_GOOGLE_CLIENT_SECRET` | `/v1/auth/callback/google` |
| [Apple](https://www.better-auth.com/docs/authentication/apple) | `COMPANION_APPLE_CLIENT_ID` und `COMPANION_APPLE_CLIENT_SECRET` | `/v1/auth/callback/apple` |

Google benötigt einen Web-Client. Bei Apple die Services-ID und ein zeitlich begrenztes, signiertes Client-Secret verwenden und die Erneuerung vor Ablauf einplanen. Den privaten Signaturschlüssel außerhalb der Anwendung aufbewahren. Am Proxy muss die Rückgabe von Apple auch als Formular-POST möglich sein.

Je Anbieter beide Werte setzen oder beide weglassen. Nach dem Neustart enthält `GET /v1/session/config` unter `logins` nur die Namen konfigurierter Anbieter. Zur ersten Anmeldung den Einladungslink verwenden. Die vom Anbieter bestätigte Adresse muss der Einladung entsprechen. Das gilt auch bei einer privaten Relay-Adresse von Apple. Bestehende Konten werden nicht anhand einer gleichen E-Mail-Adresse zusammengeführt. Eine Gruppenmitgliedschaft setzt weiterhin die Annahme der Einladung voraus.

Vor dem Einsatz mit echten Konten den gesamten Ablauf mit einem Testkonto je Anbieter durchspielen und auch eine falsche Einladung prüfen. Die automatisierten Tests verwenden simulierte Antworten.

## Bestehende Konten umstellen

Führe zunächst eine Wiederherstellungsprobe mit einer Kopie durch. Dokumentiere vor Abschaltung des Altanbieters für jedes Konto die bisherige Besitzer-ID, geprüfte Zieladresse und benötigten Rollen. Sichere die bisherigen Daten und das alte Deployment für einen kontrollierten Rückweg. Alte Passwörter, MFA-Geheimnisse und Anmeldetokens werden nicht übernommen.

Für einen **neuen lokalen Zugang** zu einem bestehenden Besitzer prüft der Betreiber die Identität unabhängig von der E-Mail-Adresse. Führe im privaten Terminal unter `packages/api` mit gesetztem `MONGODB_URL` nach dem ersten API-Start folgenden Befehl für genau eine bestätigte Zuordnung aus.

```sh
node scripts/authorize-account.mjs person@example.invalid 'auth0|bisherige-id'
```

Der Befehl verlangt einen vorhandenen Besitzer. Optional dürfen ausdrücklich genehmigte Rollen wie `ai`, `debug` oder `admin` als weitere Argumente folgen. Übermittle den ausgegebenen Einmalcode vertraulich. Er gilt 30 Minuten und wird nur als Prüfsumme gespeichert. Eine erneute Ausstellung ersetzt den vorigen Code. Die Person verwendet die geprüfte Adresse und den Code bei **Neues Konto**. Danach prüfen, ob Gruppen, Rollen und Kopplungen stimmen. MFA erneut einrichten. Für schon angelegte Konten oder einen direkten Übergang zu OIDC ist dieser Befehl nicht geeignet. Erst die Identität prüfen und die Zuordnung in einer getrennten, kontrollierten Migration vornehmen.

Die API liest Rollen und frühere Besitzer-IDs aus `companionIdentities`. Die bestehende Bibliothek `@internetderdinge/api` bringt das Auth0-SDK weiterhin transitiv mit. Der [Moduladapter](../companion/packages/api/src/auth/shared-resolver.mjs) ersetzt ihre beiden Identitätsmodule beim Start und in Vitest. Starte die API über `src/index.ts`. Prüfe bei jedem Bibliotheksupdate den Start ohne Auth0-Variablen, Anmeldung, Profil, Rechte, API-Schlüssel und WebSockets. Die alten Felder `auth0User` und die Rollen-Claim-URL dienen der Datenkompatibilität. Alte Verwaltungsendpunkte für MFA und Kontolöschung sind stillgelegt. Die Web-App nutzt dafür Better Auth. Ein optionaler separater IoT-Dienst erfordert bei Nutzung eine HTTPS-Adresse in `IOT_API_URL` und einen serverseitigen `IOT_API_TOKEN`.

## OpenHealth mit synthetischen Testdaten

Die Schnittstelle ist standardmäßig aus. Aktiviere sie ausschließlich auf einer isolierten Testinstanz mit synthetischen Daten. Setze dort beispielsweise `OPENHEALTH_FHIR_BASE_URL=https://example.invalid/companion/`. Diese feste HTTPS-Basis endet mit einem Schrägstrich. Sie bestimmt die Referenzen im Dokument und ist kein Ziel für Netzwerkanfragen.

Melde dich erneut an. Öffne unter **Apps** die gespeicherten Ereignisse der Einnahmeerkennung und wähle **OpenHealth · FHIR-Testexport**. Die App fordert die Freigabe an, erstellt eine lokale Datei und widerruft die Freigabe. Bereits heruntergeladene Kopien bleiben bestehen. Die Datei enthält Name, Geburtsdatum, Patienten- und Ereignis-ID, Kalendertag in Berlin und das Ergebnis der automatischen Erkennung. Es werden keine Bilder, Rohantworten oder Modellbewertungen übertragen. Unvollständige Patientendaten und fehlgeschlagene Erkennungen blockieren den Export.

Das [OpenHealth-Profil FHIR-R4-observation/1](https://github.com/whatifthisworks/openhealth/blob/main/packages/fhir/README.md) erwartet den ursprünglichen JSON-Text und dieselbe feste Basis. Das Bundle vom Typ `collection` enthält genau einen Patient und eine finale Observation. Die normale FHIR-R4-API bleibt erhalten.

| Aufruf unter `/v1/fhir/R4/Patient/{id}/openhealth` | Funktion |
| --- | --- |
| `POST /permission` mit `{"confirm":true}` | Freigabe für angemeldetes Konto, Gruppe, Patient und Referenzbasis für maximal 15 Minuten |
| `GET /Observation/{eventId}` | Prüft Rechte und Zuordnung erneut und liefert das Bundle für eine einzelne Sturz- oder Einnahmeerkennung |
| `DELETE /permission` | Widerruft die Freigabe |

Die API protokolliert Freigabe, Abruf und Widerruf in `fhirAuditEvents`. Geräte- und API-Schlüssel können keine Vorschau anfordern. Für einen späteren produktiven Austausch sind die Zielinstanz, die Zuordnung der Patienten, der konkrete Transport und die fachliche Freigabe separat festzulegen. Der Testexport startet keine Synchronisierung.
