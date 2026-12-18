import { preconnect } from "react-dom";
import { BOOKING_API_BASE_URL, BOOKING_READ_TIMEOUT_MS, BOOKING_TIME_ZONE, MAX_BOOKING_HORIZON_DAYS } from "@/lib/config";

/**
 * Start the TLS handshake to the booking Worker alongside the document rather
 * than waiting until the client bundle has downloaded, parsed and hydrated.
 */
export function preconnectBookingApi() {
  if (BOOKING_API_BASE_URL) {
    preconnect(new URL(BOOKING_API_BASE_URL).origin, { crossOrigin: "anonymous" });
  }
}

/**
 * Ask for what the booking workspace's first screen needs before React exists:
 *
 * - the lessons on offer, always;
 * - for a stored session, the account, since a signed-in student opens on
 *   their lessons;
 * - otherwise, when the page opens on the booking calendar (`/book/` without
 *   a manage/sign-in/lessons parameter), its free times for the lesson it will
 *   start from. The calendar uses this answer only if it asks for exactly that.
 *
 * Deliberately tiny and deliberately total: if anything throws or a fetch
 * fails, the component simply does what it always did. Each primed fetch gets
 * an empty catch so an offline or aborted read is never reported unhandled.
 */
export function primeBookingScript(options?: { availability?: boolean }) {
  if (!BOOKING_API_BASE_URL) return "";
  const availability = options?.availability !== false;
  return (
    `try{(function(b,z){var h={Accept:"application/json"};` +
    `function prime(url,headers){if(typeof AbortSignal==="undefined"||typeof AbortSignal.timeout!=="function")return null;` +
    `var signal=AbortSignal.timeout(${BOOKING_READ_TIMEOUT_MS}),response=fetch(url,{headers:headers||h,signal:signal});` +
    `response.catch(function(){});return {url:url,response:response,signal:signal}}` +
    `window.__inesLessonTypes=prime(b+"/lesson-types");` +
    `var s="",r="";try{s=localStorage.getItem("ines-student-session")||"";r=localStorage.getItem("ines-returning-student")||""}catch(e){}` +
    `if(s){var m=prime(b+"/me",{Accept:"application/json",Authorization:"Bearer "+s});if(m){m.token=s;window.__inesMe=m}return}` +
    (availability
      ? `var q=new URLSearchParams(location.search);` +
        `if(q.get("view")==="lessons"||["manage","token","emailToken","card","signin"].some(function(k){return q.has(k)}))return;` +
        `var l=q.get("lesson"),t=l==="single"||l==="long"?l:r?"single":"trial";` +
        `var d=new Intl.DateTimeFormat("en-CA",{timeZone:z,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),p=d.split("-");` +
        `var u=b+"/availability?"+new URLSearchParams({lessonType:t,from:d,to:new Date(Date.UTC(+p[0],p[1]-1,+p[2]+${MAX_BOOKING_HORIZON_DAYS})).toISOString().slice(0,10)});` +
        `window.__inesAvailability=prime(u)`
      : "") +
    `})(${JSON.stringify(BOOKING_API_BASE_URL)},${JSON.stringify(BOOKING_TIME_ZONE)})}catch(e){}`
  );
}

/**
 * Ask for the signed-in account during HTML parsing on account-backed routes
 * (`/schedule/`, `/idioms/`) so `/me` arrives in parallel with the JS bundle.
 * Does nothing when no session token is stored.
 */
export const PRIME_ME_SCRIPT = BOOKING_API_BASE_URL
  ? `try{(function(b){` +
    `if(typeof AbortSignal==="undefined"||typeof AbortSignal.timeout!=="function")return;` +
    `var s="";try{s=localStorage.getItem("ines-student-session")||""}catch(e){}` +
    `if(!s)return;` +
    `var signal=AbortSignal.timeout(${BOOKING_READ_TIMEOUT_MS}),url=b+"/me",response=fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+s},signal:signal});` +
    `response.catch(function(){});window.__inesMe={url:url,response:response,signal:signal,token:s}` +
    `})(${JSON.stringify(BOOKING_API_BASE_URL)})}catch(e){}`
  : "";
