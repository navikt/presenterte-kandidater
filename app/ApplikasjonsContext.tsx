'use client';

import { useHentSamtykke } from './api/presenterte-kandidater-api/hentsamtykke/useHentSamtykke';
import { useUseKandidatlister } from './api/presenterte-kandidater-api/kandidatlister/useKandidatlister';
import {
  OrganisasjonerDTO,
  useUseOrganisasjoner,
} from './api/presenterte-kandidater-api/organisasjoner/useOrganisasjoner';
import SWRLaster from './components/SWRLaster';
import Samtykke from './samtykke/page';
import { getBasePath } from './util/miljø';
import { Loader } from '@navikt/ds-react';
import { configureLogger } from '@navikt/next-logger';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import * as React from 'react';

configureLogger({ basePath: getBasePath() });

interface IApplikasjonsContext {
  organisasjoner?: OrganisasjonerDTO;
  valgtOrganisasjonsnummer: string | null;
  settValgtOrganisasjonsnummer: (orgnr: string) => void;
  registrerManueltVirksomhetsvalg: () => void;
  velgStandardOrganisasjon: (orgnr: string) => void;
}
export const ApplikasjonsContext = React.createContext<
  IApplikasjonsContext | undefined
>(undefined);

export interface ApplikasjonsContextProps {
  children?: React.ReactNode | undefined;
}

function StandardOrganisasjon({
  organisasjoner,
  velg,
  indeks = 0,
}: {
  organisasjoner: OrganisasjonerDTO;
  velg: (orgnr: string) => void;
  indeks?: number;
}) {
  const orgnr = organisasjoner[indeks].OrganizationNumber;
  const hook = useUseKandidatlister(orgnr, false);
  const { mutate } = hook;
  const oppslag = React.useRef<{
    orgnr: string;
    ferdig: ReturnType<typeof mutate>;
  } | null>(null);
  const [avklartOrgnummer, settAvklartOrgnummer] = React.useState<
    string | null
  >(null);
  const harHentet = avklartOrgnummer === orgnr;
  const harAktivProsess = hook.data?.some(
    ({ kandidatliste }) => kandidatliste.status === 'ÅPEN',
  );
  const erSiste = indeks === organisasjoner.length - 1;

  React.useEffect(() => {
    let aktiv = true;
    // Cache kan være tilgjengelig før SWRs mount-revalidering starter.
    if (oppslag.current?.orgnr !== orgnr) {
      oppslag.current = { orgnr, ferdig: mutate() };
    }
    void oppslag.current.ferdig.then(() => {
      if (aktiv) {
        settAvklartOrgnummer(orgnr);
      }
    });
    return () => {
      aktiv = false;
    };
  }, [mutate, orgnr]);

  React.useEffect(() => {
    if (!harHentet || hook.isValidating || !hook.data || hook.error) {
      return;
    }
    if (harAktivProsess) {
      velg(orgnr);
    } else if (erSiste) {
      velg(organisasjoner[0].OrganizationNumber);
    }
  }, [
    harHentet,
    hook.isValidating,
    hook.data,
    hook.error,
    harAktivProsess,
    erSiste,
    organisasjoner,
    orgnr,
    velg,
  ]);

  if (!harHentet) {
    return <Loader />;
  }

  return (
    <SWRLaster hook={hook}>
      {() =>
        harAktivProsess || erSiste ? (
          <Loader />
        ) : (
          <StandardOrganisasjon
            organisasjoner={organisasjoner}
            velg={velg}
            indeks={indeks + 1}
          />
        )
      }
    </SWRLaster>
  );
}

export const ApplikasjonsContextProvider: React.FC<
  ApplikasjonsContextProps
> = ({ children }) => {
  const organisasjoner = useUseOrganisasjoner();
  const { data, isLoading } = organisasjoner;
  const samtykke = useHentSamtykke();

  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const orgnummer = searchParams.get('virksomhet');
  const manueltVirksomhetsvalg = React.useRef(false);

  React.useLayoutEffect(() => {
    // Sperren gjelder frem til navigasjonen committes, ikke senere auto-søk.
    manueltVirksomhetsvalg.current = false;
  }, [pathname, searchParams]);

  const registrerManueltVirksomhetsvalg = React.useCallback(() => {
    // Også effekter fra siste render må se valget før router.push er ferdig.
    manueltVirksomhetsvalg.current = true;
  }, []);

  const oppdaterOrgnummer = React.useCallback(
    (nyttOrgnummer: string, erstattHistorikk = false) => {
      if (nyttOrgnummer === orgnummer) {
        return;
      }
      const query = new URLSearchParams(searchParams);
      query.set('virksomhet', nyttOrgnummer);
      if (erstattHistorikk) {
        router.replace(`?${query}`);
      } else {
        router.push(`?${query}`);
      }
    },
    [orgnummer, router, searchParams],
  );
  const velgStandardOrganisasjon = React.useCallback(
    (orgnr: string) => {
      if (!manueltVirksomhetsvalg.current) {
        oppdaterOrgnummer(orgnr, true);
      }
    },
    [oppdaterOrgnummer],
  );

  const contextVerdi = React.useMemo(
    () => ({
      organisasjoner: data,
      valgtOrganisasjonsnummer: orgnummer,
      settValgtOrganisasjonsnummer: oppdaterOrgnummer,
      registrerManueltVirksomhetsvalg,
      velgStandardOrganisasjon,
    }),
    [
      data,
      orgnummer,
      oppdaterOrgnummer,
      registrerManueltVirksomhetsvalg,
      velgStandardOrganisasjon,
    ],
  );

  if (isLoading || samtykke.isLoading) {
    return (
      <div className='flex justify-center'>
        <Loader />
      </div>
    );
  }

  return (
    <SWRLaster hook={organisasjoner}>
      {() => (
        <SWRLaster hook={samtykke}>
          {({ harSamtykket }) => (
            <ApplikasjonsContext.Provider value={contextVerdi}>
              {harSamtykket ? children : <Samtykke />}
            </ApplikasjonsContext.Provider>
          )}
        </SWRLaster>
      )}
    </SWRLaster>
  );
};

export const useApplikasjonContext = () => {
  const context = React.useContext(ApplikasjonsContext);
  if (context === undefined) {
    throw new Error(
      'useApplikasjonContext må være i scope: ApplikasjonsContextProvider',
    );
  }
  return context;
};

export function ApplikasjonsInnhold({ children }: ApplikasjonsContextProps) {
  const { organisasjoner, valgtOrganisasjonsnummer, velgStandardOrganisasjon } =
    useApplikasjonContext();
  const underenheter = React.useMemo(
    () =>
      organisasjoner?.filter(
        (organisasjon) => !!organisasjon.ParentOrganizationNumber,
      ) ?? [],
    [organisasjoner],
  );

  return !valgtOrganisasjonsnummer && underenheter.length > 0 ? (
    <StandardOrganisasjon
      organisasjoner={underenheter}
      velg={velgStandardOrganisasjon}
    />
  ) : (
    children
  );
}
