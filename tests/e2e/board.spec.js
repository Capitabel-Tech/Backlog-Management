import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Every test starts from the made-up sample board (fresh localStorage per test context), on a fixed date.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T10:00:00Z"));
  await page.goto("/");
  await expect(page.locator("#sync")).toHaveText("Saved in this browser");
});

test("roadmap shows summary, epics, bars, milestones, zoom and watch list", async ({ page }) => {
  await expect(page.locator(".summary .stat")).toHaveCount(4);
  await expect(page.locator(".summary")).toContainText("Next milestone");
  await expect(page.locator(".summary")).toContainText("of 9 tasks done");
  await expect(page.locator(".tl-epic")).toHaveCount(5); // "Future releases" has no dates
  await expect(page.locator(".diamond")).toHaveCount(2);
  await expect(page.locator(".bar")).toHaveCount(7);
  await expect(page.locator(".today")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Quarters" }).click();
  await expect(page.locator(".tick").first()).toHaveText(/^Q\d \d{4}$/);
  await page.locator(".diamond").first().click();
  await expect(page.getByRole("dialog", { name: "Task" })).toBeVisible();
  await expect(page.locator("#f-type")).toHaveValue("Milestone");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("backlog filters, sorts, pulls into sprint and creates tasks", async ({ page }) => {
  await page.getByRole("link", { name: /Backlog/ }).click();
  const count = page.locator("#c-backlog");
  const before = Number(await count.textContent());
  expect(before).toBe(4);
  await page.getByLabel("All epics").selectOption("Future releases");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("button", { name: "Effort" }).click();
  await expect(page.locator("tbody tr td.num").first()).toHaveText("3");
  await page.getByLabel("All epics").selectOption("");
  await page.getByLabel("Unscheduled only").check();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page.locator("tbody tr").first().getByRole("button", { name: "Pull into sprint" }).click();
  await expect(count).toHaveText(String(before - 1));
  await page.getByRole("button", { name: "New task" }).click();
  await page.locator("#f-title").fill("E2E: new backlog item");
  await page.locator("#f-start").fill("2026-12-10");
  await page.locator("#f-end").fill("2026-12-01");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("End date is before the start date.");
  await page.locator("#f-end").fill("2026-12-12");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible(); // reopened as the saved task
  await page.getByRole("button", { name: "Close" }).click();
  await expect(count).toHaveText(String(before));
  await page.reload();
  await page.getByRole("link", { name: /Backlog/ }).click();
  await expect(page.getByText("E2E: new backlog item")).toBeVisible(); // persisted
});

test("active work board: move, WIP limit, drag and drop, sprint settings", async ({ page }) => {
  await page.getByRole("link", { name: /Active Work/ }).click();
  await expect(page.locator(".col")).toHaveCount(4);
  const inProg = page.locator('.col[data-status="in_progress"]');
  await expect(inProg.locator(".wip")).toHaveText("1 / 3");
  const todo = page.locator('.col[data-status="todo"]');
  for (let i = 0; i < 2; i++) await todo.locator(".card select").first().selectOption("in_progress");
  await expect(inProg.locator(".wip")).toHaveText("3 / 3");
  await todo.locator(".card select").first().selectOption("in_progress");
  await expect(page.locator("#v-board .flash")).toContainText("In Progress is at its limit of 3");
  await expect(inProg.locator(".wip")).toHaveText("3 / 3");
  // drag a card from In Progress to Done
  await inProg.locator(".card").first().dragTo(page.locator('.col[data-status="done"]'));
  await expect(page.locator('.col[data-status="done"] .card')).toHaveCount(1);
  await expect(inProg.locator(".wip")).toHaveText("2 / 3");
  // editor settings: WIP limit and current sprint
  await page.getByLabel("Work-in-progress limit").fill("5");
  await page.getByLabel("Work-in-progress limit").dispatchEvent("change");
  await expect(inProg.locator(".wip")).toHaveText("2 / 5");
  await page.getByLabel("Current sprint").selectOption("S2");
  await expect(page.locator("#v-board .toolbar")).toContainText("Goal: Sample goal: add reporting");
});

test("drawer edits, discussion thread and delete with confirmation", async ({ page }) => {
  await page.getByRole("link", { name: /Backlog/ }).click();
  await page.locator("tbody tr").first().click();
  await page.locator("#f-title").fill("Edited by E2E");
  await page.locator("#f-owner").selectOption("Credit Ops");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("Saved.");
  await expect(page.locator(".thread")).toContainText("No discussion yet.");
  await page.locator("#f-comment").fill("Decision: ship behind a flag.");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.locator(".thread .body")).toHaveText("Decision: ship behind a flag.");
  await expect(page.locator(".thread .who")).toContainText("You (this browser)");
  await page.locator(".thread").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".thread")).toContainText("No discussion yet.");
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("Press Delete task again to confirm.");
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Edited by E2E")).toHaveCount(0);
});

test("ideas triage: add, promote to backlog, dismiss", async ({ page }) => {
  await page.getByRole("link", { name: /Ideas triage/ }).click();
  await expect(page.getByText("No new ideas. Add the first one above.")).toBeVisible();
  for (const t of ["Voice notes in Tamil", "Banker visit QR check-in"]) {
    await page.getByLabel("Idea").fill(t);
    await page.getByLabel("From").selectOption("Sales team");
    await page.getByRole("button", { name: "Add idea" }).click();
  }
  await expect(page.locator("#c-ideas")).toHaveText("2");
  const backlog = Number(await page.locator("#c-backlog").textContent());
  await page.locator(".ideas li", { hasText: "Voice notes in Tamil" }).getByRole("button", { name: "Promote" }).click();
  await expect(page.getByText("Promoted to backlog (1)")).toBeVisible();
  await expect(page.locator("#c-backlog")).toHaveText(String(backlog + 1));
  await page.locator(".ideas li", { hasText: "Banker visit QR" }).getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByText("Dismissed (1)")).toBeVisible();
  await expect(page.locator("#c-ideas")).toHaveText("0");
});

test("local mode: reset to original and export", async ({ page }) => {
  await page.getByRole("link", { name: /Backlog/ }).click();
  await page.locator("tbody tr").first().getByRole("button", { name: "Pull into sprint" }).click();
  const reset = page.getByRole("button", { name: "Reset to original" });
  await reset.click();
  await page.getByRole("button", { name: "Press again to reset" }).click();
  await expect(page.locator("#c-board")).toHaveText("5");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export data" }).click();
  expect((await dl).suggestedFilename()).toMatch(/^pulse-delivery-board-\d{4}-\d{2}-\d{2}\.json$/);
});

test("local mode: import a board file, then reset restores it", async ({ page }) => {
  const board = JSON.parse(readFileSync("src/data/sample-board.json", "utf8"));
  board.collections.tasks["sample-2"].title = "Imported from a file";
  const file = (name, text) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  await page.getByRole("button", { name: "Import data" }).click();
  const go = page.getByRole("button", { name: "Import board data" });
  const picker = page.getByLabel("Board data file");
  await picker.setInputFiles(file("bad.json", "not json"));
  await expect(page.locator(".import-banner .flash")).toHaveText("This file isn't valid JSON.");
  await expect(go).toBeDisabled();
  await picker.setInputFiles(file("board.json", JSON.stringify(board)));
  await expect(page.locator(".import-summary")).toContainText("Found 11 tasks, 2 sprints");
  await expect(page.locator(".import-summary")).toContainText("replaces everything");
  await go.click();
  await expect(page.getByText("Board data imported.")).toBeVisible();
  await page.getByRole("link", { name: /Active Work/ }).click();
  await expect(page.locator("#v-board").getByText("Imported from a file")).toBeVisible();
  await page.reload();
  await page.locator("#v-board").getByText("Imported from a file").click();
  await page.locator("#f-title").fill("Changed after import");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Reset to original" }).click();
  await page.getByRole("button", { name: "Press again to reset" }).click();
  await expect(page.locator("#v-board").getByText("Imported from a file")).toBeVisible();
});

test("an older open task panel does not overwrite newer changes", async ({ page, context }) => {
  const openBacklogTask = async (p) => {
    await p.getByRole("link", { name: /Backlog/ }).click();
    await p.locator("#v-backlog tbody tr", { hasText: "Sample: try a scoring example" }).click();
  };
  const second = await context.newPage();
  await second.clock.setFixedTime(new Date("2026-11-28T10:00:00Z"));
  await second.goto("/");
  await openBacklogTask(page);   // opened first, so it goes out of date
  await openBacklogTask(second);
  await second.locator("#f-owner").selectOption("Credit Ops");
  await second.getByRole("button", { name: "Save changes" }).click();
  await expect(second.locator(".drawer .flash")).toHaveText("Saved.");
  await page.locator("#f-desc").fill("Note from the older panel");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("Saved.");
  await page.locator("#f-owner").selectOption("Devesh");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".drawer .flash")).toContainText("Someone else changed Owner");
  await page.getByRole("button", { name: "Close" }).click();
  await page.locator("#v-backlog tbody tr", { hasText: "Sample: try a scoring example" }).click();
  await expect(page.locator("#f-owner")).toHaveValue("Credit Ops");
  await expect(page.locator("#f-desc")).toHaveValue("Note from the older panel");
});

test("manage epics: add, rename and delete keep every task", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Manage epics" });
  const msg = dialog.locator(".flash");
  const rows = dialog.locator("li[data-epic]");
  await page.getByRole("button", { name: "Manage epics" }).click();
  await expect(rows).toHaveCount(8);
  await dialog.getByLabel("New epic name").fill("Pilot rollout");
  await dialog.getByRole("button", { name: "Add epic" }).click();
  await expect(msg).toHaveText("Added “Pilot rollout”.");
  await expect(rows).toHaveCount(9);
  await dialog.getByLabel("New epic name").fill("sales app");
  await dialog.getByRole("button", { name: "Add epic" }).click();
  await expect(msg).toHaveText("There is already an epic with that name.");

  const sales = dialog.locator('li[data-epic="Sales App"]');
  await expect(sales.getByRole("button", { name: "Rename" })).toBeHidden(); // only inside Edit
  await sales.getByRole("button", { name: "Edit Sales App" }).click();
  await sales.getByRole("button", { name: "Cancel" }).click();
  await expect(sales.getByLabel("Name of Sales App")).toBeHidden();
  await sales.getByRole("button", { name: "Edit Sales App" }).click();
  await sales.getByLabel("Name of Sales App").fill("Field app");
  await sales.getByRole("button", { name: "Rename" }).click();
  await expect(msg).toHaveText(/^Renamed\. [1-9]\d* tasks? updated\.$/);

  const renamed = dialog.locator('li[data-epic="Field app"]');
  await renamed.getByRole("button", { name: "Delete Field app" }).click();
  await renamed.getByLabel("Move tasks from Field app to").selectOption("Pilot rollout");
  await renamed.getByRole("button", { name: "Delete epic" }).click();
  await expect(msg).toContainText("Deleted “Field app” and moved");
  await expect(rows).toHaveCount(8);
  await dialog.getByRole("button", { name: "Close" }).click();

  await expect(page.locator(".summary")).toContainText("of 9 tasks done"); // nothing was lost
  await expect(page.locator(".tl-epic", { hasText: "Pilot rollout" })).toBeVisible();
  await expect(page.locator(".tl-epic", { hasText: "Field app" })).toHaveCount(0);
  await page.reload();
  await page.getByRole("link", { name: /Backlog/ }).click();
  await page.getByRole("button", { name: "New task" }).click();
  await expect(page.locator("#f-epic option", { hasText: "Pilot rollout" })).toHaveCount(1);
  await expect(page.locator("#f-epic option", { hasText: "Sales App" })).toHaveCount(0);
});

test("manage epics: view the tasks under an epic and edit one", async ({ page }) => {
  await page.getByRole("button", { name: "Manage epics" }).click();
  const sales = page.locator('li[data-epic="Sales App"]');
  await expect(sales.locator(".epic-task")).toHaveCount(0);
  await sales.getByRole("button", { name: "Edit Sales App" }).click();
  const before = await sales.locator(".epic-task").count();
  expect(before).toBeGreaterThan(1);
  await sales.locator(".epic-task", { hasText: "Sample: design the sign-in screen" }).click();
  await page.locator("#f-title").fill("Sample: edited from the epic");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("Saved.");
  await page.getByRole("button", { name: "← Back to epics" }).click();
  await expect(sales.locator(".epic-task", { hasText: "Sample: edited from the epic" })).toBeVisible();
  await sales.locator(".epic-task", { hasText: "Sample: edited from the epic" }).click();
  await page.locator("#f-epic").selectOption("Future releases");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".drawer .flash")).toHaveText("Saved.");
  await page.getByRole("button", { name: "← Back to epics" }).click();
  await expect(sales.locator(".epic-task")).toHaveCount(before - 1);
});

test("manage epics: create an epic and add a task under it", async ({ page }) => {
  await page.getByRole("button", { name: "Manage epics" }).click();
  await page.getByLabel("New epic name").fill("Pilot rollout");
  await page.getByRole("button", { name: "Add epic" }).click();
  const pilot = page.locator('li[data-epic="Pilot rollout"]');
  await expect(pilot).toContainText("No tasks under this epic yet.");
  await pilot.getByRole("button", { name: "Add task to Pilot rollout" }).click();
  await expect(page.locator("#f-epic")).toHaveValue("Pilot rollout");
  await page.locator("#f-title").fill("First pilot task");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await page.getByRole("button", { name: "← Back to epics" }).click();
  await expect(pilot.locator(".epic-task")).toHaveText(/First pilot task/);
  await expect(pilot).toContainText("1 task");
});

test("renders on a phone @mobile", async ({ page }) => {
  await expect(page.locator(".tabs a")).toHaveCount(4);
  await page.getByRole("link", { name: /Active Work/ }).click();
  await page.locator(".card").first().click();
  const box = await page.getByRole("dialog").boundingBox();
  expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
});
