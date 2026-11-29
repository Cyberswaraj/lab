/** Courses in the lessons sidebar, in order. Lessons name theirs with `course`; none = the first. */
export const courses = [
  { id: "crypto-101", title: "Cryptography 101" },
  { id: "nostr-101", title: "Nostr 101" },
  { id: "foss-101", title: "FOSS 101" },
] as const;

export const courseOf = (lesson: { course?: string }) => lesson.course ?? courses[0].id;
export const courseIndex = (lesson: { course?: string }) =>
  Math.max(0, courses.findIndex((c) => c.id === courseOf(lesson)));
export const courseTitle = (lesson: { course?: string }) => courses[courseIndex(lesson)].title;
