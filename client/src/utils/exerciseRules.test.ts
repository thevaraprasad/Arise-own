import assert from 'node:assert/strict';
import test from 'node:test';
import { createExerciseTracker, getExerciseRule } from './exerciseRules';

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

function makePose() {
  return Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
}

function setAngle(pose, first, vertex, last, degrees) {
  const radians = (180 - degrees) * (Math.PI / 180);
  pose[first] = { x: -1, y: 0, visibility: 1 };
  pose[vertex] = { x: 0, y: 0, visibility: 1 };
  pose[last] = { x: Math.cos(radians), y: Math.sin(radians), visibility: 1 };
}

function setKneeAngle(pose, degrees) {
  for (const side of ['left', 'right']) {
    setAngle(pose, BODY[`${side}Hip`], BODY[`${side}Knee`], BODY[`${side}Ankle`], degrees);
  }
}

function setHipAngle(pose, degrees) {
  for (const side of ['left', 'right']) {
    setAngle(pose, BODY[`${side}Shoulder`], BODY[`${side}Hip`], BODY[`${side}Knee`], degrees);
  }
}

function trackFrames(tracker, pose, from, count, interval = 50) {
  let result;
  for (let frame = 0; frame < count; frame += 1) {
    result = tracker(pose, from + frame * interval);
  }
  return result;
}

test('maps all seeded quest exercises to their movement joints', () => {
  const expectedTypes = {
    'Barbell Bench Press': 'elbow',
    'Overhead Shoulder Press': 'elbow',
    'Incline Dumbbell Press': 'elbow',
    'Lateral Raises': 'shoulder',
    'Triceps Pushdown': 'elbow',
    'Barbell Row': 'elbow',
    'Lat Pulldown': 'elbow',
    'Seated Cable Row': 'elbow',
    'Face Pulls': 'elbow',
    'Barbell Biceps Curl': 'elbow',
    'Barbell Squat': 'knee',
    'Romanian Deadlift': 'hip',
    'Leg Press': 'knee',
    'Leg Curl': 'knee',
    'Standing Calf Raise': 'ankle',
  };

  for (const [name, type] of Object.entries(expectedTypes)) {
    assert.equal(getExerciseRule(name).type, type, name);
  }
});

test('counts a squat only after a stable full-range down-and-up cycle', () => {
  const tracker = createExerciseTracker('Barbell Squat');
  const pose = makePose();
  setKneeAngle(pose, 170);
  trackFrames(tracker, pose, 0, 6);

  setKneeAngle(pose, 90);
  trackFrames(tracker, pose, 300, 10);
  setKneeAngle(pose, 170);
  const result = trackFrames(tracker, pose, 800, 10);
  assert.equal(result.validReps, 1);
});

test('does not count partial movement or movement interrupted by lost pose visibility', () => {
  const partialTracker = createExerciseTracker('Barbell Squat');
  const partialPose = makePose();
  setKneeAngle(partialPose, 170);
  trackFrames(partialTracker, partialPose, 0, 6);
  setKneeAngle(partialPose, 110);
  trackFrames(partialTracker, partialPose, 300, 10);
  setKneeAngle(partialPose, 170);
  assert.equal(trackFrames(partialTracker, partialPose, 800, 10).validReps, 0);

  const interruptedTracker = createExerciseTracker('Barbell Squat');
  const interruptedPose = makePose();
  setKneeAngle(interruptedPose, 170);
  trackFrames(interruptedTracker, interruptedPose, 0, 6);
  setKneeAngle(interruptedPose, 90);
  trackFrames(interruptedTracker, interruptedPose, 300, 10);
  interruptedPose.forEach((point) => { point.visibility = 0; });
  interruptedTracker(interruptedPose, 800);
  interruptedPose.forEach((point) => { point.visibility = 1; });
  setKneeAngle(interruptedPose, 170);
  assert.equal(trackFrames(interruptedTracker, interruptedPose, 850, 10).validReps, 0);
});

test('uses a fully visible side when the other side has more low-confidence landmarks', () => {
  const tracker = createExerciseTracker('Barbell Biceps Curl');
  const pose = makePose();
  for (const side of ['left', 'right']) {
    setAngle(pose, BODY[`${side}Shoulder`], BODY[`${side}Elbow`], BODY[`${side}Wrist`], 170);
  }
  pose[BODY.leftWrist].visibility = 0;
  for (const joint of [BODY.rightShoulder, BODY.rightElbow, BODY.rightWrist]) {
    pose[joint].visibility = 0.56;
  }
  const initial = trackFrames(tracker, pose, 0, 6);
  assert.equal(initial.status, 'good');
  assert.equal(initial.visibleCount, 3);

  for (const side of ['left', 'right']) {
    setAngle(pose, BODY[`${side}Shoulder`], BODY[`${side}Elbow`], BODY[`${side}Wrist`], 50);
  }
  trackFrames(tracker, pose, 300, 10);
  for (const side of ['left', 'right']) {
    setAngle(pose, BODY[`${side}Shoulder`], BODY[`${side}Elbow`], BODY[`${side}Wrist`], 170);
  }
  const result = trackFrames(tracker, pose, 800, 10);
  assert.equal(result.validReps, 1);
});

test('tracks Romanian deadlifts by hip angle and does not apply push-up form checks to presses', () => {
  const hingeTracker = createExerciseTracker('Romanian Deadlift');
  const hingePose = makePose();
  setHipAngle(hingePose, 170);
  trackFrames(hingeTracker, hingePose, 0, 6);
  setHipAngle(hingePose, 90);
  trackFrames(hingeTracker, hingePose, 300, 10);
  setHipAngle(hingePose, 170);
  assert.equal(trackFrames(hingeTracker, hingePose, 800, 10).validReps, 1);

  const pressTracker = createExerciseTracker('Barbell Bench Press');
  const pressPose = makePose();
  setAngle(pressPose, BODY.leftShoulder, BODY.leftElbow, BODY.leftWrist, 170);
  setAngle(pressPose, BODY.rightShoulder, BODY.rightElbow, BODY.rightWrist, 170);
  setAngle(pressPose, BODY.leftShoulder, BODY.leftHip, BODY.leftAnkle, 90);
  setAngle(pressPose, BODY.rightShoulder, BODY.rightHip, BODY.rightAnkle, 90);
  trackFrames(pressTracker, pressPose, 0, 6);
  setAngle(pressPose, BODY.leftShoulder, BODY.leftElbow, BODY.leftWrist, 80);
  setAngle(pressPose, BODY.rightShoulder, BODY.rightElbow, BODY.rightWrist, 80);
  trackFrames(pressTracker, pressPose, 300, 10);
  setAngle(pressPose, BODY.leftShoulder, BODY.leftElbow, BODY.leftWrist, 170);
  setAngle(pressPose, BODY.rightShoulder, BODY.rightElbow, BODY.rightWrist, 170);
  const result = trackFrames(pressTracker, pressPose, 800, 10);
  assert.equal(result.validReps, 1);
  assert.equal(result.badFormAttempts, 0);
});

test('a timed hold counts once rather than repeatedly during one continuous hold', () => {
  const tracker = createExerciseTracker('Plank');
  const pose = makePose();
  setAngle(pose, BODY.leftShoulder, BODY.leftHip, BODY.leftAnkle, 180);
  setAngle(pose, BODY.rightShoulder, BODY.rightHip, BODY.rightAnkle, 180);

  tracker(pose, 0);
  tracker(pose, 3500);
  const result = tracker(pose, 7000);
  assert.equal(result.validReps, 1);
});
