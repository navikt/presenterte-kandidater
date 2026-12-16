import {
  KandidatMedCvDTO,
  Kandidatvurdering,
} from '../../api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
import Kandidatsammendrag from './Kandidatsammendrag';
import { Accordion, Heading } from '@navikt/ds-react';
import * as React from 'react';
import { ReactNode } from 'react';

export interface GruppeMedKandidaterProps {
  vurdering?: Kandidatvurdering;
  icon: ReactNode;
  kandidater: KandidatMedCvDTO[];
  stillingId: string;
}

const GruppeMedKandidater: React.FC<GruppeMedKandidaterProps> = ({
  vurdering,
  icon,
  kandidater,
  stillingId,
}) => {
  const kandidaterMedGittStatus = kandidater.filter(
    (kandidat) => kandidat.kandidat.arbeidsgiversVurdering === vurdering,
  );

  if (kandidaterMedGittStatus.length === 0) {
    return null;
  }

  return (
    <Accordion>
      <Accordion.Item defaultOpen={kandidaterMedGittStatus.length > 0}>
        <h3>
          <Accordion.Header className='kandidatgruppe-knapp'>
            <span className='flex items-center gap-4'>
              <span className='w-6 h-6'>{icon}</span>
              <Heading as='span' size='small'>
                {visVurdering(vurdering)} ({kandidaterMedGittStatus.length})
              </Heading>
            </span>
          </Accordion.Header>
        </h3>
        <Accordion.Content>
          <ul className='list-none p-0 m-0 [overflow-wrap:anywhere]'>
            {kandidaterMedGittStatus.map((kandidat) => (
              <Kandidatsammendrag
                key={kandidat.kandidat.uuid}
                kandidat={kandidat}
                stillingId={stillingId}
              />
            ))}
          </ul>
        </Accordion.Content>
      </Accordion.Item>
    </Accordion>
  );
};

export default GruppeMedKandidater;

export const visVurdering = (vurdering?: Kandidatvurdering) => {
  switch (vurdering) {
    case Kandidatvurdering.TilVurdering:
      return 'Til vurdering';
    case Kandidatvurdering.IkkeAktuell:
      return 'Ikke aktuell';
    case Kandidatvurdering.Aktuell:
      return 'Aktuell';
    case Kandidatvurdering.FåttJobben:
      return 'Fått jobben';
    default:
      return 'Ikke vurdert';
  }
};
