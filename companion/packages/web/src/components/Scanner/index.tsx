import { useEventCallback } from "helpers/useEventCallback";
import React, { useEffect, useRef, useState } from "react";
import {
  BrowserMultiFormatReader,
  BrowserDatamatrixCodeReader,
} from "@zxing/browser";
import styles from "./styles.module.scss";

import { Callout, Empty, InlineLoading, Select } from "ui";
import classNames from "classnames";
import { AppIcon } from "ui/AppIcon";
import { IconQrcode } from "@tabler/icons-react";
import { isMobile, isTablet } from "react-device-detect";
import { Trans } from "react-i18next";
import { useIsDesktop } from "ui/platform";
import { useDebug } from "helpers/useCurrentUser";
import i18next from "i18next";

interface ScannerProps {
  closeModal: () => void;
  kind: "data_matrix" | "qr_code";
  onChange: (value?: { search?: string; data?: any } | any) => void;
  open: boolean;
  scale?: number;
  description?: React.ReactNode;
}

export default function Scanner({
  closeModal,
  kind,
  onChange,
  description,
  open,
  scale = 0.7,
}: ScannerProps) {
  const [videoId, setVideoId] = useState("");
  const mobile = isMobile || isTablet;
  const [videoInputDevices, setVideoInputDevices] = useState<any>([]);
  const [scanError, setScanError] = useState("");
  const [loading, setLoading] = useState<any>(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const isDesktop = useIsDesktop();
  const [scannerDimensions, setScannerDimensions] = useState<any>({
    width: 640 * 2, //Math.min(window.innerWidth, 640),
    height: 480 * 2,
    facingMode: isDesktop ? "portrait" : "environment",
  });

  const notify = useEventCallback(onChange);
  const close = useEventCallback(closeModal);
  const scanFrame = useEventCallback((
    video: HTMLVideoElement, canvas: HTMLCanvasElement,
    codeReader: BrowserMultiFormatReader | BrowserDatamatrixCodeReader,
  ) => {
    const context2d = canvas.getContext("2d");
    if (!context2d || video.readyState < 2) return;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    const destWidth = canvas.width;
    const destHeight = canvas.height;

    if (!sourceWidth || !sourceHeight || !destWidth || !destHeight) return;

    // Keep aspect ratio by center-cropping the source to the destination aspect.
    const sourceAspect = sourceWidth / sourceHeight;
    const destAspect = destWidth / destHeight;

    let cropWidth = sourceWidth;
    let cropHeight = sourceHeight;

    if (sourceAspect > destAspect) {
      // Source is wider than dest: crop width.
      cropWidth = sourceHeight * destAspect;
    } else {
      // Source is taller than dest: crop height.
      cropHeight = sourceWidth / destAspect;
    }

    // Apply optional zoom (scale < 1 => zoom in) while preserving aspect ratio.
    const zoom = Math.max(0.05, Math.min(1, scale));
    cropWidth *= zoom;
    cropHeight *= zoom;

    const cropX = (sourceWidth - cropWidth) / 2;
    const cropY = (sourceHeight - cropHeight) / 2;

    context2d.drawImage(
      video,
      // source x, y, w, h:
      cropX,
      cropY,
      cropWidth,
      cropHeight,
      // dest x, y, w, h:
      0,
      0,
      destWidth,
      destHeight,
    );

    let value;
    try {
      const result = codeReader.decodeFromCanvas(canvas);
      if (!result) return;
      value = result;
    } catch {
      // Ignore unreadable frames and codes in unsupported formats.
      return;
    }
    notify(value);
  });

  useEffect(() => {
    if (!open) {
      if (open === false) close();
      setScanError("");
      return;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(i18next.t("Unable to access the camera. Please check your device settings and try again."));
      return;
    }

    let disposed = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const reader = kind === "data_matrix"
      ? new BrowserDatamatrixCodeReader()
      : new BrowserMultiFormatReader();

    const stop = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video.srcObject === stream) video.srcObject = null;
      stream = undefined;
    };

    const start = async () => {
      setLoading(true);
      notify(null);
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (disposed) return;
      setVideoInputDevices(devices.filter((device) => device.kind === "videoinput"));
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 960, facingMode: "environment",
          ...(videoId && { deviceId: { exact: videoId } }),
        },
      });
      if (disposed) return stop();
      video.srcObject = stream;
      const settings = stream.getVideoTracks()[0].getSettings();
      setScannerDimensions((current) => ({
        ...current,
        width: settings.width ?? current.width,
        height: settings.height ?? current.height,
        deviceId: settings.deviceId ?? videoId,
      }));
      await video.play();
      if (disposed) return;
      setLoading(false);
      timer = window.setInterval(() => scanFrame(video, canvas, reader), 300);
    };

    void start().catch((error) => {
      stop();
      if (disposed) return;
      setLoading(false);
      setScanError(i18next.t(error.name === "NotAllowedError"
        ? "Camera access is denied. Please enable camera permissions in your settings."
        : "Unable to access the camera. Please check your device settings and try again."));
    });
    return () => {
      disposed = true;
      stop();
    };
  }, [open, videoId, kind, close, notify, scanFrame]);

  const classes = classNames(
    {
      //TODO: [styles.isScanned]: scan,
      [styles.isEnvironment]:
        mobile || scannerDimensions?.facingMode === "environment", // TODO: improve mirror handler
    },
    styles.scanner,
  );

  const isDebug = useDebug();

  return (
    <div className={classes}>
      <div className={styles.videoel}>
        <div className={styles.toolbar}>
          {videoInputDevices.length > 1 &&
            scannerDimensions?.facingMode !== "environment" && (
              <Select
                aria-label={i18next.t("Camera")}
                onChange={(event) => {
                  setScanError("");
                  setVideoId(event.target.value);
                }}
                value={scannerDimensions.deviceId}
              >
                {videoInputDevices.map((e, i) => (
                  <option key={i} value={e.deviceId}>
                    {e.label}
                  </option>
                ))}
              </Select>
            )}
        </div>
        {scanError ? (
          <Callout kind="error" title={<Trans>Error</Trans>}>{scanError}</Callout>
        ) : (
          <div
            className={classNames(styles.videoScale, !loading && styles.finished)}
          >
            {loading && (
              <div className={styles.loadingElement}>
                <InlineLoading description={<Trans>Loading camera...</Trans>} />
              </div>
            )}
            <canvas
              id="canvas"
              className={`${styles.canvas} ${
                isDebug ? styles.debugCanvas : ""
              }`}
              width={scannerDimensions.width * scale}
              height={scannerDimensions.height * scale}
              ref={canvasRef}
            />

            <div className={styles.videoWrapper}>
              <video
                id="video"
                width={scannerDimensions.width}
                height={scannerDimensions.height}
                playsInline
                muted
                ref={videoRef}
              />

              {!loading && <div className={styles.overlay} />}
            </div>
          </div>
        )}
      </div>

      {/* TODO: Check !scan && ( Ü/ */}
      <Empty
        className={styles.empty}
        kind="large"
        icon={<AppIcon icon={IconQrcode} />}
      >
        {description ? description : <Trans>Scan the code on the case</Trans>}
      </Empty>

      {/*<div className={styles.results}>
        <pre>{scan && JSON.stringify(scan, null, " ")}</pre>
      </div>*/}
    </div>
  );
}
