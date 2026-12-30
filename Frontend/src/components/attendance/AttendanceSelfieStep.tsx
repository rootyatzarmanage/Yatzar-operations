import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";

type Props = {
  submitting: boolean;
  action?: "check in" | "check out";
  onBack: () => void;
  onConfirm: (selfie: Blob) => Promise<void>;
};

const secondaryButton = "h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5";
const primaryButton = "inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

export default function AttendanceSelfieStep({ submitting, action = "check in", onBack, onConfirm }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const submitLock = useRef(false);
  const [cameraRequest, setCameraRequest] = useState(0);
  const [ready, setReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [capture, setCapture] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (!capture) return;
    return () => URL.revokeObjectURL(capture.url);
  }, [capture]);

  useEffect(() => {
    if (capture) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    const video = videoRef.current;
    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !video) {
          throw new Error("Camera access requires HTTPS or localhost.");
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setReady(true);
      } catch (reason) {
        stream?.getTracks().forEach((track) => track.stop());
        if (cancelled) return;
        setCameraFailed(true);
        setError(reason instanceof Error && reason.name === "Error"
          ? reason.message
          : "Camera unavailable. Allow camera access and try again.");
      }
    }
    void startCamera();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [capture, cameraRequest]);

  function restartCamera() {
    setError("");
    setReady(false);
    setCameraFailed(false);
    setCapture(null);
    setCameraRequest((attempt) => attempt + 1);
  }

  function takeSelfie() {
    const video = videoRef.current;
    const guide = guideRef.current;
    if (!video?.videoWidth || !video.videoHeight || !guide || capturing) return;

    // The video uses centered object-cover. Map the guide diameter back to
    // the original video pixels before clipping the capture to the circle.
    const frame = video.getBoundingClientRect();
    const coverScale = Math.max(frame.width / video.videoWidth, frame.height / video.videoHeight);
    const cropSize = guide.getBoundingClientRect().width / coverScale;
    if (!Number.isFinite(cropSize) || cropSize < 1) return;
    const cropX = (video.videoWidth - cropSize) / 2;
    const cropY = (video.videoHeight - cropSize) / 2;
    const size = Math.min(960, Math.round(cropSize));
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Unable to capture a selfie. Try again.");
      return;
    }
    setCapturing(true);
    setError("");
    context.fillStyle = "#171b23";
    context.fillRect(0, 0, size, size);
    context.beginPath();
    context.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI);
    context.clip();
    context.drawImage(video, cropX, cropY, cropSize, cropSize, 0, 0, size, size);
    canvas.toBlob((blob) => {
      if (!active.current) return;
      setCapturing(false);
      if (blob) setCapture({ blob, url: URL.createObjectURL(blob) });
      else setError("Unable to capture a selfie. Try again.");
    }, "image/jpeg", 0.9);
  }

  async function confirm() {
    if (!capture || submitting || submitLock.current) return;
    submitLock.current = true;
    setError("");
    try {
      await onConfirm(capture.blob);
    } catch (reason) {
      if (active.current) setError(reason instanceof Error ? reason.message : `Unable to ${action}.`);
    } finally {
      submitLock.current = false;
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {capture
          ? "Check that your face is fully visible before submitting."
          : "Place your face inside the circle. Move closer until your face fills most of it."}
      </p>
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-gray-200 bg-gray-100 dark:border-gray-800 dark:bg-white/5">
        {capture ? (
          <img
            src={capture.url}
            alt="Captured selfie inside the face guide"
            className="absolute top-1/2 left-1/2 aspect-square h-[78%] -translate-x-1/2 -translate-y-1/2 -scale-x-100 rounded-full object-cover"
          />
        ) : (
          <>
            <video ref={videoRef} muted playsInline className="absolute inset-0 h-full w-full object-cover -scale-x-100" />
            {ready && (
              <div
                ref={guideRef}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_999px_rgba(15,23,42,0.65)] ring-2 ring-white"
              />
            )}
            {!ready && (
              <p role="status" className="absolute text-sm text-gray-600 dark:text-gray-300">
                {cameraFailed ? "Camera unavailable" : "Opening camera…"}
              </p>
            )}
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onBack} disabled={submitting}>Back</button>
        {capture ? (
          <>
            <button type="button" className={secondaryButton} onClick={restartCamera} disabled={submitting}>Retake</button>
            <button type="button" className={primaryButton} onClick={() => void confirm()} disabled={submitting}>
              {submitting ? "Verifying…" : `Verify and ${action}`}
            </button>
          </>
        ) : cameraFailed ? (
          <button type="button" className={primaryButton} onClick={restartCamera}>Retry camera</button>
        ) : (
          <button type="button" className={primaryButton} onClick={takeSelfie} disabled={!ready || capturing}>
            <Camera size={16} /> Take selfie
          </button>
        )}
      </div>
    </div>
  );
}
