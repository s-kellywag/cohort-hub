/** Topics a shared link can be filed under (shared by the form, page, and action). Edit freely. */
export const RESOURCE_COURSES = [
  "General",
  "Trips",
  "Careers",
  "Study tips",
  "Tools",
  "Readings",
] as const;

export type ResourceCourse = (typeof RESOURCE_COURSES)[number];
