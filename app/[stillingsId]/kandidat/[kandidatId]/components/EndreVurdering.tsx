'use client';

import { useEndreVurdering } from '../../../../api/presenterte-kandidater-api/kandidat/[kandidatId]/vurdering/useEndreVurdering';
import {
  ArbeidsgiversVurderingDTO,
  Kandidatvurdering,
} from '../../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
import { useUseKandidatliste } from '../../../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/useKandidatliste';
import { KandidatlisteDTO } from '../../../../api/presenterte-kandidater-api/kandidatlister/kandidatlister.typer';
import { visVurdering } from '../KandidatVisning';
import { BodyShort, Button, Radio, RadioGroup } from '@navikt/ds-react';
import { logger } from '@navikt/next-logger';
import { useRef, useState } from 'react';

type Props = {
  kandidatId: string;
  kandidatliste: KandidatlisteDTO;
  vurdering: ArbeidsgiversVurderingDTO;
};

export default function EndreVurdering({
  kandidatId,
  kandidatliste,
  vurdering,
}: Props) {
  const [vurderingValgt, setVurderingValgt] = useState(vurdering);
  const valgtRadio = useRef<HTMLInputElement>(null);

  const endreVurdering = useEndreVurdering(kandidatId);
  const { mutate } = useUseKandidatliste(kandidatliste.stillingId);

  async function handleSubmit() {
    await setVurdering(vurderingValgt);
  }

  const setVurdering = async (nyVurdering: ArbeidsgiversVurderingDTO) => {
    setVurderingValgt(nyVurdering);
    try {
      await endreVurdering.trigger({ arbeidsgiversVurdering: nyVurdering });
    } catch (error) {
      logger.error(error, 'Feil ved endring av vurdering');
      return;
    }
    await mutate();
  };

  // Form actions utløser native reset, som ellers overstyrer radiovalget.
  return (
    <form action={handleSubmit} onReset={(event) => event.preventDefault()}>
      <div className='hidden md:block print:hidden '>
        <RadioGroup
          legend={`Vurdering av kandidat til stilling «${kandidatliste.tittel}»`}
          value={vurderingValgt}
          onChange={(nyVurdering: ArbeidsgiversVurderingDTO) => {
            if (!endreVurdering.isMutating) {
              setVurdering(nyVurdering);
            }
          }}
        >
          {Object.values(Kandidatvurdering).map((valg) => (
            <Radio
              key={valg}
              value={valg}
              ref={valg === vurderingValgt ? valgtRadio : undefined}
            >
              {visVurdering(valg)}
            </Radio>
          ))}
        </RadioGroup>
      </div>
      <RadioGroup
        className='md:hidden print:hidden [&_label]:py-2 [&_button]:mt-4'
        legend={`Vurdering av kandidat til stilling «${kandidatliste.tittel}»`}
        value={vurderingValgt}
        onChange={setVurderingValgt}
      >
        {Object.values(Kandidatvurdering).map((vurdering) => (
          <Radio key={vurdering} value={vurdering}>
            {visVurdering(vurdering)}
          </Radio>
        ))}
        <Button
          loading={endreVurdering.isMutating}
          name='handling'
          value='endre-vurdering'
          type='submit'
          variant='primary'
        >
          Endre vurdering
        </Button>
      </RadioGroup>

      <input type='hidden' name='vurdering' value={vurdering} />
      <input type='hidden' name='handling' value='endre-vurdering' />

      {endreVurdering.error && (
        <>
          <BodyShort aria-live='assertive' className='mt-2 text-red-700'>
            Det skjedde en feil ved endring av vurdering
          </BodyShort>
          <Button
            type='submit'
            className='hidden md:inline-flex mt-4'
            onClick={() => valgtRadio.current?.focus()}
          >
            Prøv igjen
          </Button>
        </>
      )}
    </form>
  );
}
