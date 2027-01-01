// THE BEHAVIOR for My Todo List: what happens when you add, tick, delete or set a time.
// Linked from the bottom of index.html, so it runs after the page's content exists.

const form = document.getElementById("add-form");
const input = document.getElementById("new-task");
const list = document.getElementById("task-list");
const emptyMessage = document.getElementById("empty-message");
const saveWarning = document.getElementById("save-warning");
const clearButton = document.getElementById("clear-completed");
const themeSwitch = document.getElementById("theme-switch");
const themeColor = document.querySelector('meta[name="theme-color"]');

// Load saved tasks from this browser (or start with an empty list).
// Anything that doesn't look like a task is skipped, so odd saved data can't break the page.
function load() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem("my-tasks"));
  } catch (e) {
    saved = null;
  }
  if (!Array.isArray(saved)) return [];
  return saved.filter(function (task) {
    return task !== null && typeof task === "object" && typeof task.text === "string";
  });
}

// Make a new id: a short code that's different for every task
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Every task has its own id, so it can be found again even if the list changes
// in another tab, or two tasks have the same words. Tasks saved before ids
// existed get one here, and the list is saved so every tab uses the same ids.
function addMissingIds() {
  let added = false;
  tasks.forEach(function (task) {
    if (!task.id) {
      task.id = newId();
      added = true;
    }
  });
  if (added) save();
}

// Save tasks in this browser so they are remembered next time.
// If saving fails, show a warning so tasks aren't lost by surprise.
let savingWorks = true;
function save() {
  try {
    localStorage.setItem("my-tasks", JSON.stringify(tasks));
    savingWorks = true;
    saveWarning.style.display = "none";
  } catch (e) {
    savingWorks = false;
    saveWarning.style.display = "block";
  }
}

// Pick up the latest saved list, which may have been changed in another tab or window.
// Skipped if saving isn't working here: then the saved copy is out of date,
// and the list on this page is the one to keep.
function reload() {
  if (savingWorks) {
    tasks = load();
    addMissingIds();
  }
}

// Find where a task is in the list now, by its id. Gives -1 if it's no longer there
// (for example, it was deleted in another tab).
function findTask(id) {
  return tasks.findIndex(function (t) { return t.id === id; });
}

let tasks = load();
addMissingIds();

// ---- Dates and times ----
// A task's time is saved as text like "2026-12-15T14:00", in this device's local time.

// Does this text look like a real date and time, such as "2026-12-15T14:00"?
// The year must have 4 digits from 1000 on, the day must exist in that month
// (no 31 February), and nothing may follow the time, so typing mistakes aren't saved.
function isTime(when) {
  const m = typeof when === "string" &&
    when.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(:\d{2}(\.\d+)?)?$/);
  if (!m) return false;
  const n = m.slice(1, 6).map(Number);
  if (n[0] < 1000 || n[3] > 23 || n[4] > 59) return false;
  const day = new Date(n[0], n[1] - 1, n[2]);
  return day.getFullYear() === n[0] && day.getMonth() === n[1] - 1 && day.getDate() === n[2];
}

// Does this task have a proper date and time?
function hasTime(task) {
  return isTime(task.when);
}

// "2026-12-15T14:00" → a date the browser understands (in local time)
function toDate(when) {
  const n = when.match(/\d+/g).map(Number);
  return new Date(n[0], n[1] - 1, n[2], n[3], n[4]);
}

// A date → "2026-12-15T14:00"
function toWhen(date) {
  const two = function (x) { return String(x).padStart(2, "0"); };
  return date.getFullYear() + "-" + two(date.getMonth() + 1) + "-" + two(date.getDate()) +
    "T" + two(date.getHours()) + ":" + two(date.getMinutes());
}

// "2026-12-15T14:00" → "Tue, Dec 15, 2:00 PM" (written the way this device's language does).
// The year is added when it isn't this year, so a mistyped year is easy to spot.
function niceTime(when) {
  const date = toDate(when);
  const options = {
    weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit"
  };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return date.toLocaleString(undefined, options);
}

// A link that opens Google Calendar with this task filled in as a 1-hour event.
// The hour is added to the clock time itself (worked out as if in UTC, which has no
// clock changes), so the night the clocks go back or forward can't change its length.
function googleLink(task) {
  const n = task.when.match(/\d+/g).map(Number);
  const start = new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4]));
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const forGoogle = function (date) {
    return date.toISOString().slice(0, 16).replace(/[-:]/g, "") + "00";
  };
  return "https://www.google.com/calendar/render?action=TEMPLATE" +
    "&text=" + encodeURIComponent(task.text) +
    "&dates=" + forGoogle(start) + "/" + forGoogle(end) +
    "&ctz=" + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone) +
    "&details=" + encodeURIComponent("From My Todo List");
}

// Which task's date-and-time box is open (null when none is), the time picked in it so
// far, and whether its "please choose" message is showing. That way nothing is lost if
// the list is redrawn (for example by another tab) before Save is pressed.
let editingId = null;
let editingValue = null;
let editingProblem = false;

function openEditor(id) {
  editingId = id;
  editingValue = null;
  editingProblem = false;
  show();
}

function closeEditor() {
  editingId = null;
  editingValue = null;
  editingProblem = false;
  show();
}

// Put keyboard focus on one of a task's controls after the list is redrawn.
// "kind" says which: "tick", "calendar", "delete", "link", "picker", "save", "remove"
// or "cancel" (each control is marked with data-kind).
function focusInRow(id, kind) {
  const row = Array.from(list.children).find(function (li) {
    return li.dataset.id === String(id);
  });
  const control = row && row.querySelector('[data-kind="' + kind + '"]');
  if (control) control.focus();
}

// The box for choosing a task's date and time
function makeEditor(task) {
  const box = document.createElement("div");
  box.className = "when-editor";

  const picker = document.createElement("input");
  picker.type = "datetime-local";
  picker.dataset.kind = "picker";
  picker.setAttribute("aria-label", "Date and time for: " + task.text);
  if (editingValue !== null) {
    picker.value = editingValue;   // what was picked before the list was redrawn
  } else if (hasTime(task)) {
    picker.value = task.when.slice(0, 16);
  } else {
    const next = new Date();   // start at the next whole hour
    next.setHours(next.getHours() + 1, 0, 0, 0);
    picker.value = toWhen(next);
  }
  picker.addEventListener("input", function () { editingValue = picker.value; });
  picker.addEventListener("change", function () { editingValue = picker.value; });

  // Shown if Save is pressed without a proper date and time.
  // role="alert" makes screen readers read it out as soon as it appears.
  const problem = document.createElement("div");
  problem.className = "when-problem";
  problem.setAttribute("role", "alert");
  problem.textContent = "Please choose a full date and time (with a 4-digit year).";
  problem.hidden = !editingProblem;

  // Change this task's time (or remove it when "when" is null), then close the box
  function setTime(when) {
    reload();
    const position = findTask(task.id);
    if (position !== -1) {
      if (when) tasks[position].when = when;
      else delete tasks[position].when;
    }
    editingId = null;
    editingValue = null;
    editingProblem = false;
    save();
    show();
    focusInRow(task.id, "calendar");
  }

  const saveButton = document.createElement("button");
  saveButton.className = "save";
  saveButton.dataset.kind = "save";
  saveButton.textContent = "Save";
  saveButton.addEventListener("click", function () {
    const when = picker.value.slice(0, 16);
    if (isTime(when)) {
      setTime(when);
    } else {
      editingProblem = true;
      problem.hidden = false;
      picker.focus();
    }
  });
  box.append(picker, saveButton);

  if (hasTime(task)) {
    const removeButton = document.createElement("button");
    removeButton.className = "remove";
    removeButton.dataset.kind = "remove";
    removeButton.textContent = "Remove time";
    removeButton.addEventListener("click", function () { setTime(null); });
    box.appendChild(removeButton);
  }

  const cancelButton = document.createElement("button");
  cancelButton.dataset.kind = "cancel";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", function () {
    closeEditor();
    focusInRow(task.id, "calendar");
  });
  box.append(cancelButton, problem);

  return box;
}

// If the list is changed in another tab, pick up those changes here
// (and light or dark mode, if it was switched there)
window.addEventListener("storage", function (event) {
  if (event.key === "my-tasks") {
    reload();
    show();
  }
  if (event.key === "my-theme") applyTheme();
});

// If this page comes back with the Back button, it may be showing an old list
// (or the old light or dark mode)
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    reload();
    show();
    applyTheme();
  }
});

// Redraw the list on the page
function show() {
  // Remember which control had keyboard focus, so it can be put back after redrawing
  // (after ticking a task, or when another tab changes the list)
  const focused = document.activeElement;
  const focusedRow = focused && list.contains(focused) ? focused.closest("li") : null;
  const focusedId = focusedRow ? focusedRow.dataset.id : null;
  const focusedKind = focusedRow ? focused.dataset.kind : null;

  list.innerHTML = "";
  tasks.forEach(function (task) {
    const item = document.createElement("li");
    item.dataset.id = task.id;
    if (task.done) item.className = "done";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.kind = "tick";
    checkbox.checked = task.done;
    checkbox.addEventListener("change", function () {
      // Start from the latest saved list, so changes made in another tab aren't lost
      reload();
      const position = findTask(task.id);
      if (position !== -1) tasks[position].done = checkbox.checked;
      save();
      show();
    });

    const text = document.createElement("span");
    text.textContent = task.text;

    const deleteButton = document.createElement("button");
    deleteButton.className = "delete";
    deleteButton.dataset.kind = "delete";
    deleteButton.textContent = "✕";
    deleteButton.title = "Delete this task";
    deleteButton.setAttribute("aria-label", "Delete: " + task.text);
    deleteButton.addEventListener("click", function () {
      if (!confirm('Delete "' + task.text + '"?')) return;

      // While the question was on screen, the list may have been changed in another tab.
      // Wait a moment so the browser can catch up on those changes, then start again
      // from the latest saved list so they aren't lost.
      setTimeout(function () {
        reload();

        // Find the task again: it may have moved, or already been deleted in the other tab.
        const position = findTask(task.id);
        if (position !== -1) tasks.splice(position, 1);

        save();
        show();

        // Keep keyboard users where they were: on the next task's ✕, or the one before
        const nearby = list.children[position] || list.children[position - 1];
        if (nearby) nearby.querySelector('[data-kind="delete"]').focus();
      }, 0);
    });

    // Wrapping the box and words together means clicking the words ticks the box too
    const label = document.createElement("label");
    label.append(checkbox, text);

    // The 📅 button opens (or closes) the box for choosing a date and time
    const calendarButton = document.createElement("button");
    calendarButton.className = "calendar";
    calendarButton.textContent = "📅";
    calendarButton.title = "Set a date and time";
    calendarButton.dataset.kind = "calendar";
    calendarButton.setAttribute("aria-label", "Set a date and time for: " + task.text);
    calendarButton.setAttribute("aria-expanded", editingId === task.id ? "true" : "false");
    calendarButton.addEventListener("click", function () {
      if (editingId === task.id) {
        closeEditor();
        focusInRow(task.id, "calendar");
      } else {
        openEditor(task.id);
        focusInRow(task.id, "picker");
      }
    });

    item.append(label, calendarButton, deleteButton);

    // The date and time under the task, with a link to add it to Google Calendar
    if (hasTime(task)) {
      const when = document.createElement("div");
      when.className = "when";
      const link = document.createElement("a");
      link.href = googleLink(task);
      link.target = "_blank";
      link.rel = "noopener";
      link.dataset.kind = "link";
      link.textContent = "Add to Google Calendar";
      when.append(niceTime(task.when), link);
      item.appendChild(when);
    }

    if (editingId === task.id) item.appendChild(makeEditor(task));

    list.appendChild(item);
  });
  emptyMessage.style.display = tasks.length === 0 ? "block" : "none";
  // "Clear completed" only shows when at least one task is ticked
  if (clearButton) clearButton.hidden = !tasks.some(function (task) { return task.done; });

  if (focusedId !== null && focusedKind) focusInRow(focusedId, focusedKind);
}

// Add a new task when you press Return or click "Add"
form.addEventListener("submit", function (event) {
  event.preventDefault();
  const text = input.value.trim();
  if (text === "") return;
  // Start from the latest saved list, so changes made in another tab aren't lost
  reload();
  tasks.push({ id: newId(), text: text, done: false });
  input.value = "";
  save();
  show();
});

// Share the list on WhatsApp: opens WhatsApp with the list typed out,
// ready for you to pick who to send it to
document.getElementById("share-whatsapp").addEventListener("click", function () {
  if (tasks.length === 0) {
    alert("Your list is empty. Add a task first.");
    return;
  }
  let message = "My Todo List\n\n";
  tasks.forEach(function (task) {
    message += (task.done ? "✅ " : "⬜ ") + task.text;
    if (hasTime(task)) message += " (" + niceTime(task.when) + ")";
    message += "\n";
  });
  window.open("https://wa.me/?text=" + encodeURIComponent(message), "_blank");
});

// Delete all ticked tasks in one go, after asking first
function clearCompleted() {
  // Remember which tasks were ticked when the question was asked
  const ticked = tasks.filter(function (task) { return task.done; }).map(function (task) {
    return task.id;
  });
  if (ticked.length === 0) return;
  const count = ticked.length;
  if (!confirm("Delete " + count + " completed task" + (count === 1 ? "" : "s") + "?")) return;

  // As with the ✕: wait a moment so the browser can catch up on changes made in another
  // tab while the question was on screen, then start again from the latest saved list.
  setTimeout(function () {
    reload();

    // Only delete the tasks the question was about, and only if they are still ticked
    tasks = tasks.filter(function (task) {
      return !(task.done && ticked.includes(task.id));
    });

    save();
    show();

    // Keep keyboard users nearby: on this button if it's still showing (another tab
    // ticked more tasks meanwhile), otherwise on "Print list" next to it
    const printButton = document.querySelector("button.print");
    if (!clearButton.hidden) clearButton.focus();
    else if (printButton) printButton.focus();
  }, 0);
}

// A phone's saved offline copy can mix an older index.html (without this button) with
// this script, so only hook it up if the button is there. Then the rest still works.
if (clearButton) clearButton.addEventListener("click", clearCompleted);

// ---- Light and dark mode ----
// The choice is saved as "my-theme" (separate from the tasks), and a small script at the
// top of index.html uses it to pick the colours before the page is drawn.

const deviceDark = window.matchMedia("(prefers-color-scheme: dark)");
let unsavedTheme = null;   // a choice that couldn't be saved (e.g. in a private window)

// Use the saved choice. Without one, follow the device's own light/dark setting.
function applyTheme() {
  let theme = unsavedTheme;
  if (!theme) {
    try {
      theme = localStorage.getItem("my-theme");
    } catch (e) {
      theme = null;
    }
  }
  if (theme !== "dark" && theme !== "light") theme = deviceDark.matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  showTheme();
}

// Make the switch and the phone's top bar match the current mode
function showTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  if (themeSwitch) {
    themeSwitch.textContent = dark ? "☀️" : "🌙";
    themeSwitch.setAttribute("aria-checked", dark ? "true" : "false");
    themeSwitch.title = dark ? "Switch to light mode" : "Switch to dark mode";
  }
  if (themeColor) themeColor.content = dark ? "#1B201D" : "#3F6B4F";
}

// Tapping the switch flips between light and dark, and remembers the choice.
// (Skipped if the page has no switch, e.g. an older index.html saved on a phone.)
if (themeSwitch) themeSwitch.addEventListener("click", function () {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("my-theme", theme);
    unsavedTheme = null;
  } catch (e) {
    unsavedTheme = theme;   // can't save here: it still switches, just isn't remembered
  }
  document.documentElement.dataset.theme = theme;
  showTheme();
});

// If the device changes between light and dark while the app is open (for example at
// sunset), follow it, unless a choice was made with the switch. (Older phones can't tell
// us about the change, so this is skipped there.)
if (deviceDark.addEventListener) deviceDark.addEventListener("change", applyTheme);

applyTheme();

show();

// The phone-app extras only work on a real website, so they're skipped when the file
// is opened from Finder.
if (location.protocol.startsWith("http")) {
  // Start the offline helper (sw.js), so the app still opens without internet
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  // When running as a home-screen app, ask the phone to keep its saved tasks safe
  const installed = navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  if (installed && navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(function () {});
  }

  // In Safari on an iPhone or iPad (not the home-screen app), suggest adding the app
  // to the Home Screen first: the app has its own storage, separate from Safari's
  const appleDevice = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (appleDevice && navigator.standalone === false) {
    document.getElementById("install-tip").hidden = false;
  }
}
