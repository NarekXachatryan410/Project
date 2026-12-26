import { useCallback, useEffect, useRef, useState } from "react";

export interface VoiceRecording {
  blob: Blob;
  durationSeconds: number;
  mimeType: string;
}

const supportedMimeTypes = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export function useVoiceRecorder() {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordingError, setRecordingError] = useState<string | null>(null);

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const startRecording = useCallback(async () => {
    if (recorderRef.current?.state === "recording") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Voice recording is not supported by this browser");
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      setRecordingError(null);
      const mimeType = typeof MediaRecorder.isTypeSupported === "function"
        ? supportedMimeTypes.find((candidate) => MediaRecorder.isTypeSupported(candidate))
        : undefined;
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType, audioBitsPerSecond: 64000 } : { audioBitsPerSecond: 64000 },
      );
      chunksRef.current = [];
      streamRef.current = stream;
      startedAtRef.current = Date.now();
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stopTracks();
        recorderRef.current = null;
        chunksRef.current = [];
        setIsRecording(false);
        setRecordingError("Voice recording failed");
      };
      recorder.start();
      setElapsedSeconds(0);
      setIsRecording(true);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }, [stopTracks]);

  const stopRecording = useCallback((send: boolean) => {
    const recorder = recorderRef.current;
    const stream = streamRef.current;
    if (!recorder || recorder.state === "inactive") {
      stopTracks();
      recorderRef.current = null;
      setIsRecording(false);
      return Promise.resolve(null);
    }

    const durationSeconds = Math.min(
      300,
      Math.max(0.1, (Date.now() - startedAtRef.current) / 1000),
    );
    const mimeType = recorder.mimeType || "audio/webm";
    const recording = new Promise<VoiceRecording | null>((resolve, reject) => {
      recorder.onstop = () => {
        if (!send) {
          chunksRef.current = [];
          resolve(null);
          return;
        }
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        if (!blob.size) {
          reject(new Error("No audio was recorded"));
          return;
        }
        resolve({ blob, durationSeconds, mimeType });
      };
      recorder.onerror = () => {
        if (!send) {
          chunksRef.current = [];
          resolve(null);
          return;
        }
        reject(new Error("Voice recording failed"));
      };
    });

    try {
      recorder.stop();
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setIsRecording(false);
      setElapsedSeconds(0);
    }
    return recording;
  }, [stopTracks]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(seconds);
      if (seconds >= 300) {
        setRecordingError("Voice recordings cannot exceed 5 minutes");
        void stopRecording(false);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isRecording, stopRecording]);

  useEffect(() => () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopTracks();
  }, [stopTracks]);

  return { isRecording, elapsedSeconds, recordingError, startRecording, stopRecording };
}
