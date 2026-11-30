import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  cleanUp,
  connectDb,
  insertBuilding,
  setRole,
  signUp,
  signUpAdmin,
  testEmailDomain,
} from './helpers';

test('administrator łączy filtry zgłoszeń po budynku, statusie i numerze', async ({
  page,
  baseURL,
}) => {
  const runId = randomUUID().slice(0, 8);
  const emailDomain = testEmailDomain(runId);
  const buildingIds: string[] = [];
  const db = await connectDb();

  try {
    await signUpAdmin(db, page.request, baseURL!, emailDomain);
    const first = await insertBuilding(db, { name: `Budynek A ${runId}`, address: 'ul. Testowa 1' });
    buildingIds.push(first.id);
    const second = await insertBuilding(db, { name: `Budynek B ${runId}`, address: 'ul. Testowa 2' });
    buildingIds.push(second.id);

    const open = `Nieszczelne okno ${runId}`;
    const resolved = `Naprawiona klamka ${runId}`;
    const otherBuilding = `Niesprawna winda ${runId}`;
    const target = `Pęknięta szyba ${runId}`;
    const { rows } = await db.query<{ title: string; number: number }>(
      `insert into issues (title, description, building_id, status)
       values ($1, 'Opis usterki', $5, 'new'),
              ($2, 'Opis usterki', $5, 'resolved'),
              ($3, 'Opis usterki', $6, 'new'),
              ($4, 'Opis usterki', $5, 'new')
       returning title, number`,
      [open, resolved, otherBuilding, target, first.id, second.id],
    );
    const targetNumber = rows.find(({ title }) => title === target)!.number;

    await page.goto('/requests');
    const filters = page.getByRole('region', { name: 'Lista zgłoszeń' });
    const building = filters.getByRole('combobox', { name: 'Filtruj po budynku' });
    const status = filters.getByRole('combobox', { name: 'Filtruj po statusie' });
    const number = filters.getByRole('searchbox', { name: 'Szukaj po numerze zgłoszenia' });
    const issue = (name: string) => filters.getByRole('article', { name, exact: true });

    for (const title of [open, resolved, otherBuilding, target]) {
      await expect(issue(title)).toBeVisible();
    }

    await building.selectOption(first.id);
    await expect(filters.getByRole('article')).toHaveCount(3);
    await expect(issue(otherBuilding)).toHaveCount(0);

    await status.selectOption('new');
    await expect(filters.getByRole('article')).toHaveCount(2);
    await expect(issue(open)).toBeVisible();
    await expect(issue(target)).toBeVisible();

    await number.fill(`#${targetNumber}`);
    await expect(filters.getByRole('article')).toHaveCount(1);
    await expect(issue(target)).toContainText(`#${targetNumber}`);

    await number.fill(`#${targetNumber}0`);
    await expect(filters.getByText('Brak zgłoszeń pasujących do wybranych filtrów.')).toBeVisible();
    await filters.getByRole('button', { name: 'Wyczyść filtry' }).click();
    await expect(building).toHaveValue('');
    await expect(status).toHaveValue('');
    await expect(number).toHaveValue('');
    for (const title of [open, resolved, otherBuilding, target]) {
      await expect(issue(title)).toBeVisible();
    }
  } finally {
    await cleanUp(db, { buildingIds, emailDomain });
  }
});

test('technik zmienia status przypisanego zgłoszenia, a mieszkaniec widzi historię', async ({
  browser,
  page,
  baseURL,
}) => {
  const runId = randomUUID().slice(0, 8);
  const emailDomain = testEmailDomain(runId);
  const buildingIds: string[] = [];
  const db = await connectDb();
  const adminPage = await browser.newPage({ baseURL });
  const technicianPage = await browser.newPage({ baseURL });

  try {
    const building = await insertBuilding(db, { name: `Budynek ${runId}`, address: 'ul. Testowa 1' }, ['12']);
    buildingIds.push(building.id);
    const resident = await signUp(page.request, baseURL!, { name: 'Jan Mieszkaniec', emailDomain });
    const apartmentId = building.apartments.get('12')!;
    await db.query('update "user" set apartment_id = $1 where id = $2', [apartmentId, resident.id]);
    await signUpAdmin(db, adminPage.request, baseURL!, emailDomain);
    const technician = await signUp(technicianPage.request, baseURL!, { name: 'Tomasz Technik', emailDomain });
    await setRole(db, technician.id, 'technician');

    const title = `Cieknący kaloryfer ${runId}`;
    const created = await page.request.post('/api/issues', {
      headers: { origin: baseURL! },
      data: { title, description: 'Spod zaworu kapie woda.', buildingId: building.id, apartmentId },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const { number } = (await created.json()) as { number: number };

    await adminPage.goto('/requests');
    const adminIssue = adminPage.getByRole('article', { name: title, exact: true });
    await adminIssue.getByRole('combobox', { name: `Pracownik techniczny, zgłoszenie #${number}` })
      .selectOption(technician.id);
    const save = adminIssue.getByRole('button', { name: 'Zapisz', exact: true });
    await save.click();
    await expect(save).toBeDisabled();

    await technicianPage.goto('/requests');
    const assigned = technicianPage.getByRole('list', { name: 'Przypisane zgłoszenia' })
      .getByRole('article', { name: title, exact: true });
    await expect(assigned.getByText('Nowe', { exact: true })).toBeVisible();
    await assigned.getByRole('button', { name: 'Oznacz jako w trakcie' }).click();
    await expect(assigned.getByText('W trakcie', { exact: true })).toBeVisible();
    await assigned.getByRole('button', { name: 'Oznacz jako zakończone' }).click();
    await expect(assigned.getByText('Zakończone', { exact: true })).toBeVisible();

    await page.goto('/my-requests');
    const reported = page.getByRole('list', { name: 'Moje zgłoszenia' })
      .getByRole('article', { name: title, exact: true });
    await expect(reported.getByText('Zakończone', { exact: true })).toBeVisible();
    await expect(reported.getByText(technician.name, { exact: true })).toBeVisible();
    await reported.getByText('Historia zmian', { exact: true }).click();
    const history = reported.getByRole('list', { name: 'Historia zmian' });
    await expect(history.getByRole('listitem')).toHaveText([/^Nowe/, /^W trakcie/, /^Zakończone/]);
  } finally {
    await Promise.all([adminPage.close(), technicianPage.close()]);
    await cleanUp(db, { buildingIds, emailDomain });
  }
});
