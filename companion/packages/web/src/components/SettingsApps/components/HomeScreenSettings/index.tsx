import React, { useEffect, useState } from "react";
import { Callout, Checkbox, Empty, Panel, Select, TextArea, TextInput } from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconCalendarWeek, IconMessage2, IconSunWind } from "@tabler/icons-react";
import { Controller } from "react-hook-form";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import styles from "../../styles.module.scss";

function AlbumPreview({ patientId, selection, contentType }: { patientId: string; selection: string; contentType?: string }) {
  const [getContent] = appsApi.useGetPhotoContentMutation();
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setUrl("");
    if (selection.startsWith("media:") && contentType && !contentType.startsWith("audio/")) {
      void getContent({ patientId, photoId: selection.slice(6) }).unwrap().then((value: string) => {
        if (!active) { URL.revokeObjectURL(value); return; }
        objectUrl = value;
        setUrl(value);
      }).catch(() => {});
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [patientId, selection, contentType, getContent]);
  if (!url) return null;
  return contentType?.startsWith("video/")
    ? <video className={styles.homeScreenAlbumPreview} src={url} controls preload="metadata" />
    : <img className={styles.homeScreenAlbumPreview} src={url} alt="Ausgewählter Beitrag aus dem Fotoalbum" />;
}

export default function HomeScreenSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const photos = appsApi.useGetPhotosQuery({ patientId: patient.id });
  const texts = appsApi.useGetHomeScreenTextsQuery({ patientId: patient.id });
  const albumOptions = [
    ...(photos.currentData || []).map((photo: any, index: number) => ({
      value: `media:${photo.id}`,
      label: photo.description || `${photo.contentType.startsWith("audio/") ? "Sprachnachricht" : photo.contentType.startsWith("video/") ? "Video" : "Foto"} ${index + 1}`,
    })),
    ...(texts.currentData || []).map((text: any) => ({ value: `text:${text.id}`, label: `Text: ${text.text.slice(0, 100)}` })),
  ];
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      showWeather: entryData?.homeScreen?.showWeather !== false,
      showNextCalendarEntry:
        entryData?.homeScreen?.showNextCalendarEntry !== false,
      contentType: entryData?.homeScreen?.albumItem ? "album" : entryData?.homeScreen?.announcement?.title ? "announcement" : "none",
      albumItem: entryData?.homeScreen?.albumItem ? `${entryData.homeScreen.albumItem.kind}:${entryData.homeScreen.albumItem.id}` : "",
      announcementTitle:
        entryData?.homeScreen?.announcement?.title || "",
      announcementBody:
        entryData?.homeScreen?.announcement?.body || "",
    }),
    prepareSubmit: (values) => ({
      homeScreen: {
        showWeather: Boolean(values.showWeather),
        showNextCalendarEntry: Boolean(values.showNextCalendarEntry),
        albumItem: values.contentType === "album" && values.albumItem
          ? { kind: values.albumItem.split(":")[0], id: values.albumItem.split(":")[1] }
          : null,
        announcement: values.contentType === "announcement"
          ? {
              title: values.announcementTitle.trim(),
              body: values.announcementBody.trim(),
            }
          : null,
      },
    }),
  });
  const { control, register, watch } = store.form;
  const showWeather = watch("showWeather");
  const showNextCalendarEntry = watch("showNextCalendarEntry");
  const contentType = watch("contentType");
  const announcementEnabled = contentType === "announcement";
  const selectedAlbumItem = watch("albumItem");
  const selectedAlbumLabel = albumOptions.find((item) => item.value === selectedAlbumItem)?.label;
  const announcementTitle = watch("announcementTitle")?.trim();
  const announcementBody = watch("announcementBody")?.trim();

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Startbildschirm speichern"
      title="Startbildschirm"
      wrapperClasses={styles.homeScreenSettings}
    >
      <div className={styles.homeScreenOptions}>
        <Controller
          control={control}
          name="showWeather"
          render={({ field }) => (
            <Checkbox
              id="home-screen-weather"
              labelText={
                <span>
                  <AppIcon icon={IconSunWind} />
                  Aktuelles Wetter anzeigen
                </span>
              }
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              checked={Boolean(field.value)}
              onChange={(event) => field.onChange(event.currentTarget.checked)}
            />
          )}
        />
        <Controller
          control={control}
          name="showNextCalendarEntry"
          render={({ field }) => (
            <Checkbox
              id="home-screen-calendar"
              labelText={
                <span>
                  <AppIcon icon={IconCalendarWeek} />
                  Nächsten Termin anzeigen
                </span>
              }
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              checked={Boolean(field.value)}
              onChange={(event) => field.onChange(event.currentTarget.checked)}
            />
          )}
        />
      </div>

      <Panel as="section" className={styles.homeScreenAnnouncement}>
        <header>
          <AppIcon icon={IconMessage2} />
          <div>
            <h3>Hinweis oder Fotoalbum</h3>
            <p>Wähle einen persönlichen Hinweis oder einen Beitrag aus dem Fotoalbum.</p>
          </div>
        </header>
        <Controller control={control} name="contentType" render={({ field }) => (
          <Select {...field} id="home-screen-content" labelText="Auf dem Startbildschirm anzeigen">
            <option value="none">Kein zusätzlicher Inhalt</option>
            <option value="announcement">Aktueller Hinweis</option>
            <option value="album">Beitrag aus dem Fotoalbum</option>
          </Select>
        )} />
        {contentType === "album" ? (
          <div className={styles.homeScreenAnnouncementFields}>
            <Controller control={control} name="albumItem"
              rules={{ validate: (value) => contentType !== "album" || Boolean(value) }}
              render={({ field, fieldState }) => (
                <Select {...field} id="home-screen-album-item" labelText="Beitrag auswählen"
                  invalid={Boolean(fieldState.error)} invalidText="Bitte einen Beitrag auswählen.">
                  <option value="">Bitte auswählen</option>
                  {selectedAlbumItem && !selectedAlbumLabel ? <option value={selectedAlbumItem}>Gespeicherter Beitrag (nicht verfügbar)</option> : null}
                  {albumOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </Select>
              )} />
            <AlbumPreview patientId={patient.id} selection={selectedAlbumItem || ""}
              contentType={(photos.currentData || []).find((photo: any) => `media:${photo.id}` === selectedAlbumItem)?.contentType} />
            <p>Antippen auf dem Gerät öffnet das Fotoalbum.</p>
            {photos.isLoading || texts.isLoading ? <p>Fotoalbum wird geladen …</p> : null}
            {photos.isError || texts.isError ? <Callout kind="error">Das Fotoalbum konnte nicht vollständig geladen werden. Bitte die Seite erneut öffnen.</Callout> : null}
            {!photos.isLoading && !texts.isLoading && !photos.isError && !texts.isError && !albumOptions.length ? <Empty compact>Noch keine Beiträge vorhanden. Füge zuerst im Fotoalbum einen Beitrag hinzu.</Empty> : null}
          </div>
        ) : null}
        {announcementEnabled ? (
          <div className={styles.homeScreenAnnouncementFields}>
            <TextInput
              id="home-screen-announcement-title"
              labelText="Überschrift"
              maxLength={120}
              {...register("announcementTitle", {
                validate: (value) =>
                  !announcementEnabled || Boolean(value.trim()),
                maxLength: 120,
              })}
            />
            <TextArea
              id="home-screen-announcement-body"
              labelText="Text"
              rows={4}
              maxLength={320}
              {...register("announcementBody", { maxLength: 320 })}
            />
          </div>
        ) : null}
      </Panel>

      <section className={styles.homeScreenPreview} aria-label="Vorschau">
        <div>
          <span>09:41</span>
          <small>Samstag, 29. August</small>
          {showWeather ? (
            <small aria-label="Beispielwetter">
              <AppIcon icon={IconSunWind} /> 21 °C · Heiter
            </small>
          ) : null}
        </div>
        {contentType === "album" || announcementEnabled || showNextCalendarEntry ? (
          <Panel as="article" >
            <small>{contentType === "album" ? "Fotoalbum" : announcementEnabled ? "Aktueller Hinweis" : "Als Nächstes"}</small>
            <strong>
              {contentType === "album" ? selectedAlbumLabel || "Beitrag auswählen" : announcementEnabled && announcementTitle
                ? announcementTitle
                : "Spaziergang um 14:30 Uhr"}
            </strong>
            {announcementEnabled && announcementBody ? (
              <span>{announcementBody}</span>
            ) : null}
          </Panel>
        ) : null}
      </section>
    </SettingsContentWrapper>
  );
}
