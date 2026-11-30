/** Courses in the Lessons app, in order. Lessons name theirs with `course`; none = Cryptography 101. */
export const courses = [
  { id: "privacy-101", title: "Privacy 101" },
  { id: "crypto-101", title: "Cryptography 101" },
  { id: "nostr-101", title: "Nostr 101" },
  { id: "foss-101", title: "FOSS 101" },
  { id: "bitcoin-101", title: "Bitcoin 101" },
  { id: "tor-101", title: "Tor & Web Privacy" },
  { id: "mesh-101", title: "Mesh & Off-grid Messaging" },
] as const;

export const courseOf = (lesson: { course?: string }) => lesson.course ?? "crypto-101";
export const courseIndex = (lesson: { course?: string }) =>
  Math.max(0, courses.findIndex((c) => c.id === courseOf(lesson)));
export const courseTitle = (lesson: { course?: string }) => courses[courseIndex(lesson)].title;
