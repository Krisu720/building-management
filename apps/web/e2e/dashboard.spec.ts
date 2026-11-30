import { randomUUID } from 'node:crypto';
import { expect, test, type Locator } from '@playwright/test';
import { cleanUp, connectDb, setRole, signUp, testEmailDomain } from './helpers';

const panels = [
  {
    role: 'admin',
    heading: 'Panel administratora',
    brand: 'Panel administracyjny',
    requestShortcut: 'Zgłoszenia',
    requestHeading: 'Zgłoszenia',
    issueSection: 'Ostatnie zgłoszenia',
    extraMenuLinks: [
      { name: 'Budynki', path: '/buildings' },
      { name: 'Mieszkańcy', path: '/residents' },
      { name: 'Zgłoś przegląd techniczny', path: '/inspections/new' },
    ],
  },
  {
    role: 'technician',
    heading: 'Panel technika',
    brand: 'Panel technika',
    requestShortcut: 'Przypisane zgłoszenia',
    requestHeading: 'Przypisane zgłoszenia',
    issueSection: 'Przypisane zgłoszenia',
    extraMenuLinks: [],
  },
  {
    role: 'resident',
    heading: 'Panel mieszkańca',
    brand: 'Panel użytkownika',
    requestShortcut: 'Zgłoś usterkę',
    requestHeading: 'Zgłoś usterkę',
    issueSection: 'Moje ostatnie zgłoszenia',
    extraMenuLinks: [{ name: 'Moje zgłoszenia', path: '/my-requests' }],
  },
] as const;

test('odnośniki na panelu głównym prowadzą do właściwych widoków dla każdej roli', async ({
  browser,
  baseURL,
}) => {
  const emailDomain = testEmailDomain(randomUUID());
  const db = await connectDb();

  try {
    for (const panel of panels) {
      await test.step(panel.heading, async () => {
        const page = await browser.newPage({ baseURL });

        try {
          const user = await signUp(page.request, baseURL!, { name: 'Użytkownik E2E', emailDomain });
          if (panel.role !== 'resident') await setRole(db, user.id, panel.role);
          await page.goto('/');

          const main = page.getByRole('main', { name: 'Obszar roboczy panelu' });
          const sidebar = page.getByRole('complementary');
          const menu = sidebar.getByRole('navigation', { name: 'Menu główne' });
          const home = menu.getByRole('link', { name: 'Panel główny', exact: true });

          async function expectDestination(path: string, heading: string) {
            await expect(page).toHaveURL(path);
            await expect(main.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
          }

          async function followAndReturn(link: Locator, path: string, heading: string) {
            await link.click();
            await expectDestination(path, heading);
            await home.click();
            await expectDestination('/', panel.heading);
          }

          await expectDestination('/', panel.heading);
          await expect(main.getByRole('link')).toHaveCount(4);
          const shortcuts = main.getByRole('navigation', { name: 'Skróty panelu' });
          const issues = main.getByRole('region', { name: panel.issueSection, exact: true });
          const isResident = panel.role === 'resident';

          await followAndReturn(
            shortcuts.getByRole('link', { name: panel.requestShortcut, exact: true }),
            '/requests',
            panel.requestHeading,
          );
          await followAndReturn(
            shortcuts.getByRole('link', { name: 'Przeglądy', exact: true }),
            '/inspections',
            'Przeglądy techniczne',
          );
          await followAndReturn(
            issues.getByRole('link', { name: 'Zobacz wszystkie', exact: true }),
            isResident ? '/my-requests' : '/requests',
            isResident ? 'Moje zgłoszenia' : panel.requestHeading,
          );
          await followAndReturn(
            main.getByRole('link', { name: 'Zobacz harmonogram', exact: true }),
            '/inspections',
            'Przeglądy techniczne',
          );

          const menuLinks = [
            { name: isResident ? 'Zgłoś usterkę' : 'Zgłoszenia', path: '/requests', heading: panel.requestHeading },
            { name: 'Przeglądy techniczne', path: '/inspections', heading: 'Przeglądy techniczne' },
            ...panel.extraMenuLinks.map(({ name, path }) => ({ name, path, heading: name })),
          ];
          await expect(menu.getByRole('link')).toHaveCount(menuLinks.length + 1);
          for (const { name, path, heading } of menuLinks) {
            await followAndReturn(menu.getByRole('link', { name, exact: true }), path, heading);
          }

          await followAndReturn(
            sidebar.getByRole('link', { name: 'Ustawienia konta', exact: true }),
            '/settings',
            'Ustawienia konta',
          );
          await sidebar.getByRole('link').filter({ hasText: user.email }).click();
          await expectDestination('/settings', 'Ustawienia konta');
          await sidebar.getByRole('link', { name: panel.brand, exact: true }).click();
          await expectDestination('/', panel.heading);

          const skipLink = page.getByRole('link', { name: 'Przejdź do treści', exact: true });
          await skipLink.focus();
          await skipLink.press('Enter');
          await expect(page).toHaveURL('/#admin-content');
          await expect(main).toBeFocused();
        } finally {
          await page.close();
        }
      });
    }
  } finally {
    await cleanUp(db, { buildingIds: [], emailDomain });
  }
});
