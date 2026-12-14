'use client';

import { useEffect, useRef, useState } from 'react';
import { getExerciseRule } from '../utils/exerciseRules';
import { usePoseTracker } from '../hooks/usePoseTracker';
import { useVoiceCoach } from '../hooks/useVoiceCoach';

const CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
];

function drawPose(canvas, video, landmarks, status) {
  if (!canvas || !video || !video.videoWidth) return;
  const ratio = window.devicePixelRatio || 1;
  const width = video.clientWidth;
  const height = video.clientHeight;
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const renderedWidth = video.videoWidth * scale;
  const renderedHeight = video.videoHeight * scale;
  const offsetX = (renderedWidth - width) / 2;
  const offsetY = (renderedHeight - height) / 2;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.strokeStyle = status === 'good' ? '#42f59b' : status === 'warning' ? '#ff5263' : '#ffc857';
  context.fillStyle = context.strokeStyle;
  context.lineWidth = 3;
  const x = (point) => point.x * renderedWidth - offsetX;
  const y = (point) => point.y * renderedHeight - offsetY;
  CONNECTIONS.forEach(([from, to]) => {
    const first = landmarks[from];
    const second = landmarks[to];
    if ((first?.visibility ?? 0) < 0.35 || (second?.visibility ?? 0) < 0.35) return;
    context.beginPath();
    context.moveTo(x(first), y(first));
    context.lineTo(x(second), y(second));
    context.stroke();
  });
  landmarks.forEach((point) => {
    if ((point.visibility ?? 0) < 0.35) return;
    context.beginPath();
    context.arc(x(point), y(point), 4, 0, Math.PI * 2);
    context.fill();
  });
}

export default function CameraWorkoutTracker({ exerciseName, onClose }: { exerciseName: string; onClose: () => void }) {
  const { videoRef, canvasRef, facingMode, showSkeleton, setShowSkeleton, status, error, landmarks, stats, flipCamera, retry } = usePoseTracker({ active: true, exerciseName });
  const { muted, setMuted, announceStart, announceRep, announceCorrection } = useVoiceCoach();
  const [summary, setSummary] = useState(null);
  const [saved, setSaved] = useState(false);
  const announcedRep = useRef(0);
  const announcedStart = useRef(false);
  const rule = getExerciseRule(exerciseName);

  useEffect(() => {
    if (status === 'tracking' && !announcedStart.current) {
      announceStart(exerciseName, rule.tip);
      announcedStart.current = true;
    }
  }, [status, exerciseName, rule.tip, announceStart]);

  useEffect(() => {
    if (stats.validReps > announcedRep.current) {
      announcedRep.current = stats.validReps;
      announceRep(stats.validReps);
    }
    if (stats.status === 'warning') announceCorrection(stats.feedback);
  }, [stats, announceRep, announceCorrection]);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    drawPose(canvas, video, landmarks, stats.status);
  }, [videoRef, canvasRef, landmarks, stats.status, facingMode]);

  const endWorkout = () => {
    const total = stats.validReps + stats.badFormAttempts;
    const result = {
      exerciseName,
      validReps: stats.validReps,
      badFormAttempts: stats.badFormAttempts,
      accuracy: total ? Math.round((stats.validReps / total) * 100) : 0,
      completedAt: new Date().toISOString(),
    };
    const previous = JSON.parse(localStorage.getItem('arise.cameraWorkoutSummaries') || '[]');
    localStorage.setItem('arise.cameraWorkoutSummaries', JSON.stringify([result, ...previous].slice(0, 100)));
    setSummary(result);
    setSaved(true);
    setMuted(true);
  };

  if (summary) {
    return (
      <section className="camera-tracker camera-summary" aria-label={`${exerciseName} camera workout summary`}>
        <div><span className="camera-kicker">CAMERA SESSION SAVED</span><h4>{exerciseName}</h4></div>
        <div className="camera-summary-stats"><b>{summary.validReps}<small>valid reps</small></b><b>{summary.accuracy}%<small>form accuracy</small></b></div>
        <div className="camera-controls"><span className="camera-saved">{saved ? 'Saved on this device' : ''}</span><button type="button" className="mini" onClick={onClose}>Close</button></div>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section className="camera-tracker camera-error" role="alert">
        <p>{error}</p><div className="camera-controls"><button type="button" className="mini" onClick={retry}>Retry camera</button><button type="button" className="mini" onClick={onClose}>Close</button></div>
      </section>
    );
  }

  return (
    <section className="camera-tracker" aria-label={`${exerciseName} camera workout tracker`}>
      <div className="camera-stage">
        <video ref={videoRef} className={facingMode === 'user' ? 'mirrored' : ''} autoPlay muted playsInline />
        <canvas ref={canvasRef} className={facingMode === 'user' ? 'mirrored' : ''} hidden={!showSkeleton} />
        {status !== 'tracking' && <div className="camera-loading">Starting camera and pose detection...</div>}
        <div className="camera-hud">
          <div className="camera-reps"><strong>{stats.validReps}</strong><span>VALID REPS</span></div>
          <span className={`camera-badge ${stats.status}`}>{stats.status.replace('_', ' ')}</span>
        </div>
        <div className="camera-tip" role="status">{stats.feedback}</div>
      </div>
      <div className="camera-controls">
        <span className="camera-visibility">Landmarks {stats.visibleCount}/{stats.requiredCount || '--'}</span>
        <button type="button" className="mini" onClick={flipCamera}>Flip camera</button>
        <button type="button" className="mini" onClick={() => setShowSkeleton((value) => !value)}>{showSkeleton ? 'Hide skeleton' : 'Show skeleton'}</button>
        <button type="button" className="mini" onClick={() => setMuted((value) => !value)}>{muted ? 'Unmute voice' : 'Mute voice'}</button>
        <button type="button" className="mini red" onClick={endWorkout}>End / Save workout</button>
        <button type="button" className="mini" onClick={onClose}>Close</button>
      </div>
    </section>
  );
}