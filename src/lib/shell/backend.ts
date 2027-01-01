// Shell: the services every request's Effects use. `Backend` is the choir's rules and data and
// `StoredFiles` its audio and PDFs, both as whoever holds the request's session, so nothing here or
// above decides who may do what. The hook builds them once for each request; see hooks.server.ts.
import { Context, Effect, Layer } from 'effect';
import {
  backendClient,
  type BackendClient,
  type BackendRpc,
  type InputArguments,
  type MethodInput,
  type MethodName,
  type MethodOutput,
} from '../../backend/client';
import type { Refusal } from '../../backend/refusals';

export class Backend extends Context.Service<Backend, Pick<BackendClient, 'call'>>()(
  'prova/Backend',
) {}

export class StoredFiles extends Context.Service<
  StoredFiles,
  Pick<BackendClient, 'upload' | 'openFile'>
>()('prova/StoredFiles') {}

export type Services = Backend | StoredFiles;

/** The services as the Singer holding this session, or as no one. */
export const servicesFor = (rpc: BackendRpc, token: string | null): Layer.Layer<Services> => {
  const client = backendClient(rpc, token);
  return Layer.merge(Layer.succeed(Backend, client), Layer.succeed(StoredFiles, client));
};

/** Calls one of the backend's methods. */
export const ask = <Name extends MethodName>(
  name: Name,
  ...input: InputArguments<MethodInput<Name>>
): Effect.Effect<MethodOutput<Name>, Refusal, Backend> =>
  Effect.flatMap(Backend, ({ call }) => call(name, ...input));
