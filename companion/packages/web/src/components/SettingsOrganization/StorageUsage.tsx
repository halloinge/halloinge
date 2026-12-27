import React, { useEffect, useMemo, useState } from 'react';
import {
  Actions,
  Callout,
  Button,
  InlineLoading,
  NumberInput,
  Panel,
  UsageMeter,
} from "ui";
import {
  useGetOrganizationStorageUsageQuery,
  useUpdateOrganizationStorageLimitMutation,
} from 'ducks/storageUsageApi';
import styles from './styles.module.scss';

type Props = { organizationId: string; canEditLimit: boolean };

const BYTES_PER_MEGABYTE = 1024 * 1024;
const size = (bytes: number) => {
  const megabytes = bytes / BYTES_PER_MEGABYTE;
  if (megabytes < 0.1 && bytes > 0) return '< 0,1 MB';
  return `${megabytes.toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
};

export default function StorageUsage({ organizationId, canEditLimit }: Props) {
  const usage = useGetOrganizationStorageUsageQuery(organizationId, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const [updateLimit, updateState] = useUpdateOrganizationStorageLimitMutation();
  const [limitMegabytes, setLimitMegabytes] = useState('500');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const limitBytes = usage.data?.limitBytes;
  useEffect(() => {
    if (limitBytes == null) return;
    setLimitMegabytes(String(Math.round(limitBytes / BYTES_PER_MEGABYTE)));
  }, [limitBytes]);

  const updateError = useMemo(() => {
    const error = updateState.error as any;
    return (
      error?.data?.message ||
      error?.data?.error ||
      (error ? 'Das Speicherlimit konnte nicht gespeichert werden.' : null)
    );
  }, [updateState.error]);

  const save = async () => {
    setSaved(false);
    const limit = Number(limitMegabytes);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1_000_000) {
      setValidationError('Das Speicherlimit muss eine ganze Zahl zwischen 1 und 1.000.000 MB sein.');
      return;
    }
    setValidationError(null);
    try {
      await updateLimit({ organizationId, limitMegabytes: limit }).unwrap();
      setSaved(true);
    } catch {
      // The mutation state renders the server message.
    }
  };

  const percent = Math.min(100, Math.max(0, usage.data?.percentUsed || 0));
  const danger = Boolean(usage.data?.full || percent >= 90);

  return (
    <section className={styles.storageUsage} aria-labelledby="storage-usage-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="storage-usage-title">Medien-Speicher</h3>
          <p>Der Verbrauch aller Fotos und Videos dieser Organisation.</p>
        </div>
        <Button type="button" kind="tertiary" onClick={() => usage.refetch()} disabled={usage.isFetching}>
          Aktualisieren
        </Button>
      </div>

      {usage.isLoading ? <InlineLoading description="Speichernutzung wird geladen …" /> : null}
      {usage.isError ? (
        <Callout kind="error" title="Speichernutzung konnte nicht geladen werden">
          Bitte versuchen Sie es erneut.
        </Callout>
      ) : null}

      {usage.data ? (
        <>
          <Panel as="article" className={styles.storageCard}>
            <div className={styles.storageValues}>
              <div>
                <span>Belegt</span>
                <strong>{size(usage.data.usedBytes)}</strong>
              </div>
              <div>
                <span>Verfügbar</span>
                <strong>{size(usage.data.remainingBytes)}</strong>
              </div>
              <div>
                <span>Limit</span>
                <strong>{size(usage.data.limitBytes)}</strong>
              </div>
            </div>
            <UsageMeter label={`${Math.round(percent)} Prozent des Speichers belegt`} percent={percent} danger={danger} />
            <p>
              {Math.round(percent).toLocaleString('de-DE')} % belegt · {size(usage.data.usedBytes)} von{' '}
              {size(usage.data.limitBytes)}
            </p>
          </Panel>

          {usage.data.full ? (
            <Callout kind="error" title="Speicherlimit erreicht">
              Neue Fotos und Videos können erst wieder hochgeladen werden, wenn Medien gelöscht oder das Limit erhöht
              wurde.
            </Callout>
          ) : danger ? (
            <Callout kind="warning" title="Speicher fast voll">
              Es sind noch {size(usage.data.remainingBytes)} verfügbar.
            </Callout>
          ) : null}

          {canEditLimit ? (
            <Actions className={styles.storageLimitEditor}>
              <NumberInput labelText="Speicherlimit der Organisation in MB"
                  min="1"
                  max="1000000"
                  step="1"
                  inputMode="numeric"
                  value={limitMegabytes}
                  onChange={(event) => setLimitMegabytes(event.target.value)}
              />
              <Button type="button" onClick={() => void save()} disabled={updateState.isLoading}>
                {updateState.isLoading ? 'Wird gespeichert …' : 'Speicherlimit speichern'}
              </Button>
            </Actions>
          ) : null}

          {validationError || updateError ? (
            <Callout kind="error" title="Speicherlimit nicht gespeichert">
              {validationError || updateError}
            </Callout>
          ) : null}
          {saved ? (
            <Callout kind="success" title="Speicherlimit gespeichert">
              Das neue Limit gilt sofort für alle Medien-Uploads dieser Organisation.
            </Callout>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
