import { generateCrudApi } from "helpers/crudGeneratorExtend";
export const accountsApi: any = generateCrudApi({
  name: "accounts",

  endpoints: (builder) => ({
    invalidatesTags: ({ name }) => {
      return [
        { type: name, id: name + "LIST" },
        { type: name, id: name + "SEARCH" },
      ];
    },
    deleteCurrentUser: builder.mutation({
      query: () => ({
        url: "auth/delete-user",
        body: {},
        method: "post",
      }),
    }),
    getCurrentAccount: builder.query({
      query: () => ({
        url: `accounts/current`,
        method: "get",
      }),
    }),
  }),
});
