// Reads and checks a board data file (the "Export data" JSON shape) before anything is imported.
// Only the board's own collections are accepted, so a file can never write team access or profiles.
const COLLECTIONS = ["tasks", "ideas", "comments"];
const CONFIG_PATH = "config/board";

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isSafeId = (id) => id.length > 0 && !id.includes("/") && id !== "." && id !== ".." && !/^__.*__$/.test(id);
const fail = (why) => { throw new Error(why); };

/** Returns the parsed board, or throws an Error with a message that can be shown to the user. */
export function parseBoardFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { fail("This file isn't valid JSON."); }
  if (!isRecord(data) || !isRecord(data.collections) || !isRecord(data.docs)) fail("This isn't a board data file.");

  for (const [name, records] of Object.entries(data.collections)) {
    if (!COLLECTIONS.includes(name)) fail(`The file has an unexpected section: ${name}.`);
    if (!isRecord(records)) fail(`The “${name}” section is damaged.`);
    for (const [id, record] of Object.entries(records)) {
      if (!isSafeId(id) || !isRecord(record)) fail(`The “${name}” section has an invalid record.`);
    }
  }

  const tasks = Object.values(data.collections.tasks || {});
  if (!tasks.length) fail("The file has no tasks.");
  if (tasks.some((t) => typeof t.title !== "string")) fail("Every task needs a title.");

  const extra = Object.keys(data.docs).find((path) => path !== CONFIG_PATH);
  if (extra !== undefined) fail(`The file has an unexpected entry: ${extra}.`);
  const config = data.docs[CONFIG_PATH];
  if (!isRecord(config) || !Array.isArray(config.sprints)) fail("The file has no board settings or sprint list.");

  return data;
}

export function summarise(data) {
  const count = (name) => Object.keys(data.collections[name] || {}).length;
  return `${count("tasks")} tasks, ${data.docs[CONFIG_PATH].sprints.length} sprints, ${count("ideas")} ideas and ${count("comments")} comments`;
}
