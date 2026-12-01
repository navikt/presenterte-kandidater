'use client';

import { useApplikasjonContext } from '../ApplikasjonsContext';
import { useHentSamtykke } from '../api/presenterte-kandidater-api/hentsamtykke/useHentSamtykke';
import { useGiSamtykke } from '../api/presenterte-kandidater-api/samtykke/useGiSamtykke';
import SWRLaster from '../components/SWRLaster';
import Tilbakelenke from '../components/TilbakeLenke';
import { fullSidetittel, VILKÅR } from '../util/sidetittel';
import {
  BodyLong,
  BodyShort,
  Box,
  Button,
  Checkbox,
  CheckboxGroup,
  Heading,
  Link as NavLink,
} from '@navikt/ds-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

// ApplikasjonsContext viser skjemaet på URL-en brukeren åpnet når samtykke
// mangler, så tittelen settes her og ikke bare i metadata for /samtykke.
function useVilkårstittel() {
  useEffect(() => {
    const forrigeTittel = document.title;
    const vilkårstittel = fullSidetittel(VILKÅR);
    document.title = vilkårstittel;
    return () => {
      // Har Next allerede satt tittelen til en ny side, skal den stå.
      if (document.title === vilkårstittel) {
        document.title = forrigeTittel;
      }
    };
  }, []);
}

export default function Samtykke() {
  const router = useRouter();
  useVilkårstittel();

  const { valgtOrganisasjonsnummer } = useApplikasjonContext();

  const [feltfeil, setFeltfeil] = useState<string>();
  const [lagrefeil, setLagrefeil] = useState<string>();

  const hentSamtykke = useHentSamtykke();
  const giSamtykke = useGiSamtykke();
  async function handleSubmit(formData: FormData) {
    const harGodkjent = formData.get('samtykke') === 'true';
    if (!harGodkjent) {
      setFeltfeil('Du må huke av for å godta vilkårene.');
      return;
    }
    setFeltfeil(undefined);
    setLagrefeil(undefined);

    giSamtykke
      .trigger()
      .then(() => {
        hentSamtykke.mutate().then(() => {
          router.push(
            valgtOrganisasjonsnummer
              ? `/?virksomhet=${valgtOrganisasjonsnummer}`
              : '/',
          );
        });
      })
      .catch(() => {
        setLagrefeil('Klarte ikke å lagre samtykke. Prøv igjen.');
      });
  }

  return (
    <SWRLaster hook={hentSamtykke}>
      {({ harSamtykket }) => (
        <div className='p-4 md:p-4'>
          {harSamtykket && (
            <Tilbakelenke href={`/?virksomhet=${valgtOrganisasjonsnummer}`}>
              Tilbake
            </Tilbakelenke>
          )}
          <Box
            padding='space-16'
            borderWidth='1'
            borderRadius='2'
            className='flex flex-col gap-4 -mx-4 leading-8 md:m-0 md:p-10 bg-white'
          >
            <div className='flex flex-col mb-4 md:items-center'>
              <Heading level='2' size='large'>
                Vilkår for å motta CV-er fra Nav
              </Heading>
            </div>

            <Heading level='3' size='medium'>
              Hvem kan bruke tjenesten
            </Heading>
            <BodyLong>
              Arbeidsgiver gir tilganger til sine ansatte i Altinn. Hvis flere
              ansatte har fått tilgang til å motta CV-er fra Nav, kan de se og
              utføre det samme. De kan også endre det som andre har utført. En
              presisering er at det eneste arbeidsgiver kan utføre i tillegg til
              å se de mottatte CV-er, er å legge på status om en CV er aktuell
              eller ikke samt mulighet for å slette CV-er når det ikke lenger er
              behov for dem. Arbeidsgiver har ansvar for at kun ansatte med
              behov har tilgang til CV-ene, og CV-ene skal ikke deles videre til
              personer uten behov.
            </BodyLong>
            <Heading level='3' size='medium'>
              Bruk av opplysninger i CV-er
            </Heading>
            <BodyLong>
              Du kan kun bruke opplysninger i CV-er hvis målet er å bemanne,
              rekruttere eller oppfordre personer til å søke på stillinger.
            </BodyLong>
            <BodyLong>
              Det er ikke tillatt å bruke CV-er til andre formål, slik som å:
            </BodyLong>
            <ul className={'list-disc list-inside'}>
              <li>
                bruke opplysninger i forbindelse med salg eller markedsføring av
                varer eller tjenester
              </li>
              <li>
                tilby arbeidssøkere stillinger der arbeidssøkeren må betale for
                å søke
              </li>
              <li>tilby personer arbeidstreningsplasser</li>
            </ul>
            <BodyLong>
              Nav vil følge opp eventuelle brudd på disse vilkårene.
            </BodyLong>
            <Heading level='3' size='medium'>
              Arbeidsgiver må være oppmerksom på dette:
            </Heading>
            <ul className={'list-disc list-inside'}>
              <li>
                CV-ene slettes automatisk seks måneder etter at de er mottatt.
                Hvis du ikke lenger har behov for CV-ene, skal du slette dem og
                ikke vente på den automatiske slettingen.
              </li>
              <li>
                Arbeidsgiver har behandlingsansvaret for personopplysningene
                dersom kopi av CV-en på nav.no skrives ut eller lagres i egne
                systemer.
              </li>
            </ul>
            <Heading level='3' size='medium'>
              Nav lagrer personopplysninger
            </Heading>
            <BodyLong>
              Vi er pålagt å drive en statlig arbeidsformidling og formidle
              arbeidskraft. For å tilby disse tjenestene til arbeidsgivere, må
              vi lagre nødvendige personopplysninger. Vi lagrer derfor
              kandidatene som er delt med arbeidsgivere og anonymiserte
              opplysninger fra disse. Denne informasjonen bruker Nav til å
              forbedre tjenesten.
            </BodyLong>
            <BodyLong>
              <span>For mer informasjon, </span>
              <NavLink href='https://www.nav.no/personvernerklaering'>
                se Navs personvernerklæring
              </NavLink>
            </BodyLong>
            <BodyLong>
              <span>Har du spørsmål, kan du kontakte oss på </span>
              <NavLink href='https://arbeidsgiver.nav.no/kontakt-oss/'>
                Kontakt Nav – arbeidsgiver
              </NavLink>
            </BodyLong>

            {!harSamtykket && (
              <form action={handleSubmit}>
                <CheckboxGroup
                  hideLegend
                  legend='Godkjenner du vilkårene?'
                  error={feltfeil}
                >
                  <Checkbox name='samtykke' value='true'>
                    Jeg har lest og godtar vilkårene.
                  </Checkbox>
                </CheckboxGroup>
                {lagrefeil && (
                  <BodyShort role='alert' className='text-red-800 italic'>
                    {lagrefeil}
                  </BodyShort>
                )}
                <Button type='submit' className='mt-8'>
                  Godta vilkår
                </Button>
              </form>
            )}
          </Box>
        </div>
      )}
    </SWRLaster>
  );
}
