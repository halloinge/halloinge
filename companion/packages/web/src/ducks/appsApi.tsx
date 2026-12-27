import { generateCrudApi } from "helpers/crudGeneratorExtend";

export const appsApi: any = generateCrudApi({
  name: "apps",
  endpoints: (builder) => ({
    findTvSeries: builder.mutation({
      query: ({ patientId, ...body }) => ({ url: `apps/${patientId}/tv-series`, method: "post", body }),
    }),
    getMemoryStories: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/stories`, method: "get", cache: "no-store" }),
      keepUnusedDataFor: 0,
    }),
    getMemoryStory: builder.query({
      query: ({ patientId, id }) => ({ url: `apps/${patientId}/stories/${id}`, method: "get", cache: "no-store" }),
      keepUnusedDataFor: 0,
    }),
    writeMemoryStory: builder.mutation({
      query: ({ patientId, ...body }) => ({ url: `apps/${patientId}/stories`, method: "post", body }),
    }),
    getProgramme: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/programme`, method: "get" }),
      providesTags: [{ type: "apps", id: "programme" }],
      keepUnusedDataFor: 0,
    }),
    changeProgramme: builder.mutation({
      query: ({ patientId, ...body }) => ({ url: `apps/${patientId}/programme`, method: "post", body }),
      invalidatesTags: [{ type: "apps", id: "programme" }],
    }),
    getSpotifyConnection: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/spotify-connection`, method: "get" }),
      providesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-spotify-connection` }],
    }),
    connectSpotify: builder.mutation({
      query: ({ patientId }) => ({ url: `apps/${patientId}/spotify-connection`, method: "post" }),
    }),
    disconnectSpotify: builder.mutation({
      query: ({ patientId }) => ({ url: `apps/${patientId}/spotify-connection`, method: "delete" }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-spotify-connection` }],
    }),
    getTransitStops: builder.query({
      query: ({ patientId, q }) => ({
        url: `apps/${patientId}/transit-stops`, method: "get", params: { q },
      }),
      transformResponse: (response) => response.results || [],
    }),
    getWeatherLocations: builder.query({
      query: ({ patientId, q }) => ({
        url: `apps/${patientId}/weather-locations`, method: "get", params: { q },
      }),
      transformResponse: (response) => response.results || [],
    }),
    searchYouTubePlaylists: builder.query({
      query: ({ patientId, q, pageToken }) => ({
        url: `apps/${patientId}/youtube-playlists`, method: "get",
        params: { q, ...(pageToken ? { pageToken } : {}) },
      }),
    }),
    searchSpotifyPlaylists: builder.query({
      query: ({ patientId, q, offset = 0 }) => ({
        url: `apps/${patientId}/spotify-playlists`, method: "get", params: { q, offset },
      }),
    }),
    getYouTubeRecommendations: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/youtube-recommendations`,
        method: "get",
      }),
    }),
    getDocumentScans: builder.query({
      query: ({ patientId, before }) => ({ url: `apps/${patientId}/document-scans`, method: "get", params: before ? { before } : {} }),
      providesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-documents` }],
    }),
    getDocumentScanContent: builder.mutation({
      query: ({ patientId, scanId }) => ({ url: `apps/${patientId}/document-scans/${scanId}`, method: "get", responseHandler: response => response.blob() }),
    }),
    updateDocumentScan: builder.mutation({
      query: ({ patientId, scanId, ...body }) => ({ url: `apps/${patientId}/document-scans/${scanId}`, method: "patch", body }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-documents` }],
    }),
    deleteDocumentScan: builder.mutation({
      query: ({ patientId, scanId }) => ({ url: `apps/${patientId}/document-scans/${scanId}`, method: "delete" }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-documents` }],
    }),
    getIntakeBackground: builder.query({
      query: ({ patientId, deviceId }) => ({ url: `apps/${patientId}/intake-background/${deviceId}`, method: "get" }),
    }),
    getIntakeBackgroundImage: builder.query({
      query: ({ patientId, deviceId }) => ({ url: `apps/${patientId}/intake-background/${deviceId}/image`, method: "get" }),
      keepUnusedDataFor: 0,
    }),
    startIntakeBackground: builder.mutation({
      query: ({ patientId, deviceId, ...body }) => ({ url: `apps/${patientId}/intake-background/${deviceId}`, method: "post", body }),
    }),
    cancelIntakeBackground: builder.mutation({
      query: ({ patientId, deviceId, requestId }) => ({ url: `apps/${patientId}/intake-background/${deviceId}/cancel`, method: "post", body: { requestId } }),
    }),
    createMedicationIntakeTest: builder.mutation({
      query: ({ patientId, ...data }) => ({ url: `apps/${patientId}/medication-intake-tests`, method: "post", body: data }),
    }),
    controlMedicationIntakeTest: builder.mutation({
      query: ({ patientId, key, action }) => ({ url: `apps/${patientId}/medication-intake-tests/${key}`, method: "post", body: { action } }),
    }),
    getMedicationIntakePreviews: builder.query({
      query: ({ patientId, key }) => ({ url: `apps/${patientId}/medication-intakes/${key}/previews`, method: "get" }),
      transformResponse: response => response.previews || null,
      keepUnusedDataFor: 0,
    }),
    getMedicationIntakeDiagnostics: builder.query({
      query: ({ patientId, key }) => ({ url: `apps/${patientId}/medication-intakes/${key}/diagnostics`, method: "get" }),
      transformResponse: response => response.diagnostics || null,
    }),
    getMedicationIntakeReport: builder.query({
      query: ({ patientId, ...params }) => ({
        url: `apps/${patientId}/medication-intake-report`, method: "get", params,
      }),
      keepUnusedDataFor: 0,
    }),
    getMedicationIntakes: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/medication-intakes`, method: "get" }),
      transformResponse: response => response.results || [],
    }),
    getCalendar: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/calendar`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: patientId },
      ],
    }),
    getDailyRoutineResponses: builder.query({
      query: ({ patientId, limit = 100 }) => ({
        url: `apps/${patientId}/daily-routine-responses`,
        method: "get",
        params: { limit },
      }),
      transformResponse: (response) => response.results || [],
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-daily-routine-responses` },
      ],
    }),
    getRadioStations: builder.query({
      query: ({ patientId, q, tag, limit = 36 }) => ({
        url: `apps/${patientId}/radio-stations`,
        method: "get",
        params: {
          ...(q ? { q } : {}),
          ...(tag ? { tag } : {}),
          limit,
        },
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-radio-stations` },
      ],
    }),
    getNewsSources: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/news-sources`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-news-sources` },
      ],
    }),
    getOfficialWarningRegions: builder.query({
      query: ({ patientId, q }) => ({
        url: `apps/${patientId}/official-warning-regions`,
        method: "get",
        params: { q },
      }),
      transformResponse: (response) => response.results || [],
    }),
    getCalendarReceipts: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/calendar-receipts`, method: "get" }),
      keepUnusedDataFor: 0,
    }),
    getCallback: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/callback`, method: "get" }),
      keepUnusedDataFor: 0,
      providesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-callback` }],
    }),
    changeCallback: builder.mutation({
      query: ({ patientId, action, requestId }) => ({
        url: `apps/${patientId}/callback`, method: "post", body: { action, requestId },
      }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-callback` }],
    }),
    getFamilyPaper: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/family-paper`, method: "get" }),
      providesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-family-paper` }],
    }),
    updateFamilyPaper: builder.mutation({
      query: ({ patientId, ...body }) => ({ url: `apps/${patientId}/family-paper`, method: "put", body }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-family-paper` }],
    }),
    getVideoGreetings: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/video-greetings`, method: "get" }),
      providesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-video-greetings` }],
      keepUnusedDataFor: 0,
    }),
    changeVideoGreeting: builder.mutation({
      query: ({ patientId, ...body }) => ({ url: `apps/${patientId}/video-greetings`, method: "post", body }),
      invalidatesTags: (_result, _error, { patientId }) => [{ type: "apps", id: `${patientId}-video-greetings` }],
    }),
    getFamilyMailbox: builder.query({
      query: ({ patientId }) => ({ url: `apps/${patientId}/mailbox`, method: 'get' }),
      transformResponse: response => response.results || [],
      providesTags: (_result, _error, { patientId }) => [
        { type: 'apps', id: `${patientId}-photos` },
        { type: 'apps', id: `${patientId}-home-screen-texts` },
      ],
    }),
    getPhotos: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/photos`,
        method: "get",
      }),
      transformResponse: (response) => response.results || [],
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photos` },
      ],
    }),
    getPhotoReply: builder.mutation({
      query: ({ patientId, photoId }) => ({
        url: `apps/${patientId}/photos/${photoId}/reply`,
        method: "get",
        responseHandler: (response) => response.blob(),
      }),
      transformResponse: (blob) => URL.createObjectURL(blob),
    }),
    getPhotoContent: builder.mutation({
      query: ({ patientId, photoId }) => ({
        url: `apps/${patientId}/photos/${photoId}`,
        method: "get",
        responseHandler: (response) => response.blob(),
      }),
      transformResponse: (blob) => URL.createObjectURL(blob),
    }),
    uploadPhoto: builder.mutation({
      query: ({ patientId, ...body }) => ({
        url: `apps/${patientId}/photos`,
        method: "post",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photos` },
      ],
    }),
    reorderPhotos: builder.mutation({
      query: ({ patientId, photoIds }) => ({
        url: `apps/${patientId}/photos/order`,
        method: "put",
        body: { photoIds },
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photos` },
      ],
    }),
    updatePhotoDescription: builder.mutation({
      query: ({ patientId, photoId, description }) => ({
        url: `apps/${patientId}/photos/${photoId}`,
        method: "PATCH",
        body: { description },
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photos` },
      ],
    }),
    getHomeScreenTexts: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/photos/texts`,
        method: "get",
      }),
      transformResponse: (response) => response.results || [],
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-home-screen-texts` },
      ],
    }),
    createHomeScreenText: builder.mutation({
      query: ({ patientId, ...body }) => ({
        url: `apps/${patientId}/photos/texts`,
        method: "post",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-home-screen-texts` },
      ],
    }),
    deleteHomeScreenText: builder.mutation({
      query: ({ patientId, textId }) => ({
        url: `apps/${patientId}/photos/texts/${textId}`,
        method: "delete",
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-home-screen-texts` },
        { type: "apps", id: `${patientId}-photo-home-screen` },
      ],
    }),
    getPhotoHomeScreenPresentation: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/photos/home-screen`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photo-home-screen` },
      ],
    }),
    setPhotoHomeScreenPresentation: builder.mutation({
      query: ({ patientId, photoIds, textIds, durationHours }) => ({
        url: `apps/${patientId}/photos/home-screen`,
        method: "put",
        body: { photoIds, textIds, durationHours },
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: patientId },
        { type: "apps", id: `${patientId}-photo-home-screen` },
      ],
    }),
    clearPhotoHomeScreenPresentation: builder.mutation({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/photos/home-screen`,
        method: "delete",
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: patientId },
        { type: "apps", id: `${patientId}-photo-home-screen` },
      ],
    }),
    deletePhoto: builder.mutation({
      query: ({ patientId, photoId }) => ({
        url: `apps/${patientId}/photos/${photoId}`,
        method: "delete",
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-photos` },
        { type: "apps", id: `${patientId}-photo-home-screen` },
      ],
    }),
    getDetectionEvents: builder.query({
      query: ({ patientId, type, limit = 50 }) => ({
        url: `detection-events/patients/${patientId}`,
        method: "get",
        params: { type, limit },
      }),
      transformResponse: (response) => response.results || [],
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-detection-events` },
      ],
    }),
    getDetectionEvidenceFrame: builder.query({
      query: ({ patientId, eventId, frameId }) => ({
        url: `detection-events/patients/${patientId}/${eventId}/frames/${frameId}`,
        method: "get",
        responseHandler: (response) => response.blob(),
      }),
      transformResponse: (blob) => URL.createObjectURL(blob),
      keepUnusedDataFor: 30,
    }),
    updateDetectionFeedback: builder.mutation({
      query: ({ patientId, eventId, ...body }) => ({
        url: `detection-events/patients/${patientId}/${eventId}/feedback`,
        method: "post",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-detection-events` },
      ],
    }),
    getAnaboxConnection: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/anabox`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-anabox` },
      ],
    }),
    connectAnabox: builder.mutation({
      query: ({ patientId, ...body }) => ({
        url: `apps/${patientId}/anabox`,
        method: "post",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-anabox` },
        { type: "apps", id: `${patientId}-anabox-plan` },
      ],
    }),
    disconnectAnabox: builder.mutation({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/anabox`,
        method: "delete",
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-anabox` },
        { type: "apps", id: `${patientId}-anabox-plan` },
      ],
    }),
    getAnaboxMedicationPlan: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/anabox/medication-plan`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-anabox-plan` },
      ],
    }),
    getPublicCalendarFeedStatus: builder.query({
      query: ({ patientId }) => ({
        url: `apps/${patientId}/calendar/public-feed`,
        method: "get",
      }),
      providesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-calendar-public-feed` },
      ],
    }),
    connectPublicCalendarFeed: builder.mutation({
      query: ({ patientId, ...body }) => ({
        url: `apps/${patientId}/calendar/public-feed`,
        method: "put",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-calendar-public-feed` },
        { type: "apps", id: patientId },
      ],
    }),
    disconnectPublicCalendarFeed: builder.mutation({
      query: ({ patientId, ...body }) => ({
        url: `apps/${patientId}/calendar/public-feed`,
        method: "delete",
        body,
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-calendar-public-feed` },
        { type: "apps", id: patientId },
      ],
    }),
    refreshPublicCalendarFeed: builder.mutation({
      query: ({ patientId, organization }) => ({
        url: `apps/${patientId}/calendar/public-feed/refresh`,
        method: "post",
        body: { organization },
      }),
      invalidatesTags: (_result, _error, { patientId }) => [
        { type: "apps", id: `${patientId}-calendar-public-feed` },
        { type: "apps", id: patientId },
      ],
    }),
  }),
});
