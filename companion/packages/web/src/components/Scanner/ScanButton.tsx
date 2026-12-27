import React, { useState } from "react";
import { Modal, Button, InlineLoading } from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconQrcode } from "@tabler/icons-react";
import styles from "./styles.module.scss";
import { Trans } from "react-i18next";

const Scanner = React.lazy(() => import("./index"));

export default function ScanButton({
  autoSubmit,
  buttonClassName,
  buttonText,
  dataTestId,
  description,
  setValue,
  scale,
  scanType,
  large,
  ...other
}: any) {
  const updateValue = (e) => {
    if (autoSubmit && e) {
      setOpen(false);
      setTimeout(() => {
        setValue(e);
      }, 200);
    }
    return true;
  };

  const [open, setOpen] = useState(false);
  const closeModal = () => setOpen(false);

  return (
    <>
      <Button
        className={buttonClassName}
        large={large}
        icon={<AppIcon icon={IconQrcode} />}
        data-testid={dataTestId}
        onClick={() => setOpen(true)}
        {...other}
      >
        {buttonText}
      </Button>
      <Modal
        open={open}
        modalHeading={<Trans>Scan code</Trans>}
        passiveModal
        kindMobile="fullscreen"
        className={styles.module}
        inPortal
        onRequestClose={closeModal}
      >
        <React.Suspense fallback={<InlineLoading />}>
          <Scanner
            onChange={updateValue}
            open={open}
            kind={scanType}
            scale={scale}
            description={description}
            closeModal={closeModal}
          />
        </React.Suspense>
      </Modal>
    </>
  );
}
