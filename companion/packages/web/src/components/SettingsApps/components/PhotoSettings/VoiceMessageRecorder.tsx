import React, { useEffect, useRef, useState } from 'react';
import { Actions, Button, Callout, Hint, InlineLoading, Panel } from 'ui';
import { useTranslation } from 'react-i18next';
import { appsApi } from 'ducks/appsApi';
import fileBase64 from '../fileBase64';
import styles from './voiceMessage.module.scss';

export default function VoiceMessageRecorder({ patientId, organization, onStory }: { patientId: string; organization: string; onStory?: (blob: Blob | null) => void }) {
  const { t } = useTranslation();
  const [upload] = appsApi.useUploadPhotoMutation();
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'recording' | 'preview' | 'sending'>('idle');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const started = useRef(0);
  const stopTracks = () => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; };

  useEffect(() => () => {
    generation.current += 1;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stopTracks();
  }, []);
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const preview = URL.createObjectURL(blob);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [blob]);
  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - started.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= (onStory ? 20 : 180) && recorder.current?.state === 'recording') recorder.current.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, onStory]);

  const start = async () => {
    const currentGeneration = ++generation.current;
    setPhase('requesting'); setError(''); setSuccess(false); setSeconds(0);
    try {
      const capture = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (currentGeneration !== generation.current) { capture.getTracks().forEach(track => track.stop()); return; }
      stream.current = capture;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('Unsupported recording format');
      const recording = new MediaRecorder(capture, { mimeType });
      recorder.current = recording;
      const chunks: Blob[] = [];
      let bytes = 0;
      recording.ondataavailable = event => {
        if (event.data.size) { chunks.push(event.data); bytes += event.data.size; }
        if (bytes > 10 * 1024 * 1024 && recording.state === 'recording') recording.stop();
      };
      recording.onstop = () => {
        capture.getTracks().forEach(track => track.stop());
        if (stream.current === capture) stream.current = null;
        if (currentGeneration !== generation.current) return;
        if (!bytes || bytes > 10 * 1024 * 1024) {
          setError(t('The recording could not be saved. Please try again.')); setPhase('idle'); return;
        }
        const voice = new Blob(chunks, { type: mimeType.split(';')[0] });
        setBlob(voice); onStory?.(voice); setPhase('preview');
      };
      recording.onerror = () => {
        if (currentGeneration !== generation.current) return;
        generation.current += 1; stopTracks();
        setError(t('The recording could not be saved. Please try again.')); setPhase('idle');
      };
      recording.start(1000); started.current = Date.now(); setPhase('recording');
    } catch {
      if (currentGeneration !== generation.current) return;
      stopTracks(); setPhase('idle'); setError(t('Microphone unavailable. Allow access or upload an audio file.'));
    }
  };
  const discard = () => {
    generation.current += 1;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stopTracks(); setBlob(null); onStory?.(null); setPhase('idle'); setError('');
  };
  const send = async () => {
    if (!blob || phase !== 'preview') return;
    const currentGeneration = generation.current;
    setPhase('sending'); setError('');
    try {
      await upload({ patientId, organization, description: '', contentType: blob.type,
        data: await fileBase64(new File([blob], 'voice-message', { type: blob.type })),
      }).unwrap();
      if (currentGeneration !== generation.current) return;
      setBlob(null); setPhase('idle'); setSuccess(true);
    } catch {
      if (currentGeneration !== generation.current) return;
      setPhase('preview'); setError(t('The voice message could not be sent. Your recording is still available.'));
    }
  };
  const supported = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  return <Panel as="section" className={styles.recorder} aria-label={t('Voice message')}>
    <Actions className={styles.actions}>
      {phase === 'idle' && <Button kind="tertiary" disabled={!supported} onClick={() => void start()}>{t('Record voice message')}</Button>}
      {phase === 'requesting' && <InlineLoading description={t("Waiting for microphone access...")} />}
      {phase === 'recording' && <><Hint role="status">{t('Recording')} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</Hint><Button onClick={() => { if (recorder.current?.state === "recording") recorder.current.stop(); }}>{t('Stop recording')}</Button></>}
      {(phase === 'preview' || phase === 'sending') && <><audio src={url || undefined} controls aria-label={t('Preview voice message')} />{!onStory && <Button disabled={phase === 'sending'} onClick={() => void send()}>{t(phase === 'sending' ? 'Sending...' : 'Send voice message')}</Button>}</>}
      {phase !== 'idle' && phase !== 'sending' && <Button kind="tertiary" onClick={discard}>{t('Discard')}</Button>}
    </Actions>
    {phase === 'idle' && <small>{onStory ? (supported ? 'Erzählen Sie bis zu 20 Sekunden.' : 'Das Mikrofon ist nicht verfügbar.') : t(supported ? 'Record up to 3 minutes, listen and send.' : 'You can upload an audio file instead.')}</small>}
    {error && <Callout kind="error">{error}</Callout>}
    {success && <Callout kind="success">{t('Voice message sent.')}</Callout>}
  </Panel>;
}
