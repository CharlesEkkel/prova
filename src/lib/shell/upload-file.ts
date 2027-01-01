// Shell: sending one file from the browser, with progress, which `fetch` cannot report.
import { Schema } from 'effect';

/** How an upload ended: it worked, or the message to show. */
export type UploadOutcome =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

const isRefusal = Schema.is(Schema.Struct({ problem: Schema.String }));

const problemIn = (answer: string): string | null => {
  try {
    const parsed: unknown = JSON.parse(answer);
    return isRefusal(parsed) ? parsed.problem : null;
  } catch {
    // Not ours: a page or a gateway's error, say.
    return null;
  }
};

/** Posts the file to `address`, reporting progress from 0 to 1. `failedMessage` is for no clear answer. */
export const sendFile = (
  address: string,
  file: File,
  contentType: string,
  onProgress: (fraction: number) => void,
  failedMessage: string,
): Promise<UploadOutcome> =>
  new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open('POST', address);
    request.setRequestHeader('content-type', contentType);
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    });
    request.addEventListener('load', () => {
      resolve(
        // Exactly 201: someone signed out meanwhile is sent to the sign-in page, which answers 200.
        request.status === 201
          ? { ok: true }
          : { ok: false, message: problemIn(request.responseText) ?? failedMessage },
      );
    });
    request.addEventListener('error', () => {
      resolve({ ok: false, message: failedMessage });
    });
    request.send(file);
  });
