'use client';

import { useSlettKandidat } from '../../../../api/presenterte-kandidater-api/kandidat/[kandidatId]/useSlettKandidat';
import { KandidatCvDTO } from '../../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
import { useUseKandidatliste } from '../../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/useKandidatliste';
import { useApplikasjonContext } from '@/app/ApplikasjonsContext';
import { kandidatlisterEndepunkt } from '@/app/api/presenterte-kandidater-api/kandidatlister/kandidatlister.typer';
import { BodyLong, BodyShort, Button, Modal } from '@navikt/ds-react';
import { logger } from '@navikt/next-logger';
import { useRouter } from 'next/navigation';
import { useActionState, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';

type Props = {
  kandidatId: string;
  cv: KandidatCvDTO | null;
  stillingsId: string;
  påSlettet: () => void;
};

export default function Slettemodal({
  cv,
  kandidatId,
  stillingsId,
  påSlettet,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { valgtOrganisasjonsnummer } = useApplikasjonContext();
  const { mutate: oppdaterCache } = useSWRConfig();

  const slettAction = useSlettKandidat(kandidatId);

  const { mutate } = useUseKandidatliste(stillingsId);
  const [, slettKandidat, sletter] = useActionState(handleSubmit, undefined);
  const [returnerer, settReturnerer] = useState(false);
  const venter = sletter || returnerer;

  async function handleSubmit() {
    try {
      await slettAction.trigger();
    } catch (error) {
      logger.error(error, 'Feil ved sletting av kandidat');
      return;
    }

    settReturnerer(true);
    påSlettet();

    if (valgtOrganisasjonsnummer) {
      await oppdaterCache(
        kandidatlisterEndepunkt(valgtOrganisasjonsnummer),
        undefined,
      );
    }
    await mutate();
    const query = new URLSearchParams();
    if (valgtOrganisasjonsnummer) {
      query.set('virksomhet', valgtOrganisasjonsnummer);
    }
    router.push(`/${stillingsId}?${query}#kandidatliste`);
  }

  return (
    <>
      <Button
        onClick={() => ref.current?.showModal()}
        variant='secondary'
        className='print:hidden'
      >
        Slett kandidat
      </Button>
      <Modal
        ref={ref}
        header={{
          heading: ` Slett kandidat ${
            cv ? ` ${cv.fornavn} ${cv.etternavn}` : ''
          }`,
          closeButton: !venter,
        }}
        onBeforeClose={() => !venter}
        onCancel={(event) => {
          if (venter) {
            event.preventDefault();
          }
        }}
        className='p-6 w-[32rem]'
      >
        <Modal.Body>
          <BodyLong>Du kan ikke angre på dette.</BodyLong>

          <form
            action={slettKandidat}
            className='flex justify-end items-center gap-4'
          >
            <Button
              variant='tertiary'
              disabled={venter}
              onClick={() => ref.current?.close()}
              type='button'
            >
              Avbryt
            </Button>
            <Button
              loading={venter}
              type='submit'
              name='handling'
              value='slett'
              variant='primary'
            >
              Slett
            </Button>
          </form>

          {returnerer && (
            <BodyShort role='status'>
              Kandidaten er slettet. Går tilbake til kandidatlisten.
            </BodyShort>
          )}
          {slettAction.error && (
            <BodyShort
              aria-live='assertive'
              className='text-right mt-2 text-red-700'
            >
              Det skjedde en feil ved sletting av kandidat
            </BodyShort>
          )}
        </Modal.Body>
      </Modal>
    </>
  );
}
