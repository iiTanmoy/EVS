import React, { useRef, useCallback, useEffect, useState } from "react";
import Webcam from "react-webcam";
import * as faceapi from "face-api.js";
import * as cocoSsd from "@tensorflow-models/coco-ssd";
import "@tensorflow/tfjs";
import { addDays } from "date-fns";
import toast from "react-hot-toast";
import api from "../../services/api";

interface Props {
  mode: "register" | "verify";
  onSuccess?: () => void;
  onLockout?: () => void;
  isActive?: boolean;
}

const MODELS_URL = "/models";
const SIMILARITY_CHECK_INTERVAL_MS = 2500;
const CONSECUTIVE_FAIL_THRESHOLD = 2;
// Legal retention period for face embeddings after election closes
const FACE_EMBEDDING_RETENTION_DAYS = 365;

// Module-level singleton so the expensive model load is only done once
let cocoModelSingleton: cocoSsd.ObjectDetection | null = null;
let cocoModelLoading: Promise<cocoSsd.ObjectDetection> | null = null;

function getOrLoadCocoModel(): Promise<cocoSsd.ObjectDetection> {
  if (cocoModelSingleton) return Promise.resolve(cocoModelSingleton);
  if (!cocoModelLoading) {
    cocoModelLoading = cocoSsd.load().then((m) => {
      cocoModelSingleton = m;
      return m;
    });
  }
  return cocoModelLoading;
}

export default function WebcamVerification({ mode, onSuccess, onLockout, isActive = true }: Props) {
  const webcamRef = useRef<Webcam>(null);
  const cocoModelRef = useRef<cocoSsd.ObjectDetection | null>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [consentGiven, setConsentGiven] = useState(false);
  const [liveness, setLiveness] = useState<"idle" | "checking" | "passed" | "failed">("idle");
  const [livenessInstruction, setLivenessInstruction] = useState<string>("");
  const [locked, setLocked] = useState(false);
  const [lockoutCount, setLockoutCount] = useState(0);
  const [status, setStatus] = useState<string>("");
  const consecutiveFailsRef = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load face-api models and COCO-SSD from /public/models
  useEffect(() => {
    async function load() {
      try {
        const results = await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_URL),
          faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_URL),
          getOrLoadCocoModel(),
        ]);
        cocoModelRef.current = results[3] as cocoSsd.ObjectDetection;
        setModelsLoaded(true);
      } catch {
        toast.error("Failed to load recognition models. Ensure /public/models is populated.");
      }
    }
    load();
  }, []);

  const getEmbedding = useCallback(async (): Promise<number[] | null> => {
    const video = webcamRef.current?.video;
    if (!video || !modelsLoaded) return null;
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks(true)
      .withFaceDescriptor();
    if (!detection) return null;
    return Array.from(detection.descriptor);
  }, [modelsLoaded]);

  // Returns both the face bounding box and descriptor in a single detection pass
  const getFullDetection = useCallback(async (): Promise<{
    embedding: number[];
    faceBox: { x: number; y: number; width: number; height: number };
  } | null> => {
    const video = webcamRef.current?.video;
    if (!video || !modelsLoaded) return null;
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks(true)
      .withFaceDescriptor();
    if (!detection) return null;
    const { x, y, width, height } = detection.detection.box;
    return { embedding: Array.from(detection.descriptor), faceBox: { x, y, width, height } };
  }, [modelsLoaded]);

  // Runs COCO-SSD object detection and returns a flag with reason if suspicious content found
  const runObjectDetection = useCallback(
    async (faceBox?: { x: number; y: number; width: number; height: number }): Promise<{
      flagged: boolean;
      reason: string;
    }> => {
      const video = webcamRef.current?.video;
      if (!video || !cocoModelRef.current) return { flagged: false, reason: "" };

      const predictions = await cocoModelRef.current.detect(video);

      const persons = predictions.filter((p) => p.class === "person");
      if (persons.length > 1) {
        return { flagged: true, reason: "Multiple people detected in frame" };
      }

      const phone = predictions.find((p) => p.class === "cell phone");
      if (phone) {
        return { flagged: true, reason: "Phone detected in frame" };
      }

      if (faceBox) {
        const otherObjects = predictions.filter(
          (p) => p.class !== "person" && p.class !== "cell phone"
        );
        for (const obj of otherObjects) {
          const [ox, oy, ow, oh] = obj.bbox;
          if (overlaps(faceBox, { x: ox, y: oy, width: ow, height: oh })) {
            return { flagged: true, reason: `Object detected near face: ${obj.class}` };
          }
        }
      }

      return { flagged: false, reason: "" };
    },
    []
  );

  // Liveness: ask user to blink (landmark-based eye-openness check)
  const runLivenessCheck = useCallback(async () => {
    setLiveness("checking");
    setLivenessInstruction("Please blink your eyes naturally.");
    let blinked = false;
    let attempts = 0;
    const maxAttempts = 30; // ~3 seconds at 100ms poll

    while (!blinked && attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 100));
      const video = webcamRef.current?.video;
      if (!video || !modelsLoaded) break;
      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks(true);
      if (detection) {
        const lm = detection.landmarks;
        const leftEye = lm.getLeftEye();
        const rightEye = lm.getRightEye();
        // Eye aspect ratio: if both eyes have near-zero height, a blink occurred
        const ear = (eyeOpenness(leftEye) + eyeOpenness(rightEye)) / 2;
        if (ear < 0.2) blinked = true;
      }
      attempts++;
    }

    if (blinked) {
      setLiveness("passed");
      setLivenessInstruction("");
    } else {
      setLiveness("failed");
      setLivenessInstruction("Liveness check failed. Please ensure your face is visible and blink naturally.");
    }
    return blinked;
  }, [modelsLoaded]);

  // Capture embedding and store (registration mode)
  const handleRegisterEmbedding = useCallback(async () => {
    const blinked = await runLivenessCheck();
    if (!blinked) return;

    setStatus("Capturing face embedding…");
    const embedding = await getEmbedding();
    if (!embedding) {
      toast.error("No face detected. Ensure your face is well-lit and centered.");
      return;
    }

    const retainUntil = addDays(new Date(), FACE_EMBEDDING_RETENTION_DAYS).toISOString();
    try {
      await api.post("/verify/face/store", { embedding, consentGiven: true, retainUntilIso: retainUntil });
      setStatus("Face registered successfully.");
      toast.success("Face identity registered.");
      onSuccess?.();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to store face embedding.");
    }
  }, [getEmbedding, runLivenessCheck, onSuccess]);

  // Continuous verification during voting (verify mode)
  useEffect(() => {
    if (mode !== "verify" || !isActive || !modelsLoaded || !consentGiven) return;

    intervalRef.current = setInterval(async () => {
      if (locked) return;

      const faceResult = await getFullDetection();

      if (!faceResult) {
        consecutiveFailsRef.current++;
        setStatus("No face detected in frame");
      } else {
        const { embedding, faceBox } = faceResult;

        // Run face similarity and object detection in parallel
        const [objResult, verifyResult] = await Promise.all([
          runObjectDetection(faceBox).catch((err) => {
            console.error("Object detection error:", err);
            return { flagged: false, reason: "" };
          }),
          api.post("/verify/face/verify", { embedding }).catch((err) => {
            console.error("Face verification API error:", err);
            return null;
          }),
        ]);

        if (objResult.flagged) {
          consecutiveFailsRef.current++;
          setStatus(`Object detected in frame: ${objResult.reason}`);
        } else if (!verifyResult) {
          consecutiveFailsRef.current++;
          setStatus("Face verification request failed — network or server error");
        } else if (!verifyResult.data.passed) {
          consecutiveFailsRef.current++;
          setStatus(
            `Face mismatch: similarity ${verifyResult.data.similarity} below threshold ${verifyResult.data.threshold}`
          );
        } else {
          consecutiveFailsRef.current = 0;
          setStatus(`Identity verified (similarity: ${verifyResult.data.similarity})`);
        }
      }

      if (consecutiveFailsRef.current >= CONSECUTIVE_FAIL_THRESHOLD) {
        setLocked(true);
        setLockoutCount((c) => c + 1);
        toast.error("Booth security alert: verification failed. Voting locked.");
        onLockout?.();
      }
    }, SIMILARITY_CHECK_INTERVAL_MS);

    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [mode, isActive, modelsLoaded, consentGiven, locked, getFullDetection, runObjectDetection, onLockout]);

  const retryVerification = () => {
    if (lockoutCount >= 3) {
      toast.error("Maximum retry attempts reached. Your case has been flagged for manual admin review.");
      return;
    }
    consecutiveFailsRef.current = 0;
    setLocked(false);
    setStatus("Retrying verification…");
  };

  if (!consentGiven) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-6 bg-slate-50 dark:bg-slate-800 max-w-lg">
        <h3 className="text-lg font-semibold mb-3">Webcam Identity Verification</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
          To verify your identity, this system will use your webcam to:
        </p>
        <ul className="text-sm text-slate-600 dark:text-slate-300 mb-4 list-disc list-inside space-y-1">
          <li>Perform a liveness check (blink detection) to confirm you're physically present.</li>
          <li>Compute a <strong>face embedding</strong> (a numerical vector) — <strong>no raw images are stored</strong>.</li>
          <li>During voting, periodically compare your live face against the stored embedding.</li>
        </ul>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
          The embedding is encrypted at rest and deleted after the election's legal retention period.
          This system detects presence at the camera but cannot prevent off-screen coercion.
        </p>
        <button
          onClick={() => setConsentGiven(true)}
          className="w-full py-2.5 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700"
        >
          I understand and consent — Enable Webcam
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 max-w-lg">
      {locked && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 rounded-lg text-sm text-red-700 dark:text-red-300">
          <strong>Booth disabled.</strong> Face verification failed consecutively.
          {lockoutCount < 3 ? (
            <button onClick={retryVerification} className="ml-3 underline font-medium">Retry ({3 - lockoutCount} left)</button>
          ) : (
            <span className="ml-2">Routed to admin review.</span>
          )}
        </div>
      )}

      <div className="relative rounded-lg overflow-hidden bg-black">
        <Webcam
          ref={webcamRef}
          audio={false}
          screenshotFormat="image/jpeg"
          videoConstraints={{ width: 400, height: 300, facingMode: "user" }}
          className="w-full"
        />
        {!modelsLoaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white text-sm">
            Loading recognition models…
          </div>
        )}
      </div>

      {livenessInstruction && (
        <p className="mt-2 text-sm text-amber-600 dark:text-amber-400 font-medium">{livenessInstruction}</p>
      )}
      {status && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{status}</p>}

      {mode === "register" && modelsLoaded && !locked && (
        <button
          onClick={handleRegisterEmbedding}
          disabled={liveness === "checking"}
          className="mt-3 w-full py-2.5 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 disabled:opacity-50"
        >
          {liveness === "checking" ? "Running liveness check…" : "Capture & Register Face"}
        </button>
      )}

      {mode === "verify" && isActive && !locked && (
        <p className="mt-2 text-xs text-green-600 dark:text-green-400">
          ✓ Continuous identity verification active
        </p>
      )}
    </div>
  );
}

function eyeOpenness(points: faceapi.Point[]): number {
  // Simplified EAR using 6-point eye landmarks
  if (points.length < 6) return 1;
  const vertical1 = dist(points[1], points[5]);
  const vertical2 = dist(points[2], points[4]);
  const horizontal = dist(points[0], points[3]);
  return (vertical1 + vertical2) / (2 * horizontal);
}

function dist(a: faceapi.Point, b: faceapi.Point): number {
  return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
