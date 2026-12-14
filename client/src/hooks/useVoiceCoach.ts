'use client';

import { useEffect, useRef, useState } from 'react';

export function useVoiceCoach() {
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  const lastCorrectionAt = useRef(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const speak = (text: string, priority = false) => {
    if (mutedRef.current || !('speechSynthesis' in window)) return;
    if (priority) window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.95;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang === 'en-US' || item.lang === 'en-GB');
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  };

  const announceStart = (exerciseName, tip) => speak(`${exerciseName}. ${tip}`, true);
  const announceRep = (rep) => {
    const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
    speak(words[rep] || String(rep));
  };
  const announceCorrection = (message) => {
    const now = Date.now();
    if (now - lastCorrectionAt.current < 4000) return;
    lastCorrectionAt.current = now;
    speak(message, true);
  };

  return { muted, setMuted, announceStart, announceRep, announceCorrection };
}