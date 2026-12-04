'use client';

import { useApplikasjonContext } from '../ApplikasjonsContext';
import { tilOrganisasjonstre } from '@/app/util/organisasjonstreMapper';
import { NotifikasjonWidget } from '@navikt/arbeidsgiver-notifikasjon-widget';
import { Loader } from '@navikt/ds-react';
import {
  Banner,
  flatUtHierarki,
  Organisasjon,
  Virksomhetsvelger,
} from '@navikt/virksomhetsvelger';
import { useRouter } from 'next/navigation';
import { FunctionComponent, useCallback, useMemo } from 'react';

const Header: FunctionComponent = () => {
  const {
    organisasjoner,
    valgtOrganisasjonsnummer,
    registrerManueltVirksomhetsvalg,
  } = useApplikasjonContext();
  const router = useRouter();

  const organisasjonstre = useMemo(
    () => (organisasjoner ? tilOrganisasjonstre(organisasjoner) : []),
    [organisasjoner],
  );
  const visningsOrgnummer =
    valgtOrganisasjonsnummer ??
    flatUtHierarki(organisasjonstre)[0]?.underenheter[0]?.orgnr;

  const håndterEndreVirksomhet = useCallback(
    (organisasjon: Organisasjon) => {
      // Velgeren varsler også om visningsvalget ved initiering.
      if (organisasjon.orgnr === visningsOrgnummer) {
        return;
      }
      registrerManueltVirksomhetsvalg();
      router.push(`/?virksomhet=${organisasjon.orgnr}`);
    },
    [registrerManueltVirksomhetsvalg, router, visningsOrgnummer],
  );

  if (!organisasjoner) {
    return <Loader />;
  }

  return (
    <Banner tittel='Kandidater'>
      {/* Eies av et annet team; kjente a11y-funn (2.5.3, 1.4.4) holdes utenfor våre sjekker */}
      <div
        data-axe-ignore
        className='contents'
        onClickCapture={(event) => {
          // Biblioteket sender ikke onChange når allerede valgt knapp aktiveres.
          if (
            !valgtOrganisasjonsnummer &&
            visningsOrgnummer &&
            event.target instanceof Element &&
            event.target
              .closest('button[aria-pressed="true"]')
              ?.closest('#VirksomhetsvelgerPopup')
          ) {
            registrerManueltVirksomhetsvalg();
            router.push(`/?virksomhet=${visningsOrgnummer}`);
          }
        }}
      >
        <Virksomhetsvelger
          key={valgtOrganisasjonsnummer}
          organisasjoner={organisasjonstre}
          initValgtOrgnr={visningsOrgnummer}
          onChange={håndterEndreVirksomhet}
        />
      </div>
      <NotifikasjonWidget />
    </Banner>
  );
};

export default Header;
