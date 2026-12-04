import { KandidatlisterDTO } from '../app/api/presenterte-kandidater-api/kandidatlister/kandidatlister.typer';
import {
  mockedeKandidatlister,
  mockedeKandidatlistesammendrag,
} from '../mocks/mockKandidatliste';
import { mockedeOrganisasjoner } from '../mocks/mockOrganisasjoner';
import { gotoApp } from './gotoApp';
import { tilgjengelighetstest } from '@navikt/toi-next-frontend/a11y';
import { expect, Page, test } from '@playwright/test';

const VIRKSOMHET = '811076902';

async function ventPåEffekter(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function utløsBakgrunnshendelse(
  page: Page,
  hendelse: 'fokus' | 'nettretur',
) {
  // Passer SWRs fokus-throttle uten å vente i sanntid eller endre timerne.
  await page.clock.setFixedTime(new Date(Date.now() + 60_000));
  if (hendelse === 'fokus') {
    await page.evaluate(() => window.dispatchEvent(new FocusEvent('focus')));
  } else {
    await page.context().setOffline(true);
    await page.context().setOffline(false);
  }
  await ventPåEffekter(page);
}

test.describe('Automatisk virksomhetsvalg', () => {
  const førsteVirksomhet = '811076422';
  const andreVirksomhet = '811076732';
  const organisasjoner = mockedeOrganisasjoner.slice(0, 4);
  const aktiveLister = mockedeKandidatlistesammendrag(VIRKSOMHET);
  const stillingId = '720696c9-0077-464f-b0dc-c12b95db32d4';
  const kandidatId = '23d45ba2-ce9e-446e-9137-5ebb44bf6490';
  const stillingsliste = mockedeKandidatlister.find(
    ({ kandidatliste }) => kandidatliste.stillingId === stillingId,
  )!;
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
    await expect
      .poll(() => forespørsler)
      .toEqual([førsteVirksomhet, andreVirksomhet, VIRKSOMHET, VIRKSOMHET]);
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
    await expect
      .poll(() => forespørsler)
      .toEqual([førsteVirksomhet, andreVirksomhet, andreVirksomhet]);
  });

  test('bevarer eksplisitt virksomhet uten aktive prosesser', async ({
    page,
  }) => {
    await gotoApp(page, `/?virksomhet=${førsteVirksomhet}`);
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${førsteVirksomhet}$`));
    await expect.poll(() => forespørsler).toEqual([førsteVirksomhet]);
  });

  for (const kandidatvisning of [false, true]) {
    const sti = kandidatvisning
      ? `/${stillingId}/kandidat/${kandidatId}`
      : `/${stillingId}`;

    test(`dyplenke til ${kandidatvisning ? 'kandidat' : 'stilling'} bruker stillingens virksomhet uten å søke i oversikten`, async ({
      page,
    }) => {
      const svar = Promise.withResolvers<void>();
      let oppslag = 0;
      await page.route(`**/kandidatliste/${stillingId}`, async (route) => {
        oppslag++;
        await svar.promise;
        await route.fulfill({ json: stillingsliste });
      });
      const forespørsel = page.waitForRequest(`**/kandidatliste/${stillingId}`);
      await gotoApp(page, `${sti}?behold=ja#kandidatliste`);
      try {
        await forespørsel;
        await expect(
          page.getByRole('main').getByRole('img', { name: 'Venter…' }),
        ).toBeVisible();
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        expect(forespørsler).toEqual([]);
      } finally {
        svar.resolve();
      }
      await expect(page).toHaveURL(
        new RegExp(`virksomhet=${VIRKSOMHET}#kandidatliste$`),
      );
      const url = new URL(page.url());
      expect(url.pathname).toBe(sti);
      expect(url.searchParams.get('behold')).toBe('ja');
      await expect(
        page.getByRole('button', {
          name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', {
          name: kandidatvisning
            ? 'CV-en til Joare Mossby'
            : `Kandidater til stilling «${stillingsliste.kandidatliste.tittel}»`,
        }),
      ).toBeVisible();
      expect(oppslag).toBe(1);
      expect(forespørsler).toEqual([]);
    });

    test(`eksplisitt virksomhet beholdes på dyplenke til ${kandidatvisning ? 'kandidat' : 'stilling'}`, async ({
      page,
    }) => {
      await gotoApp(page, `${sti}?virksomhet=${førsteVirksomhet}`);
      await expect(
        page.getByRole('heading', {
          name: kandidatvisning
            ? 'CV-en til Joare Mossby'
            : `Kandidater til stilling «${stillingsliste.kandidatliste.tittel}»`,
        }),
      ).toBeVisible();
      await expect(page).toHaveURL(
        new RegExp(`virksomhet=${førsteVirksomhet}$`),
      );
      expect(forespørsler).toEqual([]);
    });

    for (const resultat of [403, 500, 'mangler virksomhet'] as const) {
      test(`dyplenke til ${kandidatvisning ? 'kandidat' : 'stilling'} viser ${resultat} uten virksomhetsfallback`, async ({
        page,
      }) => {
        await page.route(`**/kandidatliste/${stillingId}`, (route) =>
          route.fulfill({
            status: typeof resultat === 'number' ? resultat : 200,
            json:
              typeof resultat === 'number'
                ? { message: 'Testfeil' }
                : {
                    ...stillingsliste,
                    kandidatliste: {
                      ...stillingsliste.kandidatliste,
                      virksomhetsnummer: '999999999',
                    },
                  },
          }),
        );
        await gotoApp(page, sti);
        await expect(
          page.getByText(
            resultat === 403
              ? 'Du har ikke rett tilgang i Altinn'
              : resultat === 500
                ? 'Feil ved henting av data'
                : 'Virksomheten er ikke tilgjengelig',
            { exact: resultat !== 403 },
          ),
        ).toBeVisible();
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        expect(forespørsler).toEqual([]);
      });
    }
  }

  for (const status of [200, 403]) {
    test(`dyplenke avventer fersk stillingsvirksomhet med cache før ${status}`, async ({
      page,
    }) => {
      const svar = Promise.withResolvers<void>();
      let harCache = false;
      await page.route(`**/kandidatliste/${stillingId}`, async (route) => {
        if (harCache) {
          await svar.promise;
        }
        await route.fulfill({
          status: harCache ? status : 200,
          json:
            harCache && status === 403
              ? { message: 'Testfeil' }
              : {
                  ...stillingsliste,
                  kandidatliste: {
                    ...stillingsliste.kandidatliste,
                    virksomhetsnummer: harCache ? andreVirksomhet : VIRKSOMHET,
                  },
                },
        });
      });
      await gotoApp(page, `/${stillingId}?virksomhet=${VIRKSOMHET}`);
      const overskrift = page.getByRole('heading', {
        name: `Kandidater til stilling «${stillingsliste.kandidatliste.tittel}»`,
      });
      await expect(overskrift).toBeVisible();
      harCache = true;
      const oppslag = page.waitForRequest(`**/kandidatliste/${stillingId}`);
      await page.evaluate(() =>
        window.history.pushState(null, '', window.location.pathname),
      );
      try {
        await oppslag;
        await expect(overskrift).toHaveCount(0);
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        expect(forespørsler).toEqual([]);
      } finally {
        svar.resolve();
      }
      if (status === 403) {
        await expect(
          page.getByText('Du har ikke rett tilgang i Altinn'),
        ).toBeVisible();
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
      } else {
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${andreVirksomhet}$`),
        );
        await expect(overskrift).toBeVisible();
        await expect(
          page.getByRole('button', {
            name: /BALLSTAD OG HAMARØY.*åpne virksomhetsmeny/i,
          }),
        ).toBeVisible();
      }
      expect(forespørsler).toEqual([]);
    });
  }

  test('bevarer ukjent virksomhet i URL uten init-navigasjon eller tilbakeknappsløkke', async ({
    page,
  }) => {
    const ukjent = '999999999';
    await page.route(`**/kandidatlister?virksomhetsnummer=${ukjent}`, (route) =>
      route.fulfill({ status: 403, json: { message: 'Testfeil' } }),
    );
    await gotoApp(page, `/?virksomhet=${andreVirksomhet}`);
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toBeVisible();
    await page.evaluate(
      (orgnr) => window.history.pushState(null, '', `/?virksomhet=${orgnr}`),
      ukjent,
    );
    await expect(
      page.getByText('Du har ikke rett tilgang i Altinn'),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${ukjent}$`));
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${andreVirksomhet}$`));
    await page.goForward();
    await expect(
      page.getByText('Du har ikke rett tilgang i Altinn'),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${ukjent}$`));
  });

  for (const popup of [false, true]) {
    test(`autovalg venter mens ${popup ? 'popup og søkefelt' : 'menyknappen'} har fokus`, async ({
      page,
    }) => {
      const svar = Promise.withResolvers<void>();
      await page.route(
        `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
        async (route) => {
          forespørsler.push(VIRKSOMHET);
          await svar.promise;
          await route.fulfill({ json: aktiveLister });
        },
      );
      const oppslag = page.waitForRequest(
        `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
      );
      await gotoApp(page);
      await oppslag;
      const knapp = page.getByRole('button', { name: /åpne virksomhetsmeny/i });
      await knapp.focus();
      if (popup) {
        await knapp.press('Enter');
        await page
          .getByRole('searchbox', { name: 'Søk på virksomhet' })
          .fill('HAMAR');
      }
      const fokusert = popup
        ? page.getByRole('searchbox', { name: 'Søk på virksomhet' })
        : knapp;
      const opprinneligElement = await fokusert.evaluateHandle(
        (element) => element,
      );
      const ferdig = page.waitForResponse(
        `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
      );
      try {
        svar.resolve();
        await (await ferdig).finished();
        await ventPåEffekter(page);
        await expect(fokusert).toBeFocused();
        expect(
          await opprinneligElement.evaluate((element) => element.isConnected),
        ).toBe(true);
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        if (popup) {
          await expect(fokusert).toHaveValue('HAMAR');
          await expect(
            page.getByRole('dialog', { name: 'Virksomhetsvelger' }),
          ).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(knapp).toBeFocused();
        }
        await page.keyboard.press('Tab');
      } finally {
        svar.resolve();
      }
      await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
      await expect(
        page.getByRole('button', {
          name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
      ).toBeVisible();
    });
  }

  for (const manueltValg of [false, true]) {
    test(`bevarer åpen popup ved allerede startet autovalgnavigasjon${manueltValg ? ' og lar brukeren velge vist virksomhet' : ''}`, async ({
      page,
    }) => {
      const navigasjon = Promise.withResolvers<void>();
      const startet = Promise.withResolvers<void>();
      await page.route(`**/?virksomhet=${VIRKSOMHET}*`, async (route) => {
        const response = await route.fetch();
        startet.resolve();
        await navigasjon.promise;
        await route.fulfill({ response });
      });
      await gotoApp(page);
      await startet.promise;
      const knapp = page.getByRole('button', { name: /åpne virksomhetsmeny/i });
      await knapp.focus();
      await knapp.press('Enter');
      const søk = page.getByRole('searchbox', { name: 'Søk på virksomhet' });
      await søk.fill('BALLSTAD');
      const opprinneligSøk = await søk.evaluateHandle((element) => element);
      navigasjon.resolve();
      await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
      await expect(søk).toBeFocused();
      await expect(søk).toHaveValue('BALLSTAD');
      expect(
        await opprinneligSøk.evaluate((element) => element.isConnected),
      ).toBe(true);
      if (manueltValg) {
        await page
          .getByRole('dialog', { name: 'Virksomhetsvelger' })
          .getByRole('button')
          .filter({ hasText: 'BALLSTAD OG EIDSLANDET' })
          .press('Enter');
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${førsteVirksomhet}$`),
        );
        await expect(
          page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toBeVisible();
      } else {
        await page.keyboard.press('Escape');
        await expect(knapp).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(
          page.getByRole('button', {
            name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
          }),
        ).toBeVisible();
      }
    });
  }

  for (const [eksplisitt, mål] of [
    [false, førsteVirksomhet],
    [false, andreVirksomhet],
    [true, andreVirksomhet],
  ] as const) {
    test(`bevarer triggerfokus gjennom manuelt tastaturvalg fra ${eksplisitt ? 'eksplisitt' : 'manglende'} virksomhet til ${mål}`, async ({
      page,
    }) => {
      const navigasjon = Promise.withResolvers<void>();
      const startet = Promise.withResolvers<void>();
      const automatiskSvar = Promise.withResolvers<void>();
      if (!eksplisitt) {
        await page.route(
          `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
          async (route) => {
            await automatiskSvar.promise;
            await route.fulfill({ json: [] });
          },
        );
      }
      await page.route(`**/?virksomhet=${mål}*`, async (route) => {
        const response = await route.fetch();
        startet.resolve();
        await navigasjon.promise;
        await route.fulfill({ response });
      });
      await gotoApp(
        page,
        eksplisitt ? `/?virksomhet=${førsteVirksomhet}` : '/',
      );
      const knapp = page.getByRole('button', { name: /åpne virksomhetsmeny/i });
      await knapp.focus();
      await page.keyboard.press('Enter');
      const valg = page
        .getByRole('dialog', { name: 'Virksomhetsvelger' })
        .getByRole('button')
        .filter({
          hasText:
            mål === førsteVirksomhet
              ? 'BALLSTAD OG EIDSLANDET'
              : 'BALLSTAD OG HAMARØY',
        });
      await expect(
        page
          .getByRole('dialog', { name: 'Virksomhetsvelger' })
          .getByRole('button', { pressed: true }),
      ).toBeFocused();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      for (
        let i = 0;
        i < 5 &&
        !(await valg.evaluate((element) => element === document.activeElement));
        i++
      ) {
        await page.keyboard.press('ArrowDown');
      }
      await expect(valg).toBeFocused();
      await page.keyboard.press('Enter');
      try {
        await startet.promise;
        await expect(knapp).toBeFocused();
        navigasjon.resolve();
        await expect(page).toHaveURL(new RegExp(`virksomhet=${mål}$`));
        await expect(knapp).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(
          page.getByRole('dialog', { name: 'Virksomhetsvelger' }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(knapp).toBeFocused();
      } finally {
        navigasjon.resolve();
        automatiskSvar.resolve();
      }
    });
  }

  test('valg av committet virksomhet fra frosset popup lager ikke ny historikkpost', async ({
    page,
  }) => {
    const navigasjon = Promise.withResolvers<void>();
    const startet = Promise.withResolvers<void>();
    await page.route(`**/?virksomhet=${VIRKSOMHET}*`, async (route) => {
      const response = await route.fetch();
      startet.resolve();
      await navigasjon.promise;
      await route.fulfill({ response });
    });
    await gotoApp(page, `/?virksomhet=${førsteVirksomhet}`);
    await gotoApp(page);
    await startet.promise;
    const knapp = page.getByRole('button', { name: /åpne virksomhetsmeny/i });
    await knapp.focus();
    await page.keyboard.press('Enter');
    navigasjon.resolve();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
    const historikklengde = await page.evaluate(() => window.history.length);
    await page
      .getByRole('dialog', { name: 'Virksomhetsvelger' })
      .getByRole('button')
      .filter({ hasText: 'BALLSTAD OG SÆTERVIK' })
      .press('Enter');
    await expect(
      page.getByRole('dialog', { name: 'Virksomhetsvelger' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
    await expect(knapp).toBeFocused();
    await ventPåEffekter(page);
    expect(await page.evaluate(() => window.history.length)).toBe(
      historikklengde,
    );
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`virksomhet=${førsteVirksomhet}$`));
  });

  test('bevarer manuelt valg og synkroniserer velgeren ved tilbake-navigasjon', async ({
    page,
  }) => {
    await gotoApp(page);
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
    await expect(
      page.getByRole('button', {
        name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
      }),
    ).toBeVisible();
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
    await expect
      .poll(() => forespørsler)
      .toEqual([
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
    try {
      await expect(
        page.getByRole('main').getByRole('img', { name: 'Venter…' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: /åpne virksomhetsmeny/i }),
      ).toBeVisible();
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toHaveCount(0);
      expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
    } finally {
      svar.resolve([]);
    }
    await lasting;
    await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
  });

  for (const hendelse of ['fokus', 'nettretur'] as const) {
    test(`${hendelse} under senere søk beholder søketrinn og request-antall`, async ({
      page,
    }) => {
      const svar = Promise.withResolvers<void>();
      await page.route('**/kandidatlister?*', async (route) => {
        const virksomhet = new URL(route.request().url()).searchParams.get(
          'virksomhetsnummer',
        )!;
        forespørsler.push(virksomhet);
        if (virksomhet === VIRKSOMHET) {
          await svar.promise;
        }
        await route.fulfill({
          json: virksomhet === VIRKSOMHET ? aktiveLister : [],
        });
      });
      const oppslag = page.waitForRequest(
        `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
      );
      await gotoApp(page);
      await oppslag;
      const velger = page.getByRole('button', {
        name: /åpne virksomhetsmeny/i,
      });
      await velger.focus();
      const opprinneligVelger = await velger.evaluateHandle(
        (element) => element,
      );
      try {
        await utløsBakgrunnshendelse(page, hendelse);
        expect(forespørsler).toEqual([
          førsteVirksomhet,
          andreVirksomhet,
          VIRKSOMHET,
        ]);
        await expect(velger).toBeFocused();
        expect(
          await opprinneligVelger.evaluate((element) => element.isConnected),
        ).toBe(true);
        await page.keyboard.press('Tab');
      } finally {
        svar.resolve();
      }
      await expect(page).toHaveURL(new RegExp(`virksomhet=${VIRKSOMHET}$`));
      await expect(
        page.getByRole('link', { name: aktiveLister[0].kandidatliste.tittel }),
      ).toBeVisible();
      await expect
        .poll(() => forespørsler)
        .toEqual([førsteVirksomhet, andreVirksomhet, VIRKSOMHET, VIRKSOMHET]);
    });

    test(`${hendelse} i ferdig oversikt beholder DOM, fokus og request-antall`, async ({
      page,
    }) => {
      await gotoApp(page, `/?virksomhet=${VIRKSOMHET}`);
      const lenke = page.getByRole('link', {
        name: aktiveLister[0].kandidatliste.tittel,
      });
      await expect(lenke).toBeVisible();
      await lenke.focus();
      const opprinneligLenke = await lenke.evaluateHandle((element) => element);
      const svar = Promise.withResolvers<void>();
      await page.route('**/kandidatlister?*', async (route) => {
        forespørsler.push(VIRKSOMHET);
        await svar.promise;
        await route.fulfill({ json: aktiveLister });
      });
      try {
        await utløsBakgrunnshendelse(page, hendelse);
        await expect(lenke).toBeFocused();
        expect(
          await opprinneligLenke.evaluate((element) => element.isConnected),
        ).toBe(true);
        expect(forespørsler).toEqual([VIRKSOMHET]);
      } finally {
        svar.resolve();
      }
    });
  }

  for (const tastatur of [true, false]) {
    for (const [manueltValg, resultat] of [
      [førsteVirksomhet, 'aktiv'],
      [andreVirksomhet, 'aktiv'],
      [andreVirksomhet, 'fallback'],
    ] as const) {
      test(`manuelt ${manueltValg} med ${tastatur ? 'tastatur' : 'peker/touch'} før navigasjonscommit vinner over ${resultat}`, async ({
        page,
        isMobile,
      }) => {
        const svar = Promise.withResolvers<void>();
        const navigasjon = Promise.withResolvers<void>();
        const navigasjonStartet = Promise.withResolvers<void>();
        const navigasjoner: string[] = [];
        await page.route(
          `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
          async (route) => {
            forespørsler.push(VIRKSOMHET);
            await svar.promise;
            await route.fulfill({
              json: resultat === 'aktiv' ? aktiveLister : [],
            });
          },
        );
        await page.route('**/?virksomhet=*', async (route) => {
          if (route.request().headers().rsc !== '1') {
            await route.continue();
            return;
          }
          const virksomhet = new URL(route.request().url()).searchParams.get(
            'virksomhet',
          )!;
          navigasjoner.push(virksomhet);
          const response = await route.fetch();
          if (virksomhet === manueltValg) {
            navigasjonStartet.resolve();
            await navigasjon.promise;
          }
          await route.fulfill({ response });
        });
        const oppslag = page.waitForRequest(
          `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
        );
        await gotoApp(page);
        await oppslag;
        await page
          .getByRole('button', { name: /åpne virksomhetsmeny/i })
          .click();
        const valg = page
          .getByRole('dialog', { name: 'Virksomhetsvelger' })
          .getByRole('button')
          .filter({
            hasText:
              manueltValg === førsteVirksomhet
                ? 'BALLSTAD OG EIDSLANDET'
                : 'BALLSTAD OG HAMARØY',
          });
        try {
          if (tastatur) {
            await valg.press('Enter');
          } else if (isMobile) {
            await valg.tap();
          } else {
            await valg.click();
          }
          await navigasjonStartet.promise;
          expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(
            false,
          );
          const ferdig = page.waitForResponse(
            `**/kandidatlister?virksomhetsnummer=${VIRKSOMHET}`,
          );
          svar.resolve();
          await (await ferdig).finished();
          await ventPåEffekter(page);
          expect(navigasjoner).toEqual([manueltValg]);
        } finally {
          svar.resolve();
          navigasjon.resolve();
        }
        await expect(page).toHaveURL(new RegExp(`virksomhet=${manueltValg}$`));
        await expect(
          page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toBeVisible();

        // Et senere besøk uten eksplisitt valg skal starte et nytt, ferskt søk.
        await page.keyboard.press('Tab');
        await page.evaluate(() => window.history.pushState(null, '', '/'));
        const automatiskValg =
          resultat === 'aktiv' ? VIRKSOMHET : førsteVirksomhet;
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${automatiskValg}$`),
        );
        await expect(
          resultat === 'aktiv'
            ? page.getByRole('link', {
                name: aktiveLister[0].kandidatliste.tittel,
              })
            : page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toBeVisible();
      });
    }
  }

  for (const tastatur of [true, false]) {
    for (const status of [200, 403, 500]) {
      test(`manuelt valg med ${tastatur ? 'tastatur' : 'peker/touch'} under lasting overstyres ikke av sent ${status}-svar`, async ({
        page,
        isMobile,
      }) => {
        const svar = Promise.withResolvers<KandidatlisterDTO>();
        const ferdig = Promise.withResolvers<void>();
        await page.route(
          `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
          async (route) => {
            const data = await svar.promise;
            await route.fulfill({
              status,
              json: status === 200 ? data : { message: 'Testfeil' },
            });
            ferdig.resolve();
          },
        );
        const forespørsel = page.waitForRequest(
          `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
        );
        const lasting = gotoApp(page);
        await forespørsel;
        try {
          await page
            .getByRole('button', { name: /åpne virksomhetsmeny/i })
            .click();
          const valg = page
            .getByRole('dialog', { name: 'Virksomhetsvelger' })
            .getByRole('button')
            .filter({ hasText: 'BALLSTAD OG HAMARØY' });
          if (tastatur) {
            await valg.press('Enter');
          } else if (isMobile) {
            await valg.tap();
          } else {
            await valg.click();
          }
          await expect(page).toHaveURL(
            new RegExp(`virksomhet=${andreVirksomhet}$`),
          );
          await expect(
            page.getByText('Ingen aktive rekrutteringsprosesser'),
          ).toBeVisible();
        } finally {
          svar.resolve(aktiveLister);
        }
        await ferdig.promise;
        await lasting;
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${andreVirksomhet}$`),
        );
        await expect(
          page.getByRole('button', {
            name: /BALLSTAD OG HAMARØY.*åpne virksomhetsmeny/i,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole('main').getByText('Feil ved henting av data', {
            exact: true,
          }),
        ).toHaveCount(0);
      });
    }

    for (const status of [403, 500]) {
      test(`viser ${status}-feil og lar brukeren bytte med ${tastatur ? 'tastatur' : 'peker/touch'}`, async ({
        page,
        isMobile,
      }) => {
        await page.route(
          `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
          (route) => route.fulfill({ status, json: { message: 'Testfeil' } }),
        );
        await gotoApp(page);
        const feilmelding = page
          .getByRole('main')
          .getByText(
            status === 403
              ? 'Du har ikke rett tilgang i Altinn'
              : 'Feil ved henting av data',
            { exact: status !== 403 },
          );
        await expect(feilmelding).toBeVisible();
        await expect(
          page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toHaveCount(0);
        expect(new URL(page.url()).searchParams.has('virksomhet')).toBe(false);
        expect(forespørsler).toEqual([]);
        await page
          .getByRole('button', { name: /åpne virksomhetsmeny/i })
          .click();
        const valg = page
          .getByRole('dialog', { name: 'Virksomhetsvelger' })
          .getByRole('button')
          .filter({ hasText: 'BALLSTAD OG HAMARØY' });
        if (tastatur) {
          await valg.press('Enter');
        } else if (isMobile) {
          await valg.tap();
        } else {
          await valg.click();
        }
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${andreVirksomhet}$`),
        );
        await expect(
          page.getByText('Ingen aktive rekrutteringsprosesser'),
        ).toBeVisible();
        await expect(feilmelding).toHaveCount(0);
        await expect.poll(() => forespørsler).toEqual([andreVirksomhet]);
      });
    }
  }

  for (const tastatur of [true, false]) {
    test(`manuelt førstevalg med ${tastatur ? 'tastatur' : 'peker/touch'} avbryter søket`, async ({
      page,
      isMobile,
    }) => {
      const svar = Promise.withResolvers<void>();
      const ferdig = Promise.withResolvers<void>();
      let antall = 0;
      await page.route(
        `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
        async (route) => {
          antall++;
          if (antall === 1) {
            await svar.promise;
            await route.fulfill({ json: [] });
            ferdig.resolve();
          } else {
            await route.fulfill({ json: [] });
          }
        },
      );
      const oppslag = page.waitForRequest(
        `**/kandidatlister?virksomhetsnummer=${førsteVirksomhet}`,
      );
      const lasting = gotoApp(page);
      await oppslag;
      try {
        await page
          .getByRole('button', { name: /åpne virksomhetsmeny/i })
          .click();
        const valg = page
          .getByRole('dialog', { name: 'Virksomhetsvelger' })
          .getByRole('button')
          .filter({ hasText: 'BALLSTAD OG EIDSLANDET' });
        if (tastatur) {
          await valg.press('Enter');
        } else if (isMobile) {
          await valg.tap();
        } else {
          await valg.click();
        }
        await expect(page).toHaveURL(
          new RegExp(`virksomhet=${førsteVirksomhet}$`),
        );
      } finally {
        svar.resolve();
      }
      await ferdig.promise;
      await lasting;
      await expect(page).toHaveURL(
        new RegExp(`virksomhet=${førsteVirksomhet}$`),
      );
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toBeVisible();
      expect(antall).toBe(1);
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
