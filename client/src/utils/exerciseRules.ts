const BODY = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftFoot: 31,
  rightFoot: 32,
};

const definitions = [
  { match: /leg press/i, type: 'knee', down: 100, up: 155, tip: 'Move through a controlled range without locking your knees.', correction: 'Control the movement and extend fully' },
  { match: /leg curl/i, type: 'knee', down: 100, up: 155, tip: 'Curl through a controlled range, then extend your knees fully.', correction: 'Curl and extend your knees through a full range' },
  { match: /calf raise/i, type: 'ankle', down: 105, up: 130, tip: 'Rise onto your toes, then lower your heels with control.', correction: 'Raise your heels fully' },
  { match: /lateral raise|front raise|shoulder raise/i, type: 'shoulder', down: 35, up: 75, tip: 'Raise your arms to shoulder height without swinging.', correction: 'Raise your arms to shoulder height' },
  { match: /squat|lunge|split squat|step.?up/i, type: 'knee', down: 105, up: 158, tip: 'Keep your chest up and knees tracking over your feet.', correction: 'Keep your chest up' },
  { match: /push.?up|press|dip|tricep|bench/i, type: 'elbow', down: 95, up: 158, tip: 'Move through a controlled range and keep your joints aligned.', correction: 'Control your movement and keep your joints aligned' },
  { match: /curl|row|pull|pulldown|extension/i, type: 'elbow', down: 65, up: 150, tip: 'Move through a controlled, comfortable range.', correction: 'Finish with full extension' },
  { match: /jumping jack|star jump/i, type: 'jack', tip: 'Make a wide, controlled shape, then return to the starting position.', correction: 'Open your arms and legs fully' },
  { match: /plank|bridge|dead bug|crunch|sit.?up|leg raise|core/i, type: 'hold', tip: 'Brace your core and keep your spine neutral.', correction: 'Brace your core and keep your spine neutral' },
  { match: /hinge|deadlift|good morning|romanian/i, type: 'hip', down: 110, up: 150, tip: 'Hinge at your hips and keep your back neutral.', correction: 'Hinge at your hips and keep your back neutral' },
];

export function getExerciseRule(name = '') {
  return definitions.find((definition) => definition.match.test(name)) || {
    type: 'knee',
    down: 110,
    up: 155,
    tip: 'Keep your movement controlled and your posture steady.',
    correction: 'Keep your back straight',
  };
}

export function angleAt(a, b, c) {
  if (!a || !b || !c) return null;
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  const degrees = Math.abs((radians * 180) / Math.PI);
  return degrees > 180 ? 360 - degrees : degrees;
}

const pointVisible = (landmarks, index) => (landmarks[index]?.visibility ?? 0) > 0.55;

function jointsFor(rule, side) {
  if (rule.type === 'elbow') return [BODY[`${side}Shoulder`], BODY[`${side}Elbow`], BODY[`${side}Wrist`]];
  if (rule.type === 'shoulder') return [BODY[`${side}Shoulder`], BODY[`${side}Hip`], BODY[`${side}Wrist`]];
  if (rule.type === 'ankle') return [BODY[`${side}Knee`], BODY[`${side}Ankle`], BODY[`${side}Foot`]];
  if (rule.type === 'hip') return [BODY[`${side}Shoulder`], BODY[`${side}Hip`], BODY[`${side}Knee`]];
  if (rule.type === 'hold') return [BODY[`${side}Shoulder`], BODY[`${side}Hip`], BODY[`${side}Ankle`]];
  return [BODY[`${side}Hip`], BODY[`${side}Knee`], BODY[`${side}Ankle`]];
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function createExerciseTracker(name) {
  const rule = getExerciseRule(name);
  let phase = 'UP';
  let validReps = 0;
  let badFormAttempts = 0;
  let candidatePhase = null;
  let candidateSince = 0;
  let downAt = 0;
  let samples = [];
  let holdStarted = null;
  let holdCounted = false;
  let jackPhase = 'CLOSED';
  let jackCandidate = null;
  let jackCandidateSince = 0;
  let jackOpenAt = 0;

  const clearMovementState = () => {
    phase = 'UP';
    candidatePhase = null;
    candidateSince = 0;
    downAt = 0;
    samples = [];
    holdStarted = null;
    holdCounted = false;
    jackPhase = 'CLOSED';
    jackCandidate = null;
    jackCandidateSince = 0;
    jackOpenAt = 0;
  };

  return (landmarks, now = performance.now()) => {
    let side = 'left';
    let visibleCount;
    let requiredCount;

    if (rule.type === 'jack') {
      const required = [
        BODY.leftShoulder, BODY.rightShoulder, BODY.leftWrist, BODY.rightWrist,
        BODY.leftAnkle, BODY.rightAnkle,
      ];
      visibleCount = required.filter((index) => pointVisible(landmarks, index)).length;
      requiredCount = required.length;
      if (visibleCount !== requiredCount) {
        clearMovementState();
        return { validReps, badFormAttempts, status: 'out_of_frame', feedback: 'Keep your shoulders, wrists, and ankles visible.', visibleCount, requiredCount };
      }
    } else {
      const candidates = ['left', 'right'].map((candidateSide) => {
        const joints = jointsFor(rule, candidateSide);
        const visibility = joints.reduce((total, index) => total + (landmarks[index]?.visibility ?? 0), 0);
        return { side: candidateSide, joints, visibility, visible: joints.filter((index) => pointVisible(landmarks, index)).length };
      }).sort((a, b) => b.visible - a.visible || b.visibility - a.visibility);
      const candidate = candidates[0];
      side = candidate.side;
      visibleCount = candidate.visible;
      requiredCount = candidate.joints.length;

      if (visibleCount !== requiredCount) {
        clearMovementState();
        return { validReps, badFormAttempts, status: 'out_of_frame', feedback: 'Keep the joints used for this exercise visible to the camera.', visibleCount, requiredCount };
      }
    }

    if (rule.type === 'hold') {
      const shoulder = landmarks[BODY[`${side}Shoulder`]];
      const hip = landmarks[BODY[`${side}Hip`]];
      const ankle = landmarks[BODY[`${side}Ankle`]];
      const alignment = angleAt(shoulder, hip, ankle);
      const goodForm = alignment !== null && alignment > 150;
      if (goodForm) {
        if (holdStarted === null) holdStarted = now;
        if (!holdCounted && now - holdStarted >= 3000) {
          validReps += 1;
          holdCounted = true;
        }
        return { validReps, badFormAttempts, status: 'good', feedback: 'Strong hold. Keep breathing steadily.', visibleCount, requiredCount };
      }
      if (holdStarted !== null && !holdCounted) badFormAttempts += 1;
      holdStarted = null;
      holdCounted = false;
      return { validReps, badFormAttempts, status: 'warning', feedback: rule.correction, visibleCount, requiredCount };
    }

    if (rule.type === 'jack') {
      const shoulderWidth = Math.abs(landmarks[BODY.leftShoulder].x - landmarks[BODY.rightShoulder].x);
      const wristsAboveShoulders = landmarks[BODY.leftWrist].y < landmarks[BODY.leftShoulder].y
        && landmarks[BODY.rightWrist].y < landmarks[BODY.rightShoulder].y;
      const wristsBelowShoulders = landmarks[BODY.leftWrist].y > landmarks[BODY.leftShoulder].y
        && landmarks[BODY.rightWrist].y > landmarks[BODY.rightShoulder].y;
      const ankleWidth = Math.abs(landmarks[BODY.leftAnkle].x - landmarks[BODY.rightAnkle].x);
      const isOpen = wristsAboveShoulders && ankleWidth > shoulderWidth * 1.3;
      const isClosed = wristsBelowShoulders && ankleWidth < shoulderWidth;
      const candidate = isOpen ? 'OPEN' : isClosed ? 'CLOSED' : null;

      if (candidate !== jackCandidate) {
        jackCandidate = candidate;
        jackCandidateSince = now;
      } else if (candidate && now - jackCandidateSince >= 120) {
        if (candidate === 'OPEN' && jackPhase === 'CLOSED') {
          jackPhase = 'OPEN';
          jackOpenAt = now;
        } else if (candidate === 'CLOSED' && jackPhase === 'OPEN') {
          if (now - jackOpenAt >= 300) validReps += 1;
          jackPhase = 'CLOSED';
        }
      }

      return { validReps, badFormAttempts, status: candidate ? 'good' : 'warning', feedback: candidate ? rule.tip : rule.correction, visibleCount, requiredCount };
    }

    let metric;
    if (rule.type === 'elbow') {
      metric = angleAt(landmarks[BODY[`${side}Shoulder`]], landmarks[BODY[`${side}Elbow`]], landmarks[BODY[`${side}Wrist`]]);
    } else if (rule.type === 'shoulder') {
      metric = angleAt(landmarks[BODY[`${side}Wrist`]], landmarks[BODY[`${side}Shoulder`]], landmarks[BODY[`${side}Hip`]]);
    } else if (rule.type === 'ankle') {
      metric = angleAt(landmarks[BODY[`${side}Knee`]], landmarks[BODY[`${side}Ankle`]], landmarks[BODY[`${side}Foot`]]);
    } else if (rule.type === 'hip') {
      metric = angleAt(landmarks[BODY[`${side}Shoulder`]], landmarks[BODY[`${side}Hip`]], landmarks[BODY[`${side}Knee`]]);
    } else {
      metric = angleAt(landmarks[BODY[`${side}Hip`]], landmarks[BODY[`${side}Knee`]], landmarks[BODY[`${side}Ankle`]]);
    }

    samples.push(metric);
    if (samples.length > 5) samples.shift();
    const smoothedMetric = median(samples);
    const nextPhase = smoothedMetric <= rule.down ? 'DOWN' : smoothedMetric >= rule.up ? 'UP' : null;

    if (nextPhase !== candidatePhase) {
      candidatePhase = nextPhase;
      candidateSince = now;
    } else if (nextPhase && now - candidateSince >= 120 && nextPhase !== phase) {
      if (nextPhase === 'DOWN') {
        phase = 'DOWN';
        downAt = now;
      } else {
        if (phase === 'DOWN' && now - downAt >= 300) validReps += 1;
        phase = 'UP';
      }
    }

    const isPushUp = /push.?up|dip/i.test(name);
    const alignment = isPushUp
      ? angleAt(landmarks[BODY[`${side}Shoulder`]], landmarks[BODY[`${side}Hip`]], landmarks[BODY[`${side}Ankle`]])
      : null;
    const badAlignment = alignment !== null && alignment < 145;
    if (badAlignment && phase === 'DOWN') {
      phase = 'FORM_ERROR';
      badFormAttempts += 1;
    }

    const warning = badAlignment || phase === 'FORM_ERROR';
    return {
      validReps,
      badFormAttempts,
      status: warning ? 'warning' : 'good',
      feedback: warning ? (isPushUp ? 'Keep your body in a straight line' : rule.correction) : rule.tip,
      visibleCount,
      requiredCount,
    };
  };
}
