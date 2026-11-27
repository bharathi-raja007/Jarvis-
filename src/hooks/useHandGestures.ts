import { useCallback, useEffect, useRef, useState } from "react";
import type { GestureName } from "../types/jarvis";

interface UseHandGesturesOptions {
  onGestureDetected: (gesture: GestureName) => void;
  onSensorLog: (eventType: string, detail: string) => void;
}

export interface VisionMetrics {
  activePixels: number;
  fillRatio: number;
  aspectRatio: number;
  centroidX: number;
  centroidY: number;
}

export function useHandGestures({ onGestureDetected, onSensorLog }: UseHandGesturesOptions) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectedGesture, setDetectedGesture] = useState<GestureName | "None">("None");
  const [metrics, setMetrics] = useState<VisionMetrics>({
    activePixels: 0,
    fillRatio: 0,
    aspectRatio: 0,
    centroidX: 0.5,
    centroidY: 0.5,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const prevCentroidXRef = useRef<number | null>(null);
  const lastTriggerTimeRef = useRef(0);
  const stableGestureRef = useRef<{ name: GestureName | "None"; frames: number }>({
    name: "None",
    frames: 0,
  });

  const onGestureRef = useRef(onGestureDetected);
  const onSensorLogRef = useRef(onSensorLog);
  useEffect(() => {
    onGestureRef.current = onGestureDetected;
    onSensorLogRef.current = onSensorLog;
  }, [onGestureDetected, onSensorLog]);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setDetectedGesture("None");
  }, []);

  const triggerManualGesture = useCallback((gesture: GestureName) => {
    setDetectedGesture(gesture);
    onSensorLogRef.current("Hand Gesture", `Simulated gesture: ${gesture}`);
    onGestureRef.current(gesture);
  }, []);

  const processFrame = useCallback(() => {
    const video = videoRef.current;
    const displayCanvas = canvasRef.current;
    if (!video || !displayCanvas || video.readyState < 2) return;

    const width = 160;
    const height = 120;
    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement("canvas");
    }
    const offscreen = offscreenRef.current;
    offscreen.width = width;
    offscreen.height = height;

    const offCtx = offscreen.getContext("2d", { willReadFrequently: true });
    if (!offCtx) return;

    offCtx.save();
    offCtx.scale(-1, 1);
    offCtx.drawImage(video, -width, 0, width, height);
    offCtx.restore();

    const frame = offCtx.getImageData(0, 0, width, height);
    const data = frame.data;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    let count = 0;

    // YCbCr skin-tone chrominance segmentation in foreground ROI
    for (let y = 10; y < height - 6; y++) {
      for (let x = 12; x < width - 12; x++) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        if (luma > 45 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 176) {
          count++;
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    // Render mirrored video + precision telemetry reticle to visible canvas
    if (displayCanvas.width !== 320 || displayCanvas.height !== 240) {
      displayCanvas.width = 320;
      displayCanvas.height = 240;
    }
    const ctx = displayCanvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(video, -320, 0, 320, 240);
    ctx.restore();

    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(160, 0);
    ctx.lineTo(160, 240);
    ctx.moveTo(0, 120);
    ctx.lineTo(320, 120);
    ctx.stroke();

    if (count > 160 && maxX > minX && maxY > minY) {
      const boxW = maxX - minX;
      const boxH = maxY - minY;
      const fillRatio = count / Math.max(1, boxW * boxH);
      const aspectRatio = boxW / Math.max(1, boxH);
      const cx = sumX / count / width;
      const cy = sumY / count / height;

      setMetrics({
        activePixels: count,
        fillRatio: Number(fillRatio.toFixed(2)),
        aspectRatio: Number(aspectRatio.toFixed(2)),
        centroidX: Number(cx.toFixed(2)),
        centroidY: Number(cy.toFixed(2)),
      });

      const scaleX = 320 / width;
      const scaleY = 240 / height;
      const rx = minX * scaleX;
      const ry = minY * scaleY;
      const rw = boxW * scaleX;
      const rh = boxH * scaleY;

      ctx.strokeStyle = "#06B6D4";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);

      const dotX = cx * 320;
      const dotY = cy * 240;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#06B6D4";
      ctx.fill();

      let candidate: GestureName | "None" = "None";
      const prevCx = prevCentroidXRef.current;
      prevCentroidXRef.current = cx;

      if (prevCx !== null) {
        const vx = cx - prevCx;
        if (vx < -0.14) candidate = "Swipe Left";
        else if (vx > 0.14) candidate = "Swipe Right";
      }

      if (candidate === "None") {
        if (fillRatio > 0.56 && aspectRatio >= 0.68 && aspectRatio <= 1.25) {
          candidate = "Closed Fist";
        } else if (aspectRatio < 0.58 && fillRatio >= 0.25 && fillRatio <= 0.56) {
          candidate = "Peace Sign";
        } else if (fillRatio >= 0.24 && fillRatio <= 0.55 && boxW > 30 && boxH > 32) {
          candidate = "Open Palm";
        }
      }

      if (candidate !== "None") {
        if (stableGestureRef.current.name === candidate) {
          stableGestureRef.current.frames += 1;
        } else {
          stableGestureRef.current = { name: candidate, frames: 1 };
        }

        const requiredFrames = candidate.startsWith("Swipe") ? 1 : 4;
        const now = performance.now();
        if (
          stableGestureRef.current.frames >= requiredFrames &&
          now - lastTriggerTimeRef.current > 1800
        ) {
          lastTriggerTimeRef.current = now;
          setDetectedGesture(candidate);
          onSensorLogRef.current("Hand Gesture", `Vision detected gesture: ${candidate}`);
          onGestureRef.current(candidate);
        }
      } else {
        stableGestureRef.current = { name: "None", frames: 0 };
      }
    } else {
      prevCentroidXRef.current = null;
      stableGestureRef.current = { name: "None", frames: 0 };
      setDetectedGesture("None");
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Webcam capture is unavailable in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      onSensorLogRef.current("Camera", "Hand gesture vision stream initialized.");
      timerRef.current = window.setInterval(processFrame, 85);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : "Camera permission was denied.");
      stopCamera();
    }
  }, [processFrame, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  return {
    videoRef,
    canvasRef,
    cameraActive,
    cameraError,
    detectedGesture,
    metrics,
    startCamera,
    stopCamera,
    triggerManualGesture,
  };
}
