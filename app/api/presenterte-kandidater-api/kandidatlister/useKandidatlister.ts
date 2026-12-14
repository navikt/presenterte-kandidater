/**
 * Endepunkt /useKandidatlister
 */
import { getAPIwithSchema, skalPrøvePåNytt } from '../../fetcher';
import {
  kandidatlisterEndepunkt,
  KandidatlisterSchema,
} from './kandidatlister.typer';
import useSWR from 'swr';

export const useUseKandidatlister = (
  virksomhetsNummer: string | null,
  revaliderVedMount?: boolean,
) => {
  return useSWR(
    virksomhetsNummer ? kandidatlisterEndepunkt(virksomhetsNummer) : null,
    getAPIwithSchema(KandidatlisterSchema),
    {
      shouldRetryOnError: skalPrøvePåNytt,
      dedupingInterval: 0,
      revalidateOnMount: revaliderVedMount,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    },
  );
};
