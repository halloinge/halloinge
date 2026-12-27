import React, { forwardRef, useEffect, useState } from "react";
import { Anchor, Callout, ComboBox, Input } from "ui";
import type { SelectInstance } from "react-select";
import { appsApi } from "ducks/appsApi";

type Place = { id?: number; label: string; location: string };
type Props = {
  patientId: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
};

const LocationSelect = forwardRef<SelectInstance<Place, false>, Props>(function LocationSelect(
  { patientId, name, value, onChange, onBlur, error }, ref,
) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Place | null>(null);
  const search = input.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { currentData, isFetching, isError } = appsApi.useGetWeatherLocationsQuery(
    { patientId, q: query },
    { skip: query.length < 3 || query !== search },
  );
  const waiting = search.length >= 3 && (query !== search || isFetching);
  const failed = query === search && isError;
  const options: Place[] = search.length >= 3 && query === search && !isFetching && !isError
    ? currentData || [] : [];

  return (
    <Input
      id="weather-location"
      labelText="Standort"
      invalid={!!error}
      invalidText={error}
      helperText={
        <span id="weather-location-help">
          Mindestens 3 Zeichen eines Ortes oder einer Postleitzahl eingeben.
          {" "}Ortsdaten: <Anchor href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</Anchor>
          {" / "}<Anchor href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</Anchor>
        </span>
      }
    >
      <ComboBox<Place, false>
        creatable
        ref={ref}
        name={name}
        inputId="weather-location"
        instanceId="weather-location"
        aria-labelledby="weather-location-label"
        aria-describedby={error ? "weather-location-error weather-location-help" : "weather-location-help"}
        aria-invalid={Boolean(error)}
        className="ui-react-select-container"
        placeholder="Ort oder Postleitzahl suchen …"
        value={value ? (selected?.location === value ? selected : { label: value, location: value }) : null}
        inputValue={input}
        onInputChange={next => setInput(next.slice(0, 160))}
        onChange={place => {
          setSelected(place);
          onChange(place?.location || "");
        }}
        onCreateOption={text => {
          const place = { label: text.trim(), location: text.trim() };
          setSelected(place);
          onChange(place.location);
        }}
        onBlur={onBlur}
        options={options}
        getOptionValue={place => String(place.id ?? place.location)}
        getOptionLabel={place => place.label}
        filterOption={null}
        isClearable
        isLoading={waiting}
        loadingMessage={() => "Orte werden gesucht …"}
        noOptionsMessage={() => search.length < 3
          ? "Bitte mindestens 3 Zeichen eingeben."
          : failed ? "Ortssuche nicht erreichbar. Ort manuell übernehmen."
            : "Keine passenden Orte gefunden."}
        formatCreateLabel={text => `„${text.trim()}“ manuell übernehmen`}
        isValidNewOption={text => text.trim().length > 0 && text.trim().length <= 160}
        createOptionPosition="last"
        maxMenuHeight={280}
        menuPlacement="auto"
      />
      {failed && <Callout kind="warning">Die Ortssuche ist gerade nicht erreichbar. Du kannst den Ort manuell übernehmen.</Callout>}
    </Input>
  );
});

export default LocationSelect;
