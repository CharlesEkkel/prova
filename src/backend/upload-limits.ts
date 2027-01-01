// How big an upload may be in this deployment. The screens ask the backend for the same limits.
import { Context } from 'effect';
import {
  defaultScoreUploadLimitMiB,
  defaultUploadLimitMiB,
  uploadLimitFrom,
} from '../lib/core/upload-rules';

export class UploadLimits extends Context.Service<
  UploadLimits,
  { readonly trackMiB: number; readonly scoreMiB: number }
>()('prova/UploadLimits') {}

/** The limits from the deployment's settings: the default for one that is missing or not a whole number. */
export const uploadLimitsFrom = (settings: {
  readonly track?: string | undefined;
  readonly score?: string | undefined;
}): typeof UploadLimits.Service => ({
  trackMiB: uploadLimitFrom(settings.track, defaultUploadLimitMiB),
  scoreMiB: uploadLimitFrom(settings.score, defaultScoreUploadLimitMiB),
});
