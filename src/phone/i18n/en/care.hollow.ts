// English strings for Breath Count that only the Hollow shows (the field build leaves this file out:
// src/phone/i18n/hollow.ts): name -> text, where {name} marks a value t() fills in (src/phone/i18n.ts).
export default {
  // The Hollow's scripted fictional count: the only place the WHO-chart classifier runs (D-16).
  anaTitle: "The story: Ana's count",
  anaIntro: "In the fictional Hollow, Ana Reyes counts her two-year-old's breaths. The WHO chart this aid follows runs only on this scripted count, never on a live one.",
  anaTry: "Try Ana's count (fictional)",
  anaInputs: "Ana's child (fictional): {years} years {months} months, cough, no danger signs, {n} breaths counted in 60 s · SIMULATED",
  rate: 'Rate: {n} breaths per minute (fast is {fast} or more at this age) · {label}',
  // The medicine request after Ana's count.
  needReal: "This sends a real \"Medicine\" request for Ana's fictional child, with no count or colour: family phones within a few metres that are listening will show it.",
} satisfies Record<string, string>;
