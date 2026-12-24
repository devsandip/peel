import { createAppleNativeFetch } from "../../apps/web/src/apple-native-fetch";
type Call = NonNullable<Parameters<typeof createAppleNativeFetch>[0]>;
async function run() {
  const commands: string[] = [];
  const text = "synthetic café\nline",
    url = "https://api.synthetic.invalid/v1/library-context";
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const call = async (command: string) => {
    commands.push(command);
    return command === "native_cloud_finish_http"
      ? {
          url,
          status: 200,
          contentType: "application/json",
          contentLength: null,
          bodyBase64: encoded,
        }
      : undefined;
  };
  const response = await createAppleNativeFetch(call as Call)(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer synthetic.payload.signature",
    },
    credentials: "omit",
    mode: "cors",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
  return {
    url: response.url,
    status: response.status,
    redirected: response.redirected,
    text: await response.text(),
    commands,
  };
}
declare global {
  interface Window {
    nativeHTTPFixture: { run: typeof run };
  }
}
window.nativeHTTPFixture = { run };
