import { useEffect, useRef } from "react";
import { useHistory, useLocation, useParams } from "react-router-dom";
import qs from "qs";
import { capitalizeFirstLetter } from "ui/platform";

interface UseSettingsOverviewProps {
  getEntryById?: any;
  name?: string;
  getStatus?: any;
  api?: any;
  allQuery?: any;
  queryOptions?: any;
  queryOptionsFunction?: any;
}

function useSettingsOverview({
  // name,
  api,
  allQuery,
  queryOptions,
  queryOptionsFunction = ({ search }) => {
    return { search: search ? search.search : undefined };
  },
}: UseSettingsOverviewProps) {
  const { organization, entry } = useParams();
  const history = useHistory();
  const organizationId = organization;

  const name = api.name;

  const location = useLocation();
  const search = qs.parse(location.search, { ignoreQueryPrefix: true });

  /*const medicationSearch = useSelector((state) =>
    duck.selectors.byId(state, search.new ? search.new : search.updated)
  );*/

  const allQueryEl = allQuery
    ? allQuery({
        organizationId,
        queryOptions: queryOptionsFunction
          ? queryOptionsFunction({ search })
          : queryOptions,
      })
    : api[`useGetAll${capitalizeFirstLetter(name)}Query`]({
        organizationId,
        queryOptions: queryOptionsFunction
          ? queryOptionsFunction({ search })
          : queryOptions,
      });
  const { data = [] } = allQueryEl;

  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), [location.pathname]);
  const updateSearch = (event, now) => {
    window.clearTimeout(timer.current);
    const value = event.target.value;
    const apply = () => history.replace({
      search: qs.stringify({ ...search, search: value || undefined }),
    });
    if (now) apply();
    else timer.current = window.setTimeout(apply, 300);
  };

  const filteredDataArray = data;

  const url = `/${organizationId}/${name}/`;

  const [deleteSingle, resultDeleteSingle] =
    api[`useDeleteSingle${capitalizeFirstLetter(name)}Mutation`]();

  const deleteEntry = async (urlId) => {
    try {
      await deleteSingle({
        id: urlId,
      });
    } catch (err) {
      console.error("Failed to save the post: ", err);
    }
  };

  return {
    dataArray: data,
    filteredDataArray,
    organizationId,
    deleteEntry,
    entry,
    data,
    allQuery: allQueryEl,
    updateSearch,
    search: location.search,
    searchObject: search,
    name,
    url,
    deleteSingle,
    resultDeleteSingle,
  };
}
export default useSettingsOverview;
