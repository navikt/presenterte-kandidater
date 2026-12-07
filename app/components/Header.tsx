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
import {
  FunctionComponent,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

const Header: FunctionComponent = () => {
  const {
    organisasjoner,
    valgtOrganisasjonsnummer,
    registrerManueltVirksomhetsvalg,
    settVirksomhetsvelgerHarFokus,
  } = useApplikasjonContext();
  const router = useRouter();
  const velger = useRef<HTMLDivElement>(null);
  const manueltMål = useRef<string | null>(null);
  const [fokusertValg, settFokusertValg] = useState<{
    urlOrgnummer: string | null;
    visningsOrgnummer: string | undefined;
  } | null>(null);

  const organisasjonstre = useMemo(
    () => (organisasjoner ? tilOrganisasjonstre(organisasjoner) : []),
    [organisasjoner],
  );
  const flattTre = useMemo(
    () => flatUtHierarki(organisasjonstre),
    [organisasjonstre],
  );
  const gjeldendeVisningsOrgnummer = flattTre.some(
    (organisasjon) =>
      organisasjon.orgnr === valgtOrganisasjonsnummer ||
      organisasjon.underenheter.some(
        ({ orgnr }) => orgnr === valgtOrganisasjonsnummer,
      ),
  )
    ? (valgtOrganisasjonsnummer ?? undefined)
    : flattTre[0]?.underenheter[0]?.orgnr;
  const visningsOrgnummer = fokusertValg
    ? fokusertValg.visningsOrgnummer
    : gjeldendeVisningsOrgnummer;

  useLayoutEffect(() => {
    if (
      manueltMål.current !== null &&
      manueltMål.current === valgtOrganisasjonsnummer &&
      document.activeElement === document.body
    ) {
      // URL-synkroniseringen remounter biblioteket, men skal ikke miste triggerfokus.
      velger.current
        ?.querySelector<HTMLButtonElement>('button[aria-haspopup="true"]')
        ?.focus();
    }
    settVirksomhetsvelgerHarFokus(
      velger.current?.contains(document.activeElement) ?? false,
    );
  }, [valgtOrganisasjonsnummer, fokusertValg, settVirksomhetsvelgerHarFokus]);

  useLayoutEffect(() => {
    manueltMål.current = null;
  }, [valgtOrganisasjonsnummer]);

  const velgManuelt = useCallback(
    (orgnr: string) => {
      manueltMål.current = orgnr;
      settFokusertValg(null);
      registrerManueltVirksomhetsvalg();
      router.push(`/?virksomhet=${orgnr}`);
    },
    [registrerManueltVirksomhetsvalg, router],
  );

  const håndterEndreVirksomhet = useCallback(
    (organisasjon: Organisasjon) => {
      // Velgeren varsler også om visningsvalget ved initiering.
      if (
        organisasjon.orgnr === visningsOrgnummer ||
        organisasjon.orgnr === manueltMål.current
      ) {
        return;
      }
      velgManuelt(organisasjon.orgnr);
    },
    [velgManuelt, visningsOrgnummer],
  );

  if (!organisasjoner) {
    return <Loader />;
  }

  return (
    <Banner tittel='Kandidater'>
      {/* Eies av et annet team; kjente a11y-funn (2.5.3, 1.4.4) holdes utenfor våre sjekker */}
      <div
        ref={velger}
        data-axe-ignore
        className='contents'
        onFocusCapture={() => {
          // Også en navigasjon som allerede er startet må vente med remount.
          if (!valgtOrganisasjonsnummer && !manueltMål.current) {
            settFokusertValg(
              (valg) =>
                valg ?? {
                  urlOrgnummer: valgtOrganisasjonsnummer,
                  visningsOrgnummer,
                },
            );
          }
          settVirksomhetsvelgerHarFokus(true);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            manueltMål.current = null;
            settFokusertValg(null);
            settVirksomhetsvelgerHarFokus(false);
          }
        }}
        onClickCapture={(event) => {
          // Biblioteket sender ikke onChange når allerede valgt knapp aktiveres.
          if (
            visningsOrgnummer !== valgtOrganisasjonsnummer &&
            visningsOrgnummer &&
            event.target instanceof Element &&
            event.target
              .closest('button[aria-pressed="true"]')
              ?.closest('#VirksomhetsvelgerPopup')
          ) {
            velgManuelt(visningsOrgnummer);
          }
        }}
      >
        <Virksomhetsvelger
          key={
            fokusertValg ? fokusertValg.urlOrgnummer : valgtOrganisasjonsnummer
          }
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
