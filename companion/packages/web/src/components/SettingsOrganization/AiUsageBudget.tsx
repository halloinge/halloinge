import React, { useEffect, useMemo, useState } from "react";
import { Callout, Button, InlineLoading, NumberInput, Panel, UsageMeter } from "ui";
import {
  useGetOrganizationAiUsageQuery,
  useUpdateOrganizationAiBudgetMutation,
  type AiUsagePeriod,
} from "ducks/aiUsageApi";
import styles from "./styles.module.scss";

type Props = { organizationId: string };

const euro = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const integer = new Intl.NumberFormat("de-DE");

const providerLabel = (provider: string) => {
  if (provider === "openai") return "OpenAI";
  if (provider === "gemini") return "Google Gemini";
  if (provider === "twilio") return "Twilio Telefonie";
  return provider.charAt(0).toUpperCase() + provider.slice(1);
};

const percentUsed = (period: AiUsagePeriod) => {
  if (!period.limitEur) return 0;
  return Math.min(
    100,
    Math.max(
      0,
      ((period.costEur + period.reservedCostEur) / period.limitEur) * 100
    )
  );
};

function BudgetProgress({
  label,
  period,
}: {
  label: string;
  period: AiUsagePeriod;
}) {
  const percent = percentUsed(period);
  return (
    <Panel as="article" className={styles.budgetCard}>
      <div className={styles.budgetCardHeader}>
        <h4>{label}</h4>
        <strong>
          {euro.format(period.costEur)}
          {period.limitEur == null ? "" : ` / ${euro.format(period.limitEur)}`}
        </strong>
      </div>
      <UsageMeter label={`${label}: ${Math.round(percent)} Prozent verbraucht`} percent={percent} />
      <p>
        {period.limitEur == null
          ? "Kein festes Limit gesetzt"
          : `${euro.format(period.remainingEur || 0)} verbleibend`}
        {period.reservedCostEur > 0
          ? ` · ${euro.format(period.reservedCostEur)} gerade reserviert`
          : ""}
      </p>
    </Panel>
  );
}

export default function AiUsageBudget({ organizationId }: Props) {
  const usage = useGetOrganizationAiUsageQuery(organizationId, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const [updateBudget, updateState] = useUpdateOrganizationAiBudgetMutation();
  const [dailyLimit, setDailyLimit] = useState("");
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [maxCallMinutes, setMaxCallMinutes] = useState("30");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const budgetOrganization = usage.data?.organization;
  const daily = usage.data?.budget?.dailyLimitEur;
  const monthly = usage.data?.budget?.monthlyLimitEur;
  const minutes = usage.data?.budget?.maxCallMinutes;
  useEffect(() => {
    if (minutes == null) return;
    setDailyLimit(daily?.toString() || "");
    setMonthlyLimit(monthly?.toString() || "");
    setMaxCallMinutes(minutes.toString());
  }, [budgetOrganization, daily, monthly, minutes]);

  const updateError = useMemo(() => {
    const error = updateState.error as any;
    return (
      error?.data?.message ||
      error?.data?.error ||
      (error ? "Die Budgetgrenzen konnten nicht gespeichert werden." : null)
    );
  }, [updateState.error]);

  const save = async () => {
    setSaved(false);
    const daily = dailyLimit.trim()
      ? Number(dailyLimit.replace(",", "."))
      : null;
    const monthly = monthlyLimit.trim()
      ? Number(monthlyLimit.replace(",", "."))
      : null;
    if (
      (daily != null && (!Number.isFinite(daily) || daily <= 0)) ||
      (monthly != null && (!Number.isFinite(monthly) || monthly <= 0))
    ) {
      setValidationError(
        "Limits müssen positive Eurobeträge sein. Leere Felder bedeuten: kein Limit."
      );
      return;
    }
    if (daily != null && monthly != null && monthly < daily) {
      setValidationError(
        "Das Monatslimit muss mindestens so hoch wie das Tageslimit sein."
      );
      return;
    }
    const callMinutes = Number(maxCallMinutes);
    if (
      !Number.isInteger(callMinutes) ||
      callMinutes < 1 ||
      callMinutes > 240
    ) {
      setValidationError(
        "Die maximale Gesprächsdauer muss zwischen 1 und 240 Minuten liegen."
      );
      return;
    }
    setValidationError(null);
    try {
      await updateBudget({
        organizationId,
        dailyLimitEur: daily,
        monthlyLimitEur: monthly,
        timeZone: usage.data?.timeZone || "Europe/Berlin",
        maxCallMinutes: callMinutes,
      }).unwrap();
      setSaved(true);
    } catch {
      // The mutation state renders the server message.
    }
  };

  const available = usage.data?.budget && usage.data.today && usage.data.month &&
    usage.data.costCalculation && Array.isArray(usage.data.providers);

  return (
    <section className={styles.aiUsage} aria-labelledby="ai-usage-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="ai-usage-title">Nutzung und Kostenlimit</h3>
          <p>
            KI-Token, Telefonminuten und Kosten werden organisationsweit nach
            Anbieter zusammengeführt.
          </p>
        </div>
        <Button
          type="button"
          kind="tertiary"
          onClick={() => usage.refetch()}
          disabled={usage.isFetching}
        >
          Aktualisieren
        </Button>
      </div>

      {usage.isLoading ? (
        <InlineLoading description="Nutzung wird geladen …" />
      ) : null}
      {usage.isError || (usage.data && !available) ? (
        <Callout
          kind="error"
          title="Nutzung konnte nicht geladen werden"
        >
          Bitte versuchen Sie es erneut.
        </Callout>
      ) : null}

      {available ? (
        <>
          <div className={styles.budgetGrid}>
            <BudgetProgress label="Heute" period={usage.data.today} />
            <BudgetProgress label="Dieser Monat" period={usage.data.month} />
          </div>

          <div className={styles.providerGrid}>
            {usage.data.providers.map((provider) => (
              <Panel as="article" className={styles.providerCard} key={provider.provider}>
                <header>
                  <h4>{providerLabel(provider.provider)}</h4>
                  <span>{euro.format(provider.month.costEur)} im Monat</span>
                </header>
                {provider.provider === "twilio" ? (
                  <dl>
                    <div>
                      <dt>Minuten heute</dt>
                      <dd>
                        {(provider.today.durationSeconds / 60).toLocaleString(
                          "de-DE",
                          { maximumFractionDigits: 1 }
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Minuten im Monat</dt>
                      <dd>
                        {(provider.month.durationSeconds / 60).toLocaleString(
                          "de-DE",
                          { maximumFractionDigits: 1 }
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Anrufe im Monat</dt>
                      <dd>{integer.format(provider.month.calls)}</dd>
                    </div>
                    <div>
                      <dt>Noch geschätzt</dt>
                      <dd>
                        {integer.format(provider.month.estimatedRequests)}
                      </dd>
                    </div>
                    <div>
                      <dt>Twilio-Rufnummern</dt>
                      <dd>{integer.format(provider.month.phoneNumbers)}</dd>
                    </div>
                  </dl>
                ) : (
                  <dl>
                    <div>
                      <dt>Tokens heute</dt>
                      <dd>{integer.format(provider.today.totalTokens)}</dd>
                    </div>
                    <div>
                      <dt>Tokens im Monat</dt>
                      <dd>{integer.format(provider.month.totalTokens)}</dd>
                    </div>
                    <div>
                      <dt>Input / Output</dt>
                      <dd>
                        {integer.format(provider.month.inputTokens)} /{" "}
                        {integer.format(provider.month.outputTokens)}
                      </dd>
                    </div>
                    <div>
                      <dt>Davon Cache / Reasoning</dt>
                      <dd>
                        {integer.format(provider.month.cachedInputTokens)} /{" "}
                        {integer.format(provider.month.reasoningTokens)}
                      </dd>
                    </div>
                    <div>
                      <dt>Anfragen</dt>
                      <dd>{integer.format(provider.month.requests)}</dd>
                    </div>
                  </dl>
                )}
                <p className={styles.models}>
                  {provider.models.length
                    ? provider.models.join(", ")
                    : "Noch kein Modellverbrauch"}
                </p>
              </Panel>
            ))}
          </div>

          <Panel className={styles.limitEditor}>
            <div>
              <h4>Feste Organisationslimits</h4>
              <p>
                Vor jedem kostenpflichtigen Aufruf wird Budget reserviert. Ist
                eine Grenze erreicht, wird der Aufruf blockiert.
              </p>
            </div>
            <div className={styles.limitFields}>
              <NumberInput labelText="Tageslimit in Euro"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={dailyLimit}
                  onChange={(event) => setDailyLimit(event.target.value)}
                  placeholder="Kein Limit"
              />
              <NumberInput labelText="Monatslimit in Euro"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={monthlyLimit}
                  onChange={(event) => setMonthlyLimit(event.target.value)}
                  placeholder="Kein Limit"
              />
              <NumberInput labelText="Max. Minuten je Telefonat"
                  min="1"
                  max="240"
                  step="1"
                  value={maxCallMinutes}
                  onChange={(event) => setMaxCallMinutes(event.target.value)}
              />
              <Button
                type="button"
                onClick={() => void save()}
                disabled={updateState.isLoading}
              >
                {updateState.isLoading
                  ? "Wird gespeichert …"
                  : "Kostenlimits speichern"}
              </Button>
            </div>
            {validationError || updateError ? (
              <Callout kind="error" title="Limits nicht gespeichert">
                {validationError || updateError}
              </Callout>
            ) : null}
            {saved ? (
              <Callout
                kind="success"
                title="Kostenlimits gespeichert"
              >
                Die Tages- und Monatsgrenzen gelten jetzt für die gesamte
                Organisation.
              </Callout>
            ) : null}
            <small>
              Twilio-Gesprächskosten werden nach Anrufende aus der Twilio-
              Abrechnung übernommen; solange diese noch nicht verfügbar ist,
              wird der konfigurierte Tarif verwendet. Für USD-Preise gilt der
              serverseitige Snapshot-Kurs; aktuell{" "}
              {usage.data.costCalculation.usdToEurRate.toLocaleString("de-DE")}{" "}
              EUR je USD.
            </small>
          </Panel>
        </>
      ) : null}
    </section>
  );
}
