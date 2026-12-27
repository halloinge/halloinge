import { configureStore, isRejectedWithValue } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import type { Middleware } from "@reduxjs/toolkit";
import { emptySplitApi } from "ducks/emptyApi";
import globalState from "ducks/globalState";
import auth from "ducks/auth";
import deviceLive from "ducks/deviceLive";

export const rtkQueryErrorLogger: Middleware = () => (next) => (action) => {
  if (isRejectedWithValue(action)) {
    store.dispatch({
      type: "globalState/addError",
      payload: JSON.parse(JSON.stringify(action)),
    });
  }
  return next(action);
};

export const store = configureStore({
  reducer: {
    auth: auth.reducer,
    globalState: globalState.reducer,
    deviceLive,
    [emptySplitApi.reducerPath]: emptySplitApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      emptySplitApi.middleware,
      rtkQueryErrorLogger
    ),
});

setupListeners(store.dispatch);
