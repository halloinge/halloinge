import { useEventCallback } from "helpers/useEventCallback";
import { useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { capitalizeFirstLetter } from "ui/platform";
import useQs from "./useQs";

interface useStoreProps {
  customSubmit?: any;
  prepareFormEntry?: any;
  customOverviewUrl?: any;
  api: any;
  id?: any;
  idElement?: any;
  afterSubmit?: any;
  disableDelete?: any;
  customDeleteRedirect?: any;
  prepareSubmit?: any;
  newEntryData?: any;
  entryName?: any;
  url?: any;
  entryParam?: any;
  withOrganization?: any;
  formSettings?: any;
}

function useSettingsForm({
  customSubmit,
  prepareFormEntry = (e) => {
    return e;
  },
  customOverviewUrl,
  api,
  id,
  idElement = (e) => (e ? e.id : undefined),
  disableDelete,
  customDeleteRedirect,
  prepareSubmit = (values) => values,
  newEntryData,
  entryName,
  formSettings = {},
  afterSubmit = () => {},
  url,
  entryParam = "entry",
  withOrganization = true,
}: useStoreProps) {
  const name = api.name;
  const params = useParams();

  const organizationId = params.organization;
  const overviewUrl = customOverviewUrl
    ? customOverviewUrl
    : `/${organizationId}/${name}/`;
  const defaultFormRef = useRef<HTMLFormElement>(null);
  const formRef = formSettings.formRef || defaultFormRef;

  const search = useQs();

  const urlId = id ? id : params[entryParam] ? params[entryParam] : "new";

  const singleQuery = api[`useGetSingle${capitalizeFirstLetter(name)}Query`](
    urlId,
    { skip: urlId === "new" },
  );

  const { currentData: data, isSuccess } = singleQuery;

  const [createSingle, resultCreateSingle] =
    api[`useCreateSingle${capitalizeFirstLetter(name)}Mutation`]();
  const [updateSingle, resultUpdateSingle] =
    api[`useUpdateSingle${capitalizeFirstLetter(name)}Mutation`]();
  const [deleteSingle, resultDeleteSingle] =
    api[`useDeleteSingle${capitalizeFirstLetter(name)}Mutation`]();

  const entryData =
    urlId === "new" && newEntryData
      ? newEntryData
      : urlId === "new"
        ? {}
        : data;

  const form = useForm({
    defaultValues: prepareFormEntry
      ? prepareFormEntry(entryData, { urlId })
      : undefined,
    ...formSettings,
  });

  const { handleSubmit, register, setValue, reset } = form;
  // Reset form
  const resetForm = useEventCallback(() => {
    if (!prepareFormEntry) {
      console.error("prepareFormEntry is not defined");
      return;
    }
    const customEntryData = prepareFormEntry(entryData, { urlId });

    formRef.current?.reset();
    reset({ ...customEntryData });
  });

  const entryDataId = idElement ? idElement(entryData) : entryData?.id;
  const ready = urlId === "new" || Boolean(data && isSuccess);
  // A background refetch of the same record must not replace unsaved edits.
  useEffect(() => {
    if (ready) resetForm();
  }, [entryDataId, ready, resetForm, urlId]);

  const onSubmit = async (allValues: any): Promise<void> => {
    // eslint-disable-next-line prefer-const
    let { draft, ...values } = allValues;
    //reset(values);

    const originalValues = values;
    values = prepareSubmit(values, entryData, { urlId });

    let continueSubmit = true;
    if (customSubmit) {
      continueSubmit = customSubmit(values, organizationId);
    }
    if (continueSubmit) {
      const payload = {
        ...values,
        organization: withOrganization ? organizationId : values.organization,
      };
      let result = null;
      if (urlId === "new" || urlId === undefined) {
        try {
          result = await createSingle({
            values: payload,
            draft,
          });
          if (!result.error) reset(allValues, { keepValues: true });
        } catch (err) {
          console.error("Failed to create the post: ", err);
        }
      } else {
        try {
          const { id, ...data } = payload;
          result = await updateSingle({
            values: data,
            id: id ? id : urlId,
            draft,
          });
          if (!result.error) reset(allValues, { keepValues: true });
        } catch (err) {
          console.error("Failed to save the post: ", err);
        }
      }
      afterSubmit({ values, originalValues, result });
    }
  };

  const deleteEntry = async () => {
    try {
      await deleteSingle({
        id: urlId,
      });
    } catch (err) {
      console.error("Failed to save the post: ", err);
    }
  };

  const entryTitle =
    entryName && entryName(entryData) ? entryName(entryData) : undefined;

  const urlNew = url || `/${params.organization}/${name}`;

  const isDirtyAlt = !!Object.keys(form.formState.dirtyFields).length;

  return {
    onSubmit,
    entryData,
    idElement,
    setValue,
    search,
    //  latestCrudId,
    entryDataId,
    entryName,
    overviewUrl,
    url: urlNew,
    customDeleteRedirect,
    entryTitle,
    handleSubmit,
    resetForm,
    register,
    params,
    disableDelete,
    name,
    deleteEntry,
    formRef,
    reset,
    organizationId,
    singleQuery,
    resultCreateSingle,
    resultUpdateSingle,
    resultDeleteSingle,
    urlId,
    form,
    isDirtyAlt,
  };
}
export default useSettingsForm;
