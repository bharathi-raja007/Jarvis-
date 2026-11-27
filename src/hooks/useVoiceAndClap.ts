import { useCallback, useEffect, useRef, useState } from "react";
import type { TriggerType } from "../types/jarvis";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface UseVoiceAndClapOptions {
  onTranscript: (text: string, trigger: TriggerType) => void;
  onWakeSignal: (trigger: "wake_word" | "double_clap") => void;
  onSensorLog: (eventType: string, detail: string) => void;
}

export function useVoiceAndClap({
  onTranscript,
  onWakeSignal,
  onSensorLog,
}: UseVoiceAndClapOptions) {
  const [micActive, setMicActive] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [doubleClapEnabled, setDoubleClapEnabled] = useState(true);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [isListeningCommand, setIsListeningCommand] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [clapThreshold, setClapThreshold] = useState(0.32);
  const [clapWindowMs, setClapWindowMs] = useState(750);
  const [speechRate, setSpeechRate] = useState(1.02);

  const [audioLevel, setAudioLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [clapCount, setClapCount] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState("");

  const waveformRef = useRef<Float32Array<ArrayBuffer>>(new Float32Array(128));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeArmedRef = useRef(false);
  const lastClapTimeRef = useRef(0);
  const clapCooldownRef = useRef(0);
  const prevPeakRef = useRef(0);

  const onTranscriptRef = useRef(onTranscript);
  const onWakeSignalRef = useRef(onWakeSignal);
  const onSensorLogRef = useRef(onSensorLog);
  const doubleClapEnabledRef = useRef(doubleClapEnabled);
  const wakeWordEnabledRef = useRef(wakeWordEnabled);
  const micActiveRef = useRef(micActive);
  const clapThresholdRef = useRef(clapThreshold);
  const clapWindowMsRef = useRef(clapWindowMs);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onWakeSignalRef.current = onWakeSignal;
    onSensorLogRef.current = onSensorLog;
    doubleClapEnabledRef.current = doubleClapEnabled;
    wakeWordEnabledRef.current = wakeWordEnabled;
    micActiveRef.current = micActive;
    clapThresholdRef.current = clapThreshold;
    clapWindowMsRef.current = clapWindowMs;
  }, [
    onTranscript,
    onWakeSignal,
    onSensorLog,
    doubleClapEnabled,
    wakeWordEnabled,
    micActive,
    clapThreshold,
    clapWindowMs,
  ]);

  const speechSupported =
    typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition
    );

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setAvailableVoices(voices);
      if (!selectedVoiceURI && voices.length > 0) {
        const preferred =
          voices.find((v) => v.lang.startsWith("en") && /daniel|george|google uk|natural|aria/i.test(v.name)) ??
          voices.find((v) => v.lang.startsWith("en")) ??
          voices[0];
        if (preferred) setSelectedVoiceURI(preferred.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [selectedVoiceURI]);

  const playChime = useCallback(() => {
    try {
      const ctx = audioCtxRef.current ?? new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.21);
    } catch {
      // Audio playback blocked before interaction
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!voiceOutputEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
        return;
      }
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*`#]/g, "");
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = speechRate;
      const voice = availableVoices.find((v) => v.voiceURI === selectedVoiceURI);
      if (voice) utterance.voice = voice;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [voiceOutputEnabled, speechRate, availableVoices, selectedVoiceURI]
  );

  const getRecognitionCtor = useCallback((): SpeechRecognitionCtor | null => {
    if (typeof window === "undefined") return null;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return win.SpeechRecognition || win.webkitSpeechRecognition || null;
  }, []);

  const startSingleCommandListen = useCallback(
    (triggerSource: TriggerType = "voice") => {
      const Ctor = getRecognitionCtor();
      if (!Ctor) {
        setMicError("Browser SpeechRecognition API is unavailable in this browser. You can still type or test Double Clap.");
        return;
      }
      setMicError(null);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }

      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = "en-US";
      setIsListeningCommand(true);
      setLiveTranscript("");

      rec.onresult = (event) => {
        let finalStr = "";
        let interimStr = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalStr += t;
          else interimStr += t;
        }
        setLiveTranscript((finalStr || interimStr).trim());
        if (finalStr.trim()) {
          setIsListeningCommand(false);
          setLiveTranscript("");
          onTranscriptRef.current(finalStr.trim(), triggerSource);
        }
      };

      rec.onerror = (ev) => {
        setIsListeningCommand(false);
        if (ev.error !== "no-speech" && ev.error !== "aborted") {
          setMicError(`Voice recognition error: ${ev.error}`);
        }
      };

      rec.onend = () => {
        setIsListeningCommand(false);
      };

      recognitionRef.current = rec;
      rec.start();
    },
    [getRecognitionCtor]
  );

  const startContinuousWakeSpeech = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript.trim();
        setLiveTranscript(text);
        if (!result.isFinal) continue;

        const lower = text.toLowerCase();
        if (wakeArmedRef.current) {
          wakeArmedRef.current = false;
          setIsListeningCommand(false);
          setLiveTranscript("");
          onTranscriptRef.current(text, "wake_word");
          continue;
        }

        const wakeIdx = lower.indexOf("jarvis");
        if (wakeIdx !== -1) {
          const afterWake = text.slice(wakeIdx + "jarvis".length).replace(/^[\s,.:!?-]+/, "").trim();
          onWakeSignalRef.current("wake_word");
          playChime();
          onSensorLogRef.current("Wake Word", `Detected "Jarvis" in phrase: "${text}"`);
          if (afterWake.length >= 2) {
            setLiveTranscript("");
            onTranscriptRef.current(afterWake, "wake_word");
          } else {
            wakeArmedRef.current = true;
            setIsListeningCommand(true);
            setLiveTranscript("Listening for command...");
          }
        }
      }
    };

    rec.onerror = () => {
      // Quietly handle transient speech stops
    };

    rec.onend = () => {
      if (micActiveRef.current && wakeWordEnabledRef.current) {
        try {
          rec.start();
        } catch {
          // ignore restart collision
        }
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      // ignore
    }
  }, [getRecognitionCtor, playChime]);

  const stopAcousticMonitor = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
    setMicActive(false);
    setIsListeningCommand(false);
    setAudioLevel(0);
    setPeakLevel(0);
    setLiveTranscript("");
  }, []);

  const triggerDoubleClapWake = useCallback(
    (simulated = false) => {
      playChime();
      setClapCount((c) => c + 1);
      onWakeSignalRef.current("double_clap");
      onSensorLogRef.current(
        "Double Clap",
        simulated ? "Simulated double-clap transient wake triggered." : "Acoustic double-clap transient detected."
      );
      if (speechSupported) {
        wakeArmedRef.current = true;
        if (!wakeWordEnabledRef.current) {
          startSingleCommandListen("double_clap");
        } else {
          setIsListeningCommand(true);
          setLiveTranscript("Wake armed — speak command...");
        }
      }
    },
    [playChime, speechSupported, startSingleCommandListen]
  );

  const startAcousticMonitor = useCallback(async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError("Microphone access requires a secure browser context.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      setMicActive(true);
      micActiveRef.current = true;
      onSensorLogRef.current("Microphone", "Acoustic wake monitor started.");

      if (wakeWordEnabledRef.current) {
        startContinuousWakeSpeech();
      }

      const buffer = new Float32Array(analyser.fftSize);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getFloatTimeDomainData(buffer);

        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < buffer.length; i++) {
          const val = Math.abs(buffer[i]);
          sumSq += val * val;
          if (val > peak) peak = val;
        }
        const rms = Math.sqrt(sumSq / buffer.length);
        waveformRef.current.set(buffer.subarray(0, 128));
        setAudioLevel(Math.min(100, Math.round(rms * 280)));
        setPeakLevel(Number(peak.toFixed(3)));

        const now = performance.now();
        const isRisingEdge = peak >= clapThresholdRef.current && prevPeakRef.current < clapThresholdRef.current * 0.85;
        prevPeakRef.current = peak;

        if (doubleClapEnabledRef.current && isRisingEdge && now > clapCooldownRef.current) {
          const delta = now - lastClapTimeRef.current;
          if (delta >= 130 && delta <= clapWindowMsRef.current) {
            lastClapTimeRef.current = 0;
            clapCooldownRef.current = now + 1500;
            triggerDoubleClapWake(false);
          } else if (delta > clapWindowMsRef.current || lastClapTimeRef.current === 0) {
            lastClapTimeRef.current = now;
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : "Microphone permission was denied.");
      stopAcousticMonitor();
    }
  }, [startContinuousWakeSpeech, stopAcousticMonitor, triggerDoubleClapWake]);

  useEffect(() => {
    if (!micActive) return;
    if (wakeWordEnabled) {
      startContinuousWakeSpeech();
    } else {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, [wakeWordEnabled, micActive, startContinuousWakeSpeech]);

  useEffect(() => {
    return () => {
      stopAcousticMonitor();
      stopSpeaking();
    };
  }, [stopAcousticMonitor, stopSpeaking]);

  return {
    micActive,
    micError,
    wakeWordEnabled,
    setWakeWordEnabled,
    doubleClapEnabled,
    setDoubleClapEnabled,
    voiceOutputEnabled,
    setVoiceOutputEnabled,
    isListeningCommand,
    isSpeaking,
    clapThreshold,
    setClapThreshold,
    clapWindowMs,
    setClapWindowMs,
    speechRate,
    setSpeechRate,
    audioLevel,
    peakLevel,
    clapCount,
    liveTranscript,
    waveformRef,
    speechSupported,
    availableVoices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    startAcousticMonitor,
    stopAcousticMonitor,
    startSingleCommandListen,
    triggerDoubleClapWake,
    speak,
    stopSpeaking,
  };
}
