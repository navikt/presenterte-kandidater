'use client';

import {
  KandidatlisteDTO,
  KandidatMedCvDTO,
} from '../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
import { useUseKandidatliste } from '../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/useKandidatliste';
import SWRLaster from '../../../components/SWRLaster';
import KandidatVisning from './KandidatVisning';
import * as React from 'react';

export interface pageProps {
  stillingsId: string;
  kandidatId: string;
}

const KandidatLaster: React.FC<pageProps> = ({ stillingsId, kandidatId }) => {
  const hook = useUseKandidatliste(stillingsId);
  const [slettetVisning, settSlettetVisning] = React.useState<{
    kandidat: KandidatMedCvDTO;
    kandidatliste: KandidatlisteDTO;
  } | null>(null);
  const avbrytRetur = React.useCallback(() => settSlettetVisning(null), []);
  const kandidat = hook.data?.kandidater.find(
    ({ kandidat }) => kandidat.uuid === kandidatId,
  );
  // Behold den monterte modalen etter bekreftet DELETE, frem til returen er ferdig.
  // Eventuell GET-feil ligger fortsatt i SWR og vises på kandidatlisten.
  const visning =
    slettetVisning ??
    (kandidat && hook.data
      ? { kandidat, kandidatliste: hook.data.kandidatliste }
      : null);

  if (visning && (slettetVisning || !hook.error)) {
    return (
      <KandidatVisning
        kandidat={visning.kandidat}
        kandidatliste={visning.kandidatliste}
        påSlettet={() => settSlettetVisning(visning)}
        påReturAvbrutt={avbrytRetur}
      />
    );
  }

  return (
    <SWRLaster hook={hook} visDataUnderOppdatering>
      {() => <div>Fant ikke kandidat</div>}
    </SWRLaster>
  );
};

export default KandidatLaster;
