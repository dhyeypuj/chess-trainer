import { expect, test } from '@playwright/test';

test.describe('Phases 2-5 Modules & Polish', () => {
  test('navigates all module tabs, Ctrl+K command palette, and Backup DB without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');

    // Ctrl+K Command Palette opens and navigates to Coach Play
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.getByRole('button', { name: /Go to Coach Play/i }).click();
    await expect(page.getByTestId('coach-board-container')).toBeVisible();

    // Start a Coach Play game
    await page.getByTestId('coach-start-btn').click();
    await expect(page.getByTestId('coach-hint-btn')).toBeEnabled();

    // Game Review tab
    await page.getByTestId('tab-review').click();
    await expect(page.getByTestId('run-game-review-btn')).toBeVisible();

    // Tactics & Woodpecker tab
    await page.getByTestId('tab-tactics').click();
    await expect(page.getByText(/Tactical Trainer/i)).toBeVisible();

    // Openings & Endgames tab
    await page.getByTestId('tab-openings').click();
    await expect(page.getByText(/ECO Opening Encyclopedia/i)).toBeVisible();

    // Studies & Vision tab
    await page.getByTestId('tab-studies').click();
    await expect(page.getByText(/Board Vision & Visualization Lab/i)).toBeVisible();
    await page.getByRole('button', { name: 'Light Square' }).click();

    // Backup DB button shows status cleanly in browser mode
    await page.getByTestId('backup-db-btn').click();
    await expect(page.getByTestId('backup-status')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
