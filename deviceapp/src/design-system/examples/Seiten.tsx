import { useState } from "react";
import { ContentNavigation, ScreenTitle } from "@/components/DeviceUI";

export default function Album() {
  const titles = ["Am Strand", "Im Garten", "Auf dem See"];
  const [page, setPage] = useState(1);
  return (
    <>
      <ScreenTitle as="h2">{titles[page]}</ScreenTitle>
      <ContentNavigation
        ariaLabel="Album"
        lastLabel="Letztes Bild"
        statusTitle={titles[page]}
        status={`${page + 1} von ${titles.length}`}
        previousDisabled={page === 0}
        nextDisabled={page === titles.length - 1}
        onPrevious={() => setPage(page - 1)}
        onNext={() => setPage(page + 1)}
      />
    </>
  );
}
