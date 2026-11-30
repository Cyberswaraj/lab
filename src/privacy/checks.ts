import type { OsEvent } from "../os/types";
import type { PhoneState } from "../apps/phone/store";

/* Task predicates shared by the Privacy 101 lessons. They check the result, not the click. */

type Data = Record<string, unknown>;

export const custom = (name: string, test: (data: Data) => boolean = () => true) => (e: OsEvent) =>
  e.type === "custom" && e.name === name && test((e.data ?? {}) as Data);

/** The phone's full state after a change (or when the Phone app opens). */
export const phone = (test: (p: PhoneState) => boolean) => custom("phone:state", (d) => test(d as unknown as PhoneState));

/** A page view on a tracked site that AdNet actually saw. */
export const trackedPage = (page: string) => custom("privacy:page", (d) => d.page === page && d.tracked === true);
