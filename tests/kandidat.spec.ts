import { mockedeKandidatlister } from '../mocks/mockKandidatliste';
import { gotoApp } from './gotoApp';
import {
  sjekkDialog,
  sjekkPekerfølsomtInnhold,
  sjekkTilgjengelighet,
  tilgjengelighetstest,
} from '@navikt/toi-next-frontend/a11y';
import { expect, test } from '@playwright/test';

const VIRKSOMHET = '811076902';
const STILLING_ID = '720696c9-0077-464f-b0dc-c12b95db32d4';
const KANDIDAT_ID = '23d45ba2-ce9e-446e-9137-5ebb44bf6490';

test.describe('Sletting av kandidat', () => {
  const opprinneligListe = mockedeKandidatlister.find(
    ({ kandidatliste }) => kandidatliste.stillingId === STILLING_ID,
  )!;
  const tittel = opprinneligListe.kandidatliste.tittel;

  for (const antall of [2, 1]) {
    test(`returnerer til samme stilling med fokus etter sletting av ${antall === 1 ? 'siste kandidat' : 'en av flere kandidater'}`, async ({
      page,
      browserName,
    }) => {
      let liste = {
        ...opprinneligListe,
        kandidater: opprinneligListe.kandidater.slice(0, antall),
      };
      let slettinger = 0;
      await page.route(`**/kandidatliste/${STILLING_ID}`, (route) =>
        route.fulfill({ json: liste }),
      );
      await page.route('**/kandidatlister?*', (route) =>
        route.fulfill({
          json: [
            {
              kandidatliste: liste.kandidatliste,
              antallKandidater: liste.kandidater.length,
            },
          ],
        }),
      );
      await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
        expect(route.request().method()).toBe('DELETE');
        slettinger++;
        liste = {
          ...liste,
          kandidater: liste.kandidater.filter(
            ({ kandidat }) => kandidat.uuid !== KANDIDAT_ID,
          ),
        };
        return route.fulfill({ status: 204 });
      });

      await gotoApp(page, `/?virksomhet=${VIRKSOMHET}`);
      await page.getByRole('link', { name: tittel }).click();
      await page.getByRole('link', { name: 'Joare Mossby' }).click();
      await page.getByRole('button', { name: 'Slett kandidat' }).click();
      const slettKnapp = page.getByRole('button', {
        name: 'Slett',
        exact: true,
      });
      await slettKnapp.focus();
      await page.keyboard.press('Enter');

      await expect(page).toHaveURL(
        new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}#kandidatliste$`),
      );
      const overskrift = page.getByRole('heading', {
        name: `Kandidater til stilling «${tittel}»`,
      });
      await expect(overskrift).toBeFocused();
      await expect(
        page.getByRole('link', { name: 'Joare Mossby' }),
      ).toHaveCount(0);
      if (antall === 1) {
        await expect(
          page.getByText(
            'Det er foreløpig ingen kandidater i denne kandidatlisten.',
          ),
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole('link', { name: 'Kristoffer Kandidat' }),
        ).toBeVisible();
      }
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(
        page.getByRole('link', { name: 'Se stilling' }),
      ).toBeFocused();
      expect(slettinger).toBe(1);

      await page
        .getByRole('link', { name: 'Alle rekrutteringsprosesser' })
        .click();
      await expect(
        page.getByText(
          `${antall - 1} kandidat${antall - 1 === 1 ? '' : 'er'}`,
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toHaveCount(0);
      await page.getByRole('link', { name: tittel }).click();
      await expect(
        page.getByRole('link', { name: 'Joare Mossby' }),
      ).toHaveCount(0);
    });
  }

  for (const handling of ['avbryt', 'feil'] as const) {
    test(`${handling === 'avbryt' ? 'avbrutt' : 'feilet'} sletting blir på kandidaten`, async ({
      page,
    }) => {
      let slettinger = 0;
      await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
        slettinger++;
        return route.fulfill({ status: 500, json: { message: 'Testfeil' } });
      });
      await gotoApp(
        page,
        `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
      );
      const url = page.url();
      const åpneKnapp = page.getByRole('button', { name: 'Slett kandidat' });
      await åpneKnapp.focus();
      await page.keyboard.press('Enter');
      if (handling === 'avbryt') {
        await page.getByRole('button', { name: 'Avbryt', exact: true }).click();
        await expect(page.getByRole('dialog')).not.toBeVisible();
        await expect(åpneKnapp).toBeFocused();
        expect(slettinger).toBe(0);
      } else {
        await page.getByRole('button', { name: 'Slett', exact: true }).click();
        await expect(
          page.getByText('Det skjedde en feil ved sletting av kandidat'),
        ).toBeVisible();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(slettinger).toBe(1);
      }
      await expect(page).toHaveURL(url);
      await expect(
        page.getByRole('heading', { name: 'CV-en til Joare Mossby' }),
      ).toBeVisible();
    });
  }
});

test.describe('Kandidatvisning', () => {
  test.beforeEach(async ({ page }) => {
    await gotoApp(
      page,
      `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
    );
    await expect(
      page.getByRole('heading', { name: 'CV-en til Joare Mossby' }),
    ).toBeVisible();
  });

  test('viser kandidat-CV', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: 'CV-en til Joare Mossby' }),
    ).toBeVisible();
  });

  test('vurderingsvalgene er en navngitt gruppe', async ({ page }) => {
    await expect(
      page.getByRole('radiogroup', {
        name: /^Vurdering av kandidat til stilling/,
      }),
    ).toBeVisible();
  });

  test('hovedinnholdet er målet for «Hopp til hovedinnhold»', async ({
    page,
  }) => {
    await expect(page.locator('main#maincontent')).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
  });

  test(
    'slettemodalen er tilgjengelig (2.1.2, 2.4.3, 4.1.2)',
    { tag: '@a11y' },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Kjøres bare i Chromium');
      await sjekkDialog(
        page,
        page.getByRole('button', { name: 'Slett kandidat' }),
      );
    },
  );

  test(
    'hjelpeteksten på e-postadressen er tilgjengelig (1.4.13)',
    { tag: '@a11y' },
    async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'Kjøres bare i Chromium');
      await page
        .getByRole('button', { name: 'Vis kontaktinformasjon' })
        .click();
      const epostlenke = page.getByRole('link', {
        name: 'kristoffer@kandidat.no',
      });
      await expect(epostlenke).toHaveAccessibleDescription(
        'Skriv en e-post til kandidaten',
      );
      await sjekkPekerfølsomtInnhold(page, epostlenke);
    },
  );

  test(
    'åpen kontaktinformasjon er tilgjengelig',
    { tag: '@a11y' },
    async ({ page }, testInfo) => {
      await page
        .getByRole('button', { name: 'Vis kontaktinformasjon' })
        .click();
      await expect(
        page.getByRole('link', { name: 'kristoffer@kandidat.no' }),
      ).toBeVisible();
      await sjekkTilgjengelighet(page, {}, testInfo);
    },
  );

  tilgjengelighetstest(test, { utvidet: true, reflow: true });
});
