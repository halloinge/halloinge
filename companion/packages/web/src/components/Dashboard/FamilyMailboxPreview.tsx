import React, { useEffect, useState } from "react";
import { Empty, InlineLoading, LoadError } from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconMail, IconMicrophone, IconPhoto, IconVideo } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import ButtonRouter from "components/ButtonRouter";
import { appsApi } from "ducks/appsApi";
import styles from "./familyMailbox.module.scss";

type Entry = {
  id: string;
  kind: "text" | "media";
  text?: string;
  description?: string;
  contentType?: string;
  createdAt?: string;
  openedAt?: string | null;
};

function Message({
  entry,
  patientId,
  path,
}: {
  entry: Entry;
  patientId: string;
  path: string;
}) {
  const { t, i18n } = useTranslation();
  const [getContent] = appsApi.useGetPhotoContentMutation();
  const [preview, setPreview] = useState("");
  const isImage = entry.contentType?.startsWith("image/");
  const isAudio = entry.contentType?.startsWith("audio/");
  const isVideo = entry.contentType?.startsWith("video/");
  const label = t(
    isImage ? "Photo" : isAudio ? "Voice message" : isVideo ? "Video" : "Text"
  );
  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let objectUrl = "";
    void getContent({ patientId, photoId: entry.id })
      .unwrap()
      .then((url: string) => {
        objectUrl = url;
        if (active) setPreview(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [entry.id, getContent, isImage, patientId]);
  return (
    <li>
      <ButtonRouter isPlain to={path} className={styles.message}>
        <span className={styles.preview}>
          {preview ? (
            <img src={preview} alt="" />
          ) : (
            <AppIcon
              icon={
                isAudio
                  ? IconMicrophone
                  : isVideo
                  ? IconVideo
                  : isImage
                  ? IconPhoto
                  : IconMail
              }
            />
          )}
        </span>
        <span className={styles.copy}>
          <strong>{label}</strong>
          {(entry.text || entry.description) && (
            <span className={styles.excerpt}>
              {entry.text || entry.description}
            </span>
          )}
          <small>
            {t(entry.openedAt ? "Opened on device" : "Not opened yet")}
          </small>
          {entry.createdAt && (
            <time dateTime={entry.createdAt}>
              {new Date(entry.createdAt).toLocaleDateString(i18n.language, {
                day: "numeric",
                month: "short",
              })}
            </time>
          )}
        </span>
      </ButtonRouter>
    </li>
  );
}

export default function FamilyMailboxPreview({
  patientId,
  path,
}: {
  patientId: string;
  path: string;
}) {
  const { t } = useTranslation();
  const mailbox = appsApi.useGetFamilyMailboxQuery(
    { patientId },
    { pollingInterval: 30_000, refetchOnFocus: true, refetchOnReconnect: true }
  );
  const entries = (mailbox.currentData || []) as Entry[];
  return (
    <div>
      {mailbox.isFetching && !mailbox.currentData ? (
        <InlineLoading description={t("Loading messages...")} />
      ) : mailbox.isError ? (
        <LoadError onReload={() => mailbox.refetch()} retryLabel={t("Retry")}>
          {t("Messages could not be loaded.")}
        </LoadError>
      ) : entries.length ? (
        <ul className={styles.messages}>
          {entries.slice(0, 3).map((entry) => (
            <Message
              key={`${patientId}-${entry.kind}-${entry.id}`}
              entry={entry}
              patientId={patientId}
              path={path}
            />
          ))}
        </ul>
      ) : (
        <Empty compact>{t("No family messages yet. Share your first moment.")}</Empty>
      )}
      {!entries.length && !mailbox.isFetching && (
        <ButtonRouter isLink kind="tertiary" to={path}>
          {t("Send a message")}
        </ButtonRouter>
      )}
    </div>
  );
}
