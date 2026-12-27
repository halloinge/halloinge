import type { ReactNode } from "react";
import {
  AccessibleButton,
  ContentNavigation,
  PatientScreen,
  ReturnButton,
  ScreenTitle,
  ScreenState,
  useReadingPages,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls, type ActiveAppControlsRegistration } from "@/components/DeviceControl";
import styles from "./everyday.module.scss";

type StateProps = {
  onReturn: () => void;
  query: { isFetching: boolean; isError: boolean; refetch: () => unknown };
  empty: string;
  hint?: string;
};
export function State({ onReturn, query, empty, hint }: StateProps) {
  const { isFetching, isError } = query;
  return (
    <PatientScreen ariaLabel={empty} onReturn={onReturn} centered>
      <ScreenState
        kind={isFetching ? "loading" : isError ? "error" : "empty"}
        title={isFetching ? "Einen Moment bitte …" : isError ? "Das hat leider nicht geklappt." : empty}
        description={isFetching ? undefined : isError ? "Bitte versuchen Sie es noch einmal." : hint}
        action={
          !isFetching && (
            <AccessibleButton intent="primary" onClick={() => query.refetch()}>
              Erneut versuchen
            </AccessibleButton>
          )
        }
      />
    </PatientScreen>
  );
}

type BoardProps = {
  id: string;
  title: string;
  caption: string;
  onReturn: () => void;
  actions?: ReactNode;
  children: ReactNode;
  contentKey: string;
  controls?: Pick<ActiveAppControlsRegistration, "actions" | "getState" | "back">;
};

export function Board({ id, title, caption, onReturn, actions, children, contentKey, controls }: BoardProps) {
  const { ref, page, total, next, previous } = useReadingPages<HTMLOListElement>(contentKey);
  function move(action: () => void) {
    action();
    return { message: "Die Ansicht wurde weitergeblättert." };
  }
  useRegisterActiveAppControls({
    id,
    label: title,
    ...controls,
    next_page: next && (() => move(next)),
    previous_page: previous && (() => move(previous)),
    getNavigation: () => ({
      kind: "page",
      current: null,
      total: null,
      currentLabel: null,
      previousLabel: null,
      nextLabel: null,
      hasPrevious: false,
      hasNext: false,
      pageCurrent: page,
      pageTotal: total,
      hasPreviousPage: !!previous,
      hasNextPage: !!next,
    }),
  });
  return (
    <section aria-label={title} className={styles.board}>
      <header>
        <ReturnButton inline onReturn={onReturn} />
        <ScreenTitle>{title}</ScreenTitle>
        {actions ?? <span />}
      </header>
      <ol ref={ref} className={styles.list}>
        {children}
      </ol>
      {total > 1 ? (
        <ContentNavigation
          ariaLabel={title}
          statusTitle={caption}
          status={page + " von " + total}
          controllerEnabled={!actions}
          onPrevious={() => previous?.()}
          onNext={() => next?.()}
          previousDisabled={!previous}
          nextDisabled={!next}
        />
      ) : (
        <div className={styles.source}>{caption}</div>
      )}
    </section>
  );
}
