import { KandidatlisterDTO } from '../app/api/presenterte-kandidater-api/kandidatlister/kandidatlister.typer';
import {
  mockedeKandidatlister,
  mockedeKandidatlistesammendrag,
} from '../mocks/mockKandidatliste';
import { mockedeOrganisasjoner } from '../mocks/mockOrganisasjoner';
import { gotoApp } from './gotoApp';
import { tilgjengelighetstest } from '@navikt/toi-next-frontend/a11y';
import { expect, test } from '@playwright/test';

const VIRKSOMHET = '811076902';

test.describe('Automatisk virksomhetsvalg', () => {
  const førsteVirksomhet = '811076422';
  const andreVirksomhet = '811076732';
  const organisasjoner = mockedeOrganisasjoner.slice(0, 4);
  const aktiveLister = mockedeKandidatlistesammendrag(VIRKSOMHET);
  let forespørsler: string[];

  test.beforeEach(async ({ page }) => {
    forespørsler = [];
    await page.route('**/organisasjoner', (route) =>
      route.fulfill({ json: organisasjoner }),
    );
    await page.route('**/kandidatlister?*', (route) => {
      const virksomhet = new URL(route.request().url()).searchParams.get(
        'virksomhetsnummer',
      )!;
      forespørsler.push(virksomhet);
      return route.fulfill({
        json:
          virksomhet === VIRKSOMHET
            ? aktiveLister
            : aktiveLister.map((liste) => ({
                ...liste,
                kandidatliste: {
                  ...liste.kandidatliste,
                  virksomhetsnummer: virksomhet,
                  status: 'LUKKET',
                },
              })),
      });
    });
  });

  test('velger første virksomhet med åpen prosess og oppdaterer oversikten', async ({
    page,
  }) => {
    await gotoApp(page);
    await expect(page).toHaveURL(
      `http://localhost:${process.env.PLAYWRIGHT_PORT || '1337'}/?virksomhet=${VIRKSOMHET}`,
    );
    await expect(
      page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
    expect(forespørsler).toEqual([
      førsteVirksomhet,
      andreVirksomhet,
      VIRKSOMHET,
      VIRKSOMHET,
    ]);
  });

  test('stopper ved første aktive virksomhet i opprinnelig rekkefølge', async ({
    page,
  }) => {
    await page.route('**/kandidatlister?*', (route) => {
      const virksomhet = new URL(route.request().url()).searchParams.get(
        'virksomhetsnummer',
      )!;
      forespørsler.push(virksomhet);
      return route.fulfill({
        json: virksomhet === førsteVirksomhet ? [] : aktiveLister,
      });
    });
    await gotoApp(page);
    await expect(page).toHaveURL(new RegExp(`virksomhet=${andreVirksomhet}$`));
    await expect(
      page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
    ).toBeVisible();
    expect(forespørsler).toEqual([
      førsteVirksomhet,
      andreVirksomhet,
      andreVirksomhet,
    ]);
  });

  test('bevarer eksplisitt virksomhet uten aktive prosesser', async ({
    page,
  }) => {
    await gotoApp(page, `/?virksomhet=${førsteVirksomhet}`);
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${førsteVirksomhet}$`));
    expect(forespørsler).toEqual([førsteVirksomhet]);
  });

  test('bevarer manuelt valg og synkroniserer velgeren ved tilbake-navigasjon', async ({
    page,
  }) => {
    await gotoApp(page);
    await page.getByRole('button', { name: /åpne virksomhetsmeny/i }).click();
    await page
      .getByRole('dialog', { name: 'Virksomhetsvelger' })
      .getByText('BALLSTAD OG EIDSLANDET', { exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${førsteVirksomhet}$`));
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
  });

  test('bruker tidligere standardvalg når ingen har aktive prosesser', async ({
    page,
  }) => {
    await page.route('**/kandidatlister?*', (route) => {
      forespørsler.push(
        new URL(route.request().url()).searchParams.get('virksomhetsnummer')!,
      );
      return route.fulfill({ json: [] });
    });
    await gotoApp(page);
    await expect(page).toHaveURL(new RegExp(`virksomhet=${førsteVirksomhet}$`));
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    expect(forespørsler).toEqual([
      førsteVirksomhet,
      andreVirksomhet,
      VIRKSOMHET,
      førsteVirksomhet,
    ]);
  });

  test('venter på ferske data før en tidligere aktiv virksomhet velges på nytt', async ({
    page,
  }) => {
    const svar = Promise.withResolvers<KandidatlisterDTO>();
    let harCache = false;
    await page.route('**/kandidatlister?*', async (route) => {
      const virksomhet = new URL(route.request().url()).searchParams.get(
        'virksomhetsnummer',
      )!;
      forespørsler.push(virksomhet);
      await route.fulfill({
        json:
          virksomhet === førsteVirksomhet
            ? harCache
              ? await svar.promise
              : aktiveLister
            : aktiveLister,
      });
    });
    await gotoApp(page, `/?virksomhet=${førsteVirksomhet}`);
    await expect(
      page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
    ).toBeVisible();
    harCache = true;
    const oppslag = page.waitForRequest(
      `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
    );
    await page.evaluate(() => window.history.pushState(null, '', '/'));
    await oppslag;
    try {
      expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
      await expect(page.getByRole('img', { name: 'Venter…' })).toBeVisible();
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toHaveCount(0);
    } finally {
      svar.resolve([]);
    }
    await expect(page).toHaveURL(new RegExp(`virksomhet=${andreVirksomhet}$`));
    await expect(
      page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
    ).toBeVisible();
    await expect
      .poll(() => forespørsler)
      .toEqual([
        førsteVirksomhet,
        førsteVirksomhet,
        andreVirksomhet,
        andreVirksomhet,
      ]);
  });

  for (const resultat of ['aktiv', 'fallback', 403, 500] as const) {
    test(`venter på ferskt siste oppslag med cache før ${resultat}`, async ({
      page,
    }) => {
      const svar = Promise.withResolvers<void>();
      let harCache = false;
      await page.route('**/kandidatlister?*', async (route) => {
        const virksomhet = new URL(route.request().url()).searchParams.get(
          'virksomhetsnummer',
        )!;
        forespørsler.push(virksomhet);
        if (harCache && virksomhet === VIRKSOMHET) {
          await svar.promise;
          await route.fulfill({
            status: typeof resultat === 'number' ? resultat : 200,
            json:
              typeof resultat === 'number'
                ? { message: 'Testfeil' }
                : resultat === 'aktiv'
                  ? aktiveLister
                  : [],
          });
        } else {
          await route.fulfill({ json: [] });
        }
      });
      await gotoApp(page, `/?virksomhet=${VIRKSOMHET}`);
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toBeVisible();
      harCache = true;
      const oppslag = page.waitForRequest(
        `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
      );
      await page.evaluate(() => window.history.pushState(null, '', '/'));
      await oppslag;
      try {
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        await expect(page.getByRole('img', { name: 'Venter…' })).toBeVisible();
        await expect(
          page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toHaveCount(0);
      } finally {
        svar.resolve();
      }
      if (typeof resultat === 'number') {
        await expect(
          page.getByText(
            resultat === 403
              ? 'Du har ikke rett tilgang i Altinn'
              : 'Feil ved henting av data',
            { exact: resultat !== 403 },
          ),
        ).toBeVisible();
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        await expect
          .poll(() => forespørsler)
          .toEqual([VIRKSOMHET, førsteVirksomhet, andreVirksomhet, VIRKSOMHET]);
      } else {
        const valgt = resultat === 'aktiv' ? VIRKSOMHET : førsteVirksomhet;
        await expect(page).toHaveURL(new RegExp(`virksomhet=${valgt}$`));
        await expect(
          resultat === 'aktiv'
            ? page.getByRole('link', {
                name: aktiveLister[0].kandidatliste.tittel,
              })
            : page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toBeVisible();
        await expect
          .poll(() => forespørsler)
          .toEqual([
            VIRKSOMHET,
            førsteVirksomhet,
            andreVirksomhet,
            VIRKSOMHET,
            valgt,
          ]);
      }
    });
  }

  test('virksomhetsbytte fra en stilling går til oversikten for valgt virksomhet', async ({
    page,
  }) => {
    await gotoApp(page);
    await page
      .getByRole('link', { name: aktiveLister[0].kandidatliste.tittel })
      .click();
    await expect(
      page.getByRole('link', { name: 'Alle rekrutteringsprosesser' }),
    ).toBeVisible();
    await page.getByRole('button', { name: /åpne virksomhetsmeny/i }).click();
    await page
      .getByRole('dialog', { name: 'Virksomhetsvelger' })
      .getByText('BALLSTAD OG EIDSLANDET', { exact: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/\\?virksomhet=${førsteVirksomhet}$`),
    );
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
  });

  test('henter oppdrag på nytt ved retur og beholder manuelt valgt virksomhet', async ({
    page,
  }) => {
    let status: 'ÅPEN' | 'LUKKET' = 'LUKKET';
    const liste = {
      ...aktiveLister[0],
      kandidatliste: {
        ...aktiveLister[0].kandidatliste,
        virksomhetsnummer: andreVirksomhet,
      },
    };
    await page.route(
      `**/kandidatliste/${liste.kandidatliste.stillingId}`,
      (route) =>
        route.fulfill({
          json: {
            ...mockedeKandidatlister.find(
              ({ kandidatliste }) =>
                kandidatliste.stillingId === liste.kandidatliste.stillingId,
            ),
            kandidatliste: liste.kandidatliste,
          },
        }),
    );
    await page.route('**/kandidatlister?*', (route) => {
      const virksomhet = new URL(route.request().url()).searchParams.get(
        'virksomhetsnummer',
      )!;
      forespørsler.push(virksomhet);
      return route.fulfill({
        json:
          virksomhet === andreVirksomhet
            ? [{ ...liste, kandidatliste: { ...liste.kandidatliste, status } }]
            : [],
      });
    });
    await gotoApp(page, `/?virksomhet=${andreVirksomhet}`);
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    await page.getByRole('link', { name: liste.kandidatliste.tittel }).click();
    await expect(
      page.getByRole('link', { name: 'Alle rekrutteringsprosesser' }),
    ).toBeVisible();
    status = 'ÅPEN';
    await page
      .getByRole('link', { name: 'Alle rekrutteringsprosesser' })
      .click();
    await expect(
      page.getByRole('heading', {
        name: 'Aktive rekrutteringsprosesser',
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: liste.kandidatliste.tittel }),
    ).toBeVisible();
    await expect(
      page.getByText('Ingen avsluttede rekrutteringsprosesser'),
    ).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`/\\?virksomhet=${andreVirksomhet}$`),
    );
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG HAMARØY.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
    expect(
      forespørsler.filter((orgnr) => orgnr === andreVirksomhet).length,
    ).toBeGreaterThan(1);
    expect(forespørsler.every((orgnr) => orgnr === andreVirksomhet)).toBe(true);
  });

  test('avklarer virksomhet etter samtykke uten å legge null i URL-en', async ({
    page,
  }) => {
    let harSamtykket = false;
    await page.route('**/hentsamtykke', (route) =>
      route.fulfill({ json: { harSamtykket } }),
    );
    await page.route('**/samtykke', (route) => {
      harSamtykket = true;
      return route.fulfill({ json: {} });
    });
    await gotoApp(page);
    await page
      .getByRole('checkbox', { name: 'Jeg har lest og godtar vilkårene.' })
      .check();
    expect(forespørsler).toEqual([]);
    await page.getByRole('button', { name: 'Godta vilkår' }).click();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
    await expect(
      page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
    ).toBeVisible();
  });

  test('viser lasting, ikke tomtilstand, mens virksomheten avklares', async ({
    page,
  }) => {
    const svar = Promise.withResolvers<KandidatlisterDTO>();
    await page.route(
      `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
      async (route) => {
        await route.fulfill({ json: await svar.promise });
      },
    );
    const forespørsel = page.waitForRequest(
      `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
    );
    const lasting = gotoApp(page);
    await forespørsel;
    await expect(page.getByRole('img', { name: 'Venter…' })).toBeVisible();
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
    svar.resolve([]);
    await lasting;
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
  });

  test('et eksplisitt valg under lasting overstyres ikke av et sent svar', async ({
    page,
  }) => {
    const svar = Promise.withResolvers<KandidatlisterDTO>();
    const ferdig = Promise.withResolvers<void>();
    await page.route(
      `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
      async (route) => {
        await route.fulfill({ json: await svar.promise });
        ferdig.resolve();
      },
    );
    const forespørsel = page.waitForRequest(
      `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
    );
    const lasting = gotoApp(page);
    await forespørsel;
    await page.evaluate(
      (virksomhet) =>
        window.history.pushState(null, '', `/?virksomhet=${virksomhet}`),
      andreVirksomhet,
    );
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    svar.resolve(aktiveLister);
    await ferdig.promise;
    await lasting;
    await expect(page).toHaveURL(new RegExp(`virksomhet=${andreVirksomhet}$`));
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG HAMARØY.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
  });

  for (const status of [403, 500]) {
    test(`viser ${status}-feil i stedet for å hoppe over virksomheten`, async ({
      page,
    }) => {
      await page.route(
        `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
        (route) => route.fulfill({ status, json: { message: 'Testfeil' } }),
      );
      await gotoApp(page);
      await expect(
        page.getByText(
          status === 403
            ? 'Du har ikke rett tilgang i Altinn'
            : 'Feil ved henting av data',
          { exact: status !== 403 },
        ),
      ).toBeVisible();
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toHaveCount(0);
      expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
      expect(forespørsler).toEqual([]);
    });
  }
});

test.describe('Kandidatlister', () => {
  test.beforeEach(async ({ page }) => {
    await gotoApp(page, `/?virksomhet=${VIRKSOMHET}`);
    await expect(page.getByText('Aktive rekrutteringsprosesser')).toBeVisible();
  });

  test('viser kandidatlister', async ({ page }) => {
    await expect(page.getByText('Vilkår for tjenesten')).toBeVisible();
  });

  test('mobilvisning viser innhold uten horisontal scrolling', async ({
    page,
    isMobile,
    viewport,
  }) => {
    test.skip(!isMobile, 'Gjelder mobilvisning');
    if (!viewport) {
      throw new Error('Mobiltesten krever en konfigurert skjermstørrelse');
    }
    await expect(page.getByText('Vilkår for tjenesten')).toBeVisible();
    const innholdsbredde = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(innholdsbredde).toBeLessThanOrEqual(viewport.width);
  });

  tilgjengelighetstest(test, { utvidet: true, reflow: true });
});
