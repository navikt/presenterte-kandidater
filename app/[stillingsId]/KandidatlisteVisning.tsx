'use client';

import { useApplikasjonContext } from '../ApplikasjonsContext';
import { Kandidatvurdering } from '../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
import { useUseKandidatliste } from '../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/useKandidatliste';
import SWRLaster from '../components/SWRLaster';
import Tilbakelenke from '../components/TilbakeLenke';
import { hentMiljø, Miljø } from '../util/miljø';
import GruppeMedKandidater from './components/GruppeMedKandidater';
import Vurderingsikon from './components/Vurderingsikon';
import { ExternalLinkIcon, XMarkIcon } from '@navikt/aksel-icons';
import {
  BodyLong,
  Box,
  Heading,
  Link as NavLink,
  Skeleton,
} from '@navikt/ds-react';
import * as React from 'react';

export interface KandidatlisteVisningProps {
  stillingsId: string;
}

const visStillingUrl =
  hentMiljø() === Miljø.DevGcp
    ? 'https://vis-stilling.intern.dev.nav.no/arbeid/stilling'
    : 'https://www.nav.no/arbeid/stilling';

const KandidatlisteVisning: React.FC<KandidatlisteVisningProps> = ({
  stillingsId,
}) => {
  const { valgtOrganisasjonsnummer } = useApplikasjonContext();
  const hook = useUseKandidatliste(stillingsId);
  const fokuserOverskrift = React.useCallback(
    (overskrift: HTMLHeadingElement | null) => {
      if (window.location.hash === '#kandidatliste') {
        overskrift?.focus();
      }
    },
    [],
  );

  return (
    <SWRLaster
      hook={hook}
      skeleton={
        <div className='p-4'>
          <Skeleton variant='text' width='12rem' className='mb-4' />
          <Box
            padding='space-16'
            borderWidth='1'
            borderRadius='2'
            className='-mx-4 flex flex-col gap-6 md:m-0 md:p-10 bg-white'
          >
            <Skeleton variant='text' width='70%' height='2rem' />
            <Skeleton variant='text' width='6rem' />
            {[1, 2, 3].map((gruppe) => (
              <div key={gruppe} className='flex flex-col gap-4'>
                <Skeleton variant='text' width='30%' height='1.5rem' />
                <Skeleton variant='rounded' height='5rem' />
              </div>
            ))}
          </Box>
        </div>
      }
    >
      {(data) => {
        const { kandidatliste, kandidater } = data;
        const { tittel, stillingId } = kandidatliste;
        return (
          <div className='p-4'>
            <Tilbakelenke href={`/?virksomhet=${valgtOrganisasjonsnummer}`}>
              Alle rekrutteringsprosesser
            </Tilbakelenke>
            <Box
              padding='space-16'
              borderWidth='1'
              borderRadius='2'
              className='-mx-4 flex flex-col gap-6 md:m-0 md:p-10 bg-white'
            >
              <Heading
                id='kandidatliste'
                tabIndex={-1}
                ref={fokuserOverskrift}
                aria-label={`Kandidater til stilling «${tittel}»`}
                level='2'
                size='medium'
              >
                {tittel}
              </Heading>

              {data.kandidatliste.slettet ? (
                <div>Stillingen er slettet og kan ikke vises.</div>
              ) : (
                <div>
                  <NavLink
                    className='self-start'
                    href={`${visStillingUrl}/${stillingId}`}
                    target='__blank'
                  >
                    Se stilling
                    <ExternalLinkIcon aria-hidden />
                  </NavLink>

                  {kandidater.length === 0 ? (
                    <BodyLong>
                      Det er foreløpig ingen kandidater i denne kandidatlisten.
                    </BodyLong>
                  ) : (
                    <>
                      <GruppeMedKandidater
                        vurdering={Kandidatvurdering.TilVurdering}
                        icon={
                          <Vurderingsikon
                            vurdering={Kandidatvurdering.TilVurdering}
                          />
                        }
                        kandidater={kandidater}
                        stillingId={stillingId}
                      />

                      <GruppeMedKandidater
                        vurdering={Kandidatvurdering.Aktuell}
                        icon={
                          <Vurderingsikon
                            vurdering={Kandidatvurdering.Aktuell}
                          />
                        }
                        kandidater={kandidater}
                        stillingId={stillingId}
                      />

                      <GruppeMedKandidater
                        vurdering={Kandidatvurdering.FåttJobben}
                        icon={
                          <Vurderingsikon
                            vurdering={Kandidatvurdering.FåttJobben}
                          />
                        }
                        kandidater={kandidater}
                        stillingId={stillingId}
                      />

                      <GruppeMedKandidater
                        vurdering={Kandidatvurdering.IkkeAktuell}
                        icon={
                          <Vurderingsikon
                            vurdering={Kandidatvurdering.IkkeAktuell}
                          />
                        }
                        kandidater={kandidater}
                        stillingId={stillingId}
                      />

                      <GruppeMedKandidater
                        icon={<XMarkIcon />}
                        kandidater={kandidater}
                        stillingId={stillingId}
                      />
                    </>
                  )}
                </div>
              )}
            </Box>
          </div>
        );
      }}
    </SWRLaster>
  );
};

export default KandidatlisteVisning;
