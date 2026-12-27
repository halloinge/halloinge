import { useEffect, useRef, useState } from "react";
import { appsApi } from "ducks/appsApi";
import { Button } from "ui";

export default function PhotoReply({ patientId, photoId }: { patientId: string; photoId: string }) {
  const [load, state] = appsApi.useGetPhotoReplyMutation();
  const [url, setUrl] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; if (url) URL.revokeObjectURL(url); };
  }, [url]);
  const listen = async () => {
    try {
      const result = await load({ patientId, photoId }).unwrap();
      if (active.current) setUrl(result);
      else URL.revokeObjectURL(result);
    } catch { /* The mutation exposes retry state. */ }
  };
  return url ? <audio controls src={url} aria-label="Sprachgruß zum Foto" style={{ maxWidth: "100%" }} /> :
    <Button type="button" disabled={state.isLoading} kind="secondary" onClick={() => void listen()}>
      {state.isError ? "Sprachgruß erneut laden" : "Sprachgruß laden"}
    </Button>;
}
