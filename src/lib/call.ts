/** The languages the voice agent can start a call in. */
export const CALL_LANGUAGES = [
  "Hindi", "English", "Tamil", "Telugu", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati", "Punjabi", "Odia",
] as const;

/** A call ends by itself after this long. It is billed by the minute. */
export const CALL_MINUTES = 4;
