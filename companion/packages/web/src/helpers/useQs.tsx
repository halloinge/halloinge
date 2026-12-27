import { useLocation } from "react-router-dom";
import qs, { ParsedQs } from "qs";

export default function useQs(): Omit<ParsedQs, "deleted"> {
  const location = useLocation();

  const { deleted, ...result } = qs.parse(location.search, {
    ignoreQueryPrefix: true,
  });
  return result;
}
