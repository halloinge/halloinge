// Add this to your existing API slice or create a new one for calendar operations
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { pairedDeviceHeaders } from "@/lib/devicePairing";

export const calendarApi = createApi({
  reducerPath: "calendarApi",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api/proxy/",
    prepareHeaders: (headers) => {
      headers.set("content-type", "application/json");
      return pairedDeviceHeaders(headers);
    },
  }),
  tagTypes: ["Calendar"],
  endpoints: (builder) => ({
    createCalendarEntry: builder.mutation({
      query: ({ calendarId, ...body }) => ({
        url: `/calendars/${calendarId}`,
        method: "POST", // or PUT if this is an update operation
        body,
      }),
      invalidatesTags: ["Calendar"],
    }),
    getCalendar: builder.query({
      query: (calendarId) => `/calendars/${calendarId}`,
      providesTags: ["Calendar"],
    }),
  }),
});

export const { useCreateCalendarEntryMutation, useGetCalendarQuery } =
  calendarApi;
