import { useEffect } from "react";
import { useSelector } from "react-redux";

export default function ErrorOverlay({ getToken }: any) {
  const errors = useSelector((state: any) => state.globalState.errors);

  useEffect(() => {
    const error = errors.at(-1);
    if (error?.payload?.status === 401) void getToken();
  }, [errors, getToken]);

  return null;
}
