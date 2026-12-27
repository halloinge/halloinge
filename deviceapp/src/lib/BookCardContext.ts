import { createContext } from "react";

export const BookCardContext = createContext<{
  album?: string | null;
  id: string | null;
  busy: boolean;
  clear: () => void;
}>({ id: null, busy: false, clear: () => {} });
