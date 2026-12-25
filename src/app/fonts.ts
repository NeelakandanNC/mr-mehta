import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Gujarati,
  Anek_Gurmukhi,
  Anek_Kannada,
  Anek_Latin,
  Anek_Malayalam,
  Anek_Odia,
  Anek_Tamil,
  Anek_Telugu,
} from "next/font/google";

/**
 * Anek is one family drawn across Indian scripts, so a Tamil or Hindi reply
 * matches the English around it. Only Latin is preloaded; the browser fetches
 * the others when their characters appear.
 */
const latin = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--anek-latin" });
const devanagari = Anek_Devanagari({ subsets: ["devanagari"], preload: false, variable: "--anek-deva" });
const tamil = Anek_Tamil({ subsets: ["tamil"], preload: false, variable: "--anek-taml" });
const telugu = Anek_Telugu({ subsets: ["telugu"], preload: false, variable: "--anek-telu" });
const kannada = Anek_Kannada({ subsets: ["kannada"], preload: false, variable: "--anek-knda" });
const malayalam = Anek_Malayalam({ subsets: ["malayalam"], preload: false, variable: "--anek-mlym" });
const bangla = Anek_Bangla({ subsets: ["bengali"], preload: false, variable: "--anek-beng" });
const gujarati = Anek_Gujarati({ subsets: ["gujarati"], preload: false, variable: "--anek-gujr" });
const gurmukhi = Anek_Gurmukhi({ subsets: ["gurmukhi"], preload: false, variable: "--anek-guru" });
const odia = Anek_Odia({ subsets: ["oriya"], preload: false, variable: "--anek-orya" });

export const fontVariables = [
  latin, devanagari, tamil, telugu, kannada, malayalam, bangla, gujarati, gurmukhi, odia,
]
  .map((font) => font.variable)
  .join(" ");
