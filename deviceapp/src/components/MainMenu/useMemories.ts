import { useState, useEffect } from "react";
import { getDeviceCredential } from "@/lib/devicePairing";
import { storyRequest, visibleMemories, type Memory } from "./memoryStories";

export function useMemories() {
  const [stories, setStories] = useState<Memory[]>([]);
  useEffect(() => {
    if (!getDeviceCredential()) return;
    let active = true;
    const controller = new AbortController();
    let timer: number;
    const refresh = async () => {
      try {
        const data = await storyRequest(controller.signal);
        if (active) setStories(visibleMemories(data));
      } catch {
        if (active) setStories([]);
      } finally {
        if (active) timer = window.setTimeout(refresh, 20000);
      }
    };
    void refresh();
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, []);
  return stories;
}

