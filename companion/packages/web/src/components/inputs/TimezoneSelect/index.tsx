import React from "react";
import { ComboBox, Input } from "ui";
import timezones from "timezones.json";
import { components } from "react-select";

export default function TimezoneSelect({
  value,
  labelText,
  helperText,
  onChange,
}: any) {
  const selectedTimezone = timezones.find((t) => t.utc.includes(value));

  const Option = (props: any) => {
    return <components.Option {...props}>{props.data.text}</components.Option>;
  };

  return (
    <Input labelText={labelText} helperText={helperText}>
      <ComboBox
        bounded
        className="ui-react-select-container"
        options={timezones}
        components={{ Option }}
        getOptionLabel={(e) => e.text}
        onChange={onChange}
        value={selectedTimezone}
      />
    </Input>
  );
}
