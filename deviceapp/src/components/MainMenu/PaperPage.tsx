import type { Ref } from "react";
import { SplitDetailLayout } from "@/components/DeviceUI";
import styles from "./paperPage.module.scss";

export default function PaperPage({ photo, text, readingRef }: {
  photo?: { src: string; alt: string };
  text?: string;
  readingRef: Ref<HTMLDivElement>;
}) {
  const article = <div ref={readingRef} className={styles.copy}><p>{text}</p></div>;
  return <article className={styles.page}>
    {photo ? <SplitDetailLayout
      visual={<img className={styles.picture} src={photo.src} alt={photo.alt} />}
      contentClassName={styles.column}
    >{article}</SplitDetailLayout> : article}
  </article>;
}
