import React, { useEffect, useRef, useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';

export default function VoiceResponse({ interviewId, onTranscript, transcriptionEnabled }) {
  const recorder = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const chunks = useRef([]);
  const urlRef = useRef('');
  const [audio, setAudio] = useState(null);
  const [url, setUrl] = useState('');
  const [recording, setRecording] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    clearTimeout(timer.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    setRecording(false);
  };
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (recorder.current?.state === 'recording') { recorder.current.onstop = null; recorder.current.stop(); }
    stream.current?.getTracks().forEach((track) => track.stop());
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return <p className="text-xs text-slate-500">Voice recording is unavailable on this device. You can type your response.</p>;
  return <div className="rounded-lg border p-3 space-y-2">
    <p className="text-sm font-medium">Optional voice response</p>
    <p className="text-xs text-slate-600">Record up to 60 seconds. Playback stays on this device. You can type your response or request a transcript with consent.</p>
    <div className="flex gap-2 flex-wrap">
      <Button type="button" size="sm" disabled={recording || busy} onClick={async () => {
        setError('');
        setAudio(null); setUrl('');
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        try {
          stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
          const preferred = ['audio/webm', 'audio/ogg', 'audio/mp4'].find((mime) => MediaRecorder.isTypeSupported(mime));
          const media = new MediaRecorder(stream.current, preferred ? { mimeType: preferred } : undefined);
          recorder.current = media;
          chunks.current = [];
          media.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
          media.onstop = () => {
            const blob = new Blob(chunks.current, { type: media.mimeType });
            if (blob.size <= 2000000) { setAudio(blob); urlRef.current = URL.createObjectURL(blob); setUrl(urlRef.current); }
            else setError('Recording exceeds 2 MB. Please record a shorter response.');
          };
          media.start(1000); setRecording(true); timer.current = setTimeout(stop, 60000);
        } catch { stream.current?.getTracks().forEach((track) => track.stop()); setError('Microphone permission or recording is unavailable. Type your answer instead.'); }
      }}>Start recording</Button>
      <Button type="button" variant="outline" size="sm" onClick={stop} disabled={!recording}>Stop</Button>
    </div>
    {recording && <p role="status" className="text-sm text-red-700">Recording…</p>}
    {url && <audio controls src={url} className="max-w-full" />}
    {audio && transcriptionEnabled && <>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I consent to sending this recording to the AI provider for transcription. No audio is saved by AspirePath. I will review the text before saving.</label>
      <Button size="sm" type="button" disabled={!consent || busy} onClick={async () => {
        setBusy(true); setError('');
        const form = new FormData();
        form.append('audio', audio, 'response.audio');
        form.append('consent', 'true');
        try { onTranscript((await api.post(`/placement-preparation/practice/interviews/${interviewId}/transcribe`, form)).data.transcript); }
        catch (err) { setError(err.response?.data?.detail || 'Transcription unavailable. Type your response instead.'); }
        finally { setBusy(false); }
      }}>Transcribe recording</Button>
    </>}
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
  </div>;
}
