import { Kandidatvurdering } from '../app/api/presenterte-kandidater-api/kandidatliste/[stillingsId]/kandidatliste.typer';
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

  test('beholder feil og lar brukeren prøve sletting på nytt etter DELETE-feil', async ({
    page,
  }) => {
    let slettinger = 0;
    await page.route(`**/kandidatliste/${STILLING_ID}`, (route) =>
      route.fulfill({
        json: {
          ...opprinneligListe,
          kandidater:
            slettinger < 2
              ? opprinneligListe.kandidater
              : opprinneligListe.kandidater.filter(
                  ({ kandidat }) => kandidat.uuid !== KANDIDAT_ID,
                ),
        },
      }),
    );
    await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
      slettinger++;
      return route.fulfill(
        slettinger === 1
          ? { status: 500, json: { message: 'Testfeil' } }
          : { status: 204 },
      );
    });
    await gotoApp(
      page,
      `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
    );
    await page.getByRole('button', { name: 'Slett kandidat' }).click();
    const slett = page.getByRole('button', { name: 'Slett', exact: true });
    await slett.press('Enter');
    await expect(
      page.getByText('Det skjedde en feil ved sletting av kandidat'),
    ).toBeVisible();
    await expect(slett).toBeEnabled();
    expect(slettinger).toBe(1);
    await slett.press('Enter');
    await expect(page).toHaveURL(
      new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}#kandidatliste$`),
    );
    await expect(
      page.getByRole('heading', {
        name: `Kandidater til stilling «${tittel}»`,
      }),
    ).toBeFocused();
    expect(slettinger).toBe(2);
    await expect(page.getByRole('link', { name: 'Joare Mossby' })).toHaveCount(
      0,
    );
  });

  for (const tilbakeTilKandidat of [false, true]) {
    for (const status of [200, 500]) {
      test(`sen GET ${status} etter sletting overstyrer ikke tilbake${tilbakeTilKandidat ? ' og frem' : ''}-navigasjon`, async ({
        page,
      }) => {
        const svar = Promise.withResolvers<void>();
        const startet = Promise.withResolvers<void>();
        let slettet = false;
        await page.route(`**/kandidatliste/${STILLING_ID}`, async (route) => {
          if (slettet) {
            startet.resolve();
            await svar.promise;
          }
          await route.fulfill({
            status: slettet ? status : 200,
            json:
              slettet && status === 500
                ? { message: 'Testfeil' }
                : {
                    ...opprinneligListe,
                    kandidatliste: {
                      ...opprinneligListe.kandidatliste,
                      tittel: slettet ? `${tittel} oppdatert` : tittel,
                    },
                    kandidater: slettet
                      ? opprinneligListe.kandidater.filter(
                          ({ kandidat }) => kandidat.uuid !== KANDIDAT_ID,
                        )
                      : opprinneligListe.kandidater,
                  },
          });
        });
        await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
          slettet = true;
          return route.fulfill({ status: 204 });
        });
        await gotoApp(page, `/${STILLING_ID}?virksomhet=${VIRKSOMHET}`);
        await page.getByRole('link', { name: 'Joare Mossby' }).click();
        await page.getByRole('button', { name: 'Slett kandidat' }).click();
        await page
          .getByRole('button', { name: 'Slett', exact: true })
          .press('Enter');
        try {
          await startet.promise;
          await page.goBack();
          await expect(page).toHaveURL(
            new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}$`),
          );
          if (tilbakeTilKandidat) {
            await page.goForward();
            await expect(page).toHaveURL(
              new RegExp(
                `/kandidat/${KANDIDAT_ID}\\?virksomhet=${VIRKSOMHET}$`,
              ),
            );
          }
        } finally {
          svar.resolve();
        }
        if (status === 500) {
          await expect(
            page.getByText('Feil ved henting av data', { exact: true }),
          ).toBeVisible();
        } else if (tilbakeTilKandidat) {
          await expect(
            page.getByText('Fant ikke kandidat', { exact: true }),
          ).toBeVisible();
        } else {
          await expect(
            page.getByRole('heading', {
              name: `Kandidater til stilling «${tittel} oppdatert»`,
            }),
          ).toBeVisible();
        }
        await expect(page).toHaveURL(
          new RegExp(
            tilbakeTilKandidat
              ? `/kandidat/${KANDIDAT_ID}\\?virksomhet=${VIRKSOMHET}$`
              : `/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}$`,
          ),
        );
      });
    }
  }

  for (const status of [200, 500]) {
    test(`beholder slettemodalen frem til returens navigasjonscommit etter GET ${status}`, async ({
      page,
    }) => {
      let slettet = false;
      const retur = Promise.withResolvers<void>();
      const returStartet = Promise.withResolvers<void>();
      await page.route(`**/${STILLING_ID}?*`, async (route) => {
        if (route.request().headers().rsc !== '1') {
          await route.continue();
        } else if (!slettet) {
          await route.abort();
        } else {
          const response = await route.fetch();
          returStartet.resolve();
          await retur.promise;
          await route.fulfill({ response });
        }
      });
      await page.route(`**/kandidatliste/${STILLING_ID}`, (route) =>
        route.fulfill({
          status: slettet ? status : 200,
          json:
            slettet && status === 500
              ? { message: 'Testfeil' }
              : {
                  ...opprinneligListe,
                  kandidater: slettet
                    ? opprinneligListe.kandidater.filter(
                        ({ kandidat }) => kandidat.uuid !== KANDIDAT_ID,
                      )
                    : opprinneligListe.kandidater,
                },
        }),
      );
      await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
        slettet = true;
        return route.fulfill({ status: 204 });
      });
      await gotoApp(
        page,
        `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
      );
      await page.getByRole('button', { name: 'Slett kandidat' }).click();
      const modal = page.getByRole('dialog');
      const opprinneligModal = await modal.evaluateHandle((element) => element);
      await page
        .getByRole('button', { name: 'Slett', exact: true })
        .press('Enter');
      try {
        await returStartet.promise;
        await expect(
          page.getByText('Fant ikke kandidat', { exact: true }),
        ).toHaveCount(0);
        await expect(modal).toBeVisible();
        expect(
          await opprinneligModal.evaluate((element) => element.isConnected),
        ).toBe(true);
        await expect(
          modal.getByRole('button', { name: 'Venter…' }),
        ).toBeDisabled();
        await expect(
          page.getByText(
            'Kandidaten er slettet. Går tilbake til kandidatlisten.',
          ),
        ).toBeVisible();
        await expect(
          page.getByText('Feil ved henting av data', { exact: true }),
        ).toHaveCount(0);
        await expect(
          modal.getByRole('button', { name: 'Avbryt', exact: true }),
        ).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(modal).toBeVisible();
      } finally {
        retur.resolve();
      }
      await expect(page).toHaveURL(
        new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}#kandidatliste$`),
      );
      if (status === 500) {
        await expect(
          page.getByText('Feil ved henting av data', { exact: true }),
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole('heading', {
            name: `Kandidater til stilling «${tittel}»`,
          }),
        ).toBeFocused();
        await expect(
          page.getByRole('link', { name: 'Joare Mossby' }),
        ).toHaveCount(0);
      }
    });
  }

  test('viser reelt manglende kandidat uten bekreftet sletting', async ({
    page,
  }) => {
    await page.route(`**/kandidatliste/${STILLING_ID}`, (route) =>
      route.fulfill({ json: { ...opprinneligListe, kandidater: [] } }),
    );
    await gotoApp(
      page,
      `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
    );
    await expect(
      page.getByText('Fant ikke kandidat', { exact: true }),
    ).toBeVisible();
  });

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
      let listehentingerEtterSletting = 0;
      let oversiktshentingerEtterSletting = 0;
      const fortsettHenting = Promise.withResolvers<void>();
      const oppdatertTittel = `${tittel} – oppdatert`;
      await page.route(`**/kandidatliste/${STILLING_ID}`, async (route) => {
        if (slettinger > 0) {
          listehentingerEtterSletting++;
          await fortsettHenting.promise;
        }
        return route.fulfill({ json: liste });
      });
      await page.route('**/kandidatlister?*', (route) => {
        expect(
          new URL(route.request().url()).searchParams.get('virksomhetsnummer'),
        ).toBe(VIRKSOMHET);
        if (slettinger > 0) {
          oversiktshentingerEtterSletting++;
        }
        return route.fulfill({
          json: [
            {
              kandidatliste: liste.kandidatliste,
              antallKandidater: liste.kandidater.length,
            },
          ],
        });
      });
      await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
        expect(route.request().method()).toBe('DELETE');
        slettinger++;
        liste = {
          ...liste,
          kandidatliste: {
            ...liste.kandidatliste,
            tittel: oppdatertTittel,
          },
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
      try {
        await expect.poll(() => listehentingerEtterSletting).toBeGreaterThan(0);
        await expect(
          page.getByRole('dialog').getByRole('button', { name: 'Venter…' }),
        ).toBeDisabled();
      } finally {
        fortsettHenting.resolve();
      }

      await expect(page).toHaveURL(
        new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}#kandidatliste$`),
      );
      const overskrift = page.getByRole('heading', {
        name: `Kandidater til stilling «${oppdatertTittel}»`,
      });
      await expect(overskrift).toBeFocused();
      expect(listehentingerEtterSletting).toBeGreaterThan(0);
      await expect(
        page.getByRole('button', {
          name: /BALLSTAD OG SÆTERVIK.*åpne virksomhetsmeny/i,
        }),
      ).toBeVisible();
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
      await expect(page).toHaveURL(new RegExp(`/\\?virksomhet=${VIRKSOMHET}$`));
      await expect(
        page.getByRole('link', { name: oppdatertTittel }),
      ).toBeVisible();
      expect(oversiktshentingerEtterSletting).toBeGreaterThan(0);
      await expect(
        page.getByText(
          `${antall - 1} kandidat${antall - 1 === 1 ? '' : 'er'}`,
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText('Ingen aktive rekrutteringsprosesser'),
      ).toHaveCount(0);
      await page.getByRole('link', { name: oppdatertTittel }).click();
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

  test('viser hentefeil på riktig kandidatliste etter bekreftet sletting', async ({
    page,
  }) => {
    let slettet = false;
    let hentingerEtterSletting = 0;
    await page.route(`**/kandidatliste/${STILLING_ID}`, (route) => {
      if (slettet) {
        hentingerEtterSletting++;
        return route.fulfill({ status: 500, json: { message: 'Testfeil' } });
      }
      return route.fulfill({ json: opprinneligListe });
    });
    await page.route(`**/kandidat/${KANDIDAT_ID}`, (route) => {
      slettet = true;
      return route.fulfill({ status: 204 });
    });
    await gotoApp(
      page,
      `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
    );
    await page.getByRole('button', { name: 'Slett kandidat' }).click();
    await page.getByRole('button', { name: 'Slett', exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/${STILLING_ID}\\?virksomhet=${VIRKSOMHET}#kandidatliste$`),
    );
    await expect(
      page.getByText('Feil ved henting av data', { exact: true }),
    ).toBeVisible();
    expect(hentingerEtterSletting).toBeGreaterThan(0);
    await expect(
      page.getByText('Ingen aktive rekrutteringsprosesser'),
    ).toHaveCount(0);
  });
});

test.describe('Vurdering med radiovalg', () => {
  const opprinneligListe = mockedeKandidatlister.find(
    ({ kandidatliste }) => kandidatliste.stillingId === STILLING_ID,
  )!;

  for (const feilVedLagring of [false, true]) {
    test(`${feilVedLagring ? 'viser feil og lar brukeren prøve igjen' : 'lagrer vurderingen og viser den ved retur'}`, async ({
      page,
      isMobile,
    }) => {
      let liste = structuredClone(opprinneligListe);
      let skalFeile = feilVedLagring;
      const lagringer: Kandidatvurdering[] = [];
      await page.route(`**/kandidatliste/${STILLING_ID}`, (route) =>
        route.fulfill({ json: liste }),
      );
      await page.route(`**/kandidat/${KANDIDAT_ID}/vurdering`, (route) => {
        expect(route.request().method()).toBe('PUT');
        const { arbeidsgiversVurdering } = route.request().postDataJSON();
        lagringer.push(arbeidsgiversVurdering);
        if (skalFeile) {
          return route.fulfill({ status: 500, json: { message: 'Testfeil' } });
        }
        liste = {
          ...liste,
          kandidater: liste.kandidater.map((kandidat) =>
            kandidat.kandidat.uuid === KANDIDAT_ID
              ? {
                  ...kandidat,
                  kandidat: { ...kandidat.kandidat, arbeidsgiversVurdering },
                }
              : kandidat,
          ),
        };
        return route.fulfill({ status: 204 });
      });
      await gotoApp(
        page,
        `/${STILLING_ID}/kandidat/${KANDIDAT_ID}?virksomhet=${VIRKSOMHET}`,
      );
      const gruppe = page.getByRole('radiogroup', {
        name: /^Vurdering av kandidat til stilling/,
      });
      await expect(gruppe).toBeVisible();
      await expect(gruppe.getByRole('radio')).toHaveCount(4);
      await expect(gruppe.getByRole('radio').first()).toHaveAttribute(
        'type',
        'radio',
      );
      if (feilVedLagring) {
        await gruppe
          .getByRole('radio', { name: 'Aktuell', exact: true })
          .evaluate((radio) => {
            if (!(radio instanceof HTMLInputElement) || !radio.form) {
              throw new Error('Radiovalget må tilhøre vurderingsskjemaet');
            }
            const skjema = radio.form;
            skjema.addEventListener('reset', () => {
              queueMicrotask(() => {
                skjema.setAttribute(
                  'data-valg-etter-reset',
                  String(radio.checked),
                );
              });
            });
          });
      }
      if (isMobile) {
        await gruppe
          .getByRole('radio', { name: 'Aktuell', exact: true })
          .check();
        await page.getByRole('button', { name: 'Endre vurdering' }).click();
      } else {
        await gruppe
          .getByRole('radio', { name: 'Til vurdering', exact: true })
          .press('ArrowDown');
      }
      if (feilVedLagring) {
        await expect(
          page.getByText('Det skjedde en feil ved endring av vurdering'),
        ).toBeVisible();
        expect(lagringer).toEqual([Kandidatvurdering.Aktuell]);
        skalFeile = false;
        if (isMobile) {
          await page.getByRole('button', { name: 'Endre vurdering' }).click();
        } else {
          await page.getByRole('button', { name: 'Prøv igjen' }).click();
        }
      }
      await expect(
        gruppe.getByRole('radio', { name: 'Aktuell', exact: true }),
      ).toBeChecked();
      if (feilVedLagring) {
        await expect(
          page.locator('form').filter({ has: gruppe }),
        ).toHaveAttribute('data-valg-etter-reset', 'true');
      }
      await expect
        .poll(
          () =>
            liste.kandidater.find(
              ({ kandidat }) => kandidat.uuid === KANDIDAT_ID,
            )?.kandidat.arbeidsgiversVurdering,
        )
        .toBe(Kandidatvurdering.Aktuell);
      if (!isMobile) {
        await expect(
          gruppe.getByRole('radio', { name: 'Aktuell', exact: true }),
        ).toBeFocused();
      }
      if (!isMobile && !feilVedLagring) {
        await gruppe
          .getByRole('radio', { name: 'Aktuell', exact: true })
          .press('ArrowDown');
        await expect
          .poll(
            () =>
              liste.kandidater.find(
                ({ kandidat }) => kandidat.uuid === KANDIDAT_ID,
              )?.kandidat.arbeidsgiversVurdering,
          )
          .toBe(Kandidatvurdering.IkkeAktuell);
        await expect(
          gruppe.getByRole('radio', { name: 'Ikke aktuell', exact: true }),
        ).toBeFocused();
      }
      await page.getByRole('link', { name: 'Alle kandidater' }).click();
      await page.getByRole('link', { name: 'Joare Mossby' }).click();
      await expect(
        gruppe.getByRole('radio', {
          name: !isMobile && !feilVedLagring ? 'Ikke aktuell' : 'Aktuell',
          exact: true,
        }),
      ).toBeChecked();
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
