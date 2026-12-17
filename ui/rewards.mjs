export const attemptPrefix = "sat-tutor:attempt:";
const testPointPrefix = "sat-tutor:test-point:";

// Each scored test question has its own key, so rescoring or opening another tab is idempotent.
export function creditTest(testNumber, detail) {
  detail.forEach((module, m) => module.forEach((correct, i) => {
    if (correct) localStorage.setItem(testPointPrefix + [testNumber,m,i].join("."), "1");
  }));
}
export function totalPoints() {
  let total = 0;
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(testPointPrefix)) total++;
    else if (key.startsWith(attemptPrefix)) {
      try { const attempt=JSON.parse(localStorage.getItem(key)); if (attempt?.correct === true && attempt.source!=="math-mock") total++; } catch {}
    }
  }
  return total;
}
export function feedbackMessage(correct,index) {
  const praise=["Nicely done! You found the right answer.","Good work! Your answer checks out.","You got it! Take that confidence into the next question."];
  const encouragement=["Keep going. Compare your steps with the explanation, then try again.","You can build on this attempt. Look for the first step you would change.","Give it another try. Use the explanation to choose your next step."];
  const messages=correct?praise:encouragement;
  return messages[index%messages.length];
}
