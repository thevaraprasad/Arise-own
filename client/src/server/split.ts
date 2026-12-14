const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };

function calcNutrition({ weight_kg, height_cm, age, sex, activity_level, goal }) {
  const bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + (sex === 'male' ? 5 : -161);
  const tdee = Math.round(bmr * ACTIVITY[activity_level]);
  const calorie_target = tdee + (goal === 'cut' ? -500 : goal === 'bulk' ? 300 : 0);
  const protein_g = Math.round(weight_kg * 2);
  const fat_g = Math.round((calorie_target * 0.25) / 9);
  const carbs_g = Math.round((calorie_target - protein_g * 4 - fat_g * 9) / 4);
  return { tdee, calorie_target, protein_g, fat_g, carbs_g };
}

function recommendSplit(days, exp) {
  const PPL = ['push', 'pull', 'legs'];
  let plan, warning = null;
  if (days <= 2) plan = ['full_body', 'full_body'];
  else if (days === 3) plan = exp === 'beginner' ? ['full_body', 'full_body', 'full_body'] : PPL;
  else if (days === 4) plan = exp === 'advanced' ? [...PPL, 'upper'] : ['upper', 'lower', 'upper', 'lower'];
  else if (days === 5) {
    if (exp === 'beginner') plan = ['upper', 'lower', 'full_body', 'upper', 'lower'];
    else if (exp === 'intermediate') plan = [...PPL, 'upper', 'lower'];
    else plan = [...PPL, 'push', 'pull'];
  } else {
    if (exp === 'beginner') {
      plan = ['upper', 'lower', 'upper', 'lower'];
      warning = 'Beginners recover better with 4 days. Split adjusted.';
    } else plan = [...PPL, ...PPL];
  }
  return { plan, warning };
}

// Placement at signup uses only two facts:
// history: 0 never, 1 under 6 months, 2 six months to 3 years, 3 over 3 years
// recent:  0 none, 1 one or two sessions/week, 2 three or four, 3 five or more
// Advanced is never given at signup. It is earned through calibration.
function placeRank(history, recent) {
  if (history <= 1) return 'beginner';
  return recent >= 2 ? 'intermediate' : 'beginner';
}

// Simple daily routine question replaces the 5-level activity dropdown.
// (Everyone here trains, so the base level starts at light.)
function activityFromRoutine(routine) {
  return { sitting: 'light', standing: 'moderate', physical: 'active' }[routine] || 'light';
}

export { calcNutrition, recommendSplit, placeRank, activityFromRoutine };