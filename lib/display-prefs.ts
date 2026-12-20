/** Display preferences kept on this device. The scripts run in <head> (app/layout.tsx), before the first paint. */

export const TEXT_SIZE_KEY = "nora-text-size";
export const FONT_KEY = "nora-font";

/** Font style ids besides "default" (see components/ui/FontPicker.tsx). */
export const FONT_IDS = ["rounded", "serif", "readable", "system"] as const;

export const APPLY_TEXT_SIZE_SCRIPT = `try{var s=localStorage.getItem("${TEXT_SIZE_KEY}");if(s==="112.5%"||s==="125%")document.documentElement.style.fontSize=s}catch(e){}`;

export const APPLY_FONT_SCRIPT = `try{var f=localStorage.getItem("${FONT_KEY}");if(${JSON.stringify(FONT_IDS)}.indexOf(f)>-1)document.documentElement.setAttribute("data-font",f)}catch(e){}`;
