import type { AstroCookies } from "astro";
import type { AuthData } from "../types";
import safeParseJson from "./safeParseJson";

export default function getToken(
  cookie: any,
  redirect: (path: string) => Response
): AuthData | Response {
  const tokenCookie = cookie;
  const tokenValue: AuthData = tokenCookie
    ? safeParseJson(tokenCookie.value)
    : null;

  if (!tokenValue) {
    console.log("No token value, redirecting...");
    return redirect("/en/login");
  }

  if (!tokenValue) {
    console.log(tokenCookie);
    return redirect("/en/login");
  }

  return tokenValue;
}
