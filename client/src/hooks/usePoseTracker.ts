'use client';

import { useEffect, useRef, useState } from 'react';
import { createExerciseTracker } from '../utils/exerciseRules';

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
const VISION_VERSION = '1.2.3';

export function usePoseTracker({ active, exerciseName }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [facingMode, setFacingMode] = useState('user');
  const [retryCount, setRetryCount] = useState(0);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [status, setStatus] = useState('starting');
  const [error, setError] = useState('');
  const [landmarks, setLandmarks] = useState<any[]>([]);
  const [stats, setStats] = useState({ validReps: 0, badFormAttempts: 0, status: 'out_of_frame', feedback: 'Center your full body in the frame.', visibleCount: 0, requiredCount: 0 });
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!active) return undefined;
    let disposed = false;
    let frameTime = -1;
    const repTracker = createExerciseTracker(exerciseName);

    const start = async () => {
      setStatus('starting');
      setError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser. Use a secure HTTPS page or localhost.');
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error('Camera video element is unavailable.');
        video.srcObject = stream;
        await video.play();
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`);
        const options: any = {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'LIVE_STREAM',
          numPoses: 1,
          outputSegmentationMasks: false,
        };
        let landmarker: any;
        try {
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, options);
        } catch {
          options.baseOptions.delegate = 'CPU';
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, options);
        }
        if (disposed) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setStatus('tracking');
        const detect = () => {
          if (disposed || !videoRef.current || videoRef.current.readyState < 2) return;
          const currentVideo = videoRef.current;
          if (currentVideo.currentTime !== frameTime) {
            frameTime = currentVideo.currentTime;
            try {
              landmarker.detectForVideo(currentVideo, performance.now(), (result) => {
                if (disposed) return;
                const pose = result.landmarks?.[0] || [];
                setLandmarks(pose);
                if (pose.length) setStats(repTracker(pose));
                else setStats((current) => ({ ...current, status: 'out_of_frame', feedback: 'Move into view of the camera.' }));
              });
            } catch (detectionError) {
              if (!disposed) {
                const error = detectionError as Error;
                setError(error.message || 'Pose detection stopped unexpectedly.');
                setStatus('error');
              }
            }
          }
          rafRef.current = requestAnimationFrame(detect);
        };
        rafRef.current = requestAnimationFrame(detect);
      } catch (cameraError) {
        if (!disposed) {
          const error = cameraError as Error;
          setError(error.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access, then retry.' : error.message || 'Unable to start the camera.');
          setStatus('error');
        }
      }
    };

    start();
    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [active, exerciseName, facingMode, retryCount]);

  const flipCamera = () => setFacingMode((current) => current === 'user' ? 'environment' : 'user');
  const retry = () => setRetryCount((count) => count + 1);

  return { videoRef, canvasRef, facingMode, showSkeleton, setShowSkeleton, status, error, landmarks, stats, flipCamera, retry };
}