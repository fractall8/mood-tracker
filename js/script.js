// Для цього практикуму я обрав Vue, бо ще з ним не працював, а React використовую вже давно.

// Практикум 13, варіант 3. Обрано hash-маршрутизацію, щоб переходи працювали
// і при відкритті index.html через file://.

// Адреса мок-API: коментарі JSONPlaceholder трактуємо як записи настрою
// (name — заголовок запису, body — текст нотатки, email — автор)
const API_URL = "https://jsonplaceholder.typicode.com/comments?postId=1";
const MOOD_ENTRIES_STORAGE_KEY = "moodEntries";
const MOOD_MIGRATED_KEY = "moodEntriesMigrated";
const MOOD_DB_NAME = "MoodTrackerDB";
const MOOD_DB_VERSION = 1;
const MOOD_STORE_NAME = "moodEntries";
const MOOD_CHART_LIMIT = 7;
const MOOD_CHART_ANIMATION_MS = 600;

/**
 * @typedef {object} MoodEntryData
 * @property {number} id Унікальний послідовний номер запису.
 * @property {string} date Дата у форматі YYYY-MM-DD.
 * @property {number} mood Ціла оцінка настрою від 1 до 5.
 * @property {string} note Текст нотатки, який може бути порожнім.
 */

/** @returns {MoodEntryData[]} */
function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(MOOD_ENTRIES_STORAGE_KEY);
    if (raw === null) {
      return [];
    }

    const items = JSON.parse(raw);
    if (!Array.isArray(items)) {
      throw new TypeError("Очікувався масив записів настрою.");
    }

    const ids = new Set();
    for (const item of items) {
      if (
        !item ||
        !Number.isSafeInteger(item.id) ||
        item.id < 1 ||
        ids.has(item.id) ||
        typeof item.date !== "string" ||
        !Number.isInteger(item.mood) ||
        item.mood < 1 ||
        item.mood > 5 ||
        typeof item.note !== "string"
      ) {
        throw new TypeError("Збережений запис настрою має неправильні поля або повторний ID.");
      }
      ids.add(item.id);
    }
    return items;
  } catch (error) {
    console.error("Не вдалося прочитати записи настрою з localStorage:", error);
    return [];
  }
}

class MoodDatabaseOpenError extends Error {
  constructor(cause) {
    super(
      "Не вдалося відкрити сховище історії (IndexedDB). Перевірте, чи браузер дозволяє локальне зберігання для цієї сторінки, і перезавантажте її.",
      { cause }
    );
    this.name = "MoodDatabaseOpenError";
  }
}

// Відкриває базу й створює сховище з автоматичними ID під час оновлення схеми.
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MOOD_DB_NAME, MOOD_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MOOD_STORE_NAME)) {
        db.createObjectStore(MOOD_STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    throw new MoodDatabaseOpenError(error);
  });
}

// Чекаємо завершення всієї транзакції, перш ніж оновлювати історію.
async function withMoodStore(mode, operation) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(MOOD_STORE_NAME, mode);
      transaction.onabort = () => reject(transaction.error);

      const request = operation(transaction.objectStore(MOOD_STORE_NAME));
      transaction.oncomplete = () => resolve(request?.result);
    });
  } finally {
    db.close();
  }
}

// Додає запис і повертає ID, який IndexedDB генерує, якщо його не передано.
function addItem(item) {
  return withMoodStore("readwrite", (store) => store.add(item));
}

// Читає всі записи історії в транзакції лише для читання.
function getAllItems() {
  return withMoodStore("readonly", (store) => store.getAll());
}

// Зберігає зміни запису за його поточним ID.
function updateItem(item) {
  return withMoodStore("readwrite", (store) => store.put(item));
}

// Видаляє зі сховища запис за його ID.
function deleteItem(id) {
  return withMoodStore("readwrite", (store) => store.delete(id));
}

// Переносить записи з localStorage в порожнє сховище й позначає міграцію завершеною.
async function migrateLocalStorage() {
  const items = loadFromLocalStorage();
  if (items.length === 0 || localStorage.getItem(MOOD_MIGRATED_KEY) === "true") {
    return;
  }

  // Перевірка й перенесення в одній транзакції, щоб паралельні запуски не дублювали дані.
  await withMoodStore("readwrite", (store) => {
    const count = store.count();
    count.onsuccess = () => {
      if (count.result === 0) {
        for (const item of items) {
          store.add(item);
        }
      }
    };
  });

  localStorage.setItem(MOOD_MIGRATED_KEY, "true");
}

console.log("script.js підключено");

// Рахує циклом суму оцінок, виводить підсумок у консоль і повертає середній настрій
const getAverageMood = (entries) => {
  let sum = 0;

  for (let i = 0; i < entries.length; i++) {
    sum += entries[i].mood;
  }

  const average = sum / entries.length;

  console.log("Кількість записів:", entries.length);
  console.log("Сума оцінок:", sum);
  console.log("Середній настрій:", average.toFixed(2));

  return average;
};

// Класифікує середній настрій: від 3 і вище — гарний тиждень, нижче — важкий
const classifyWeek = (average) => {
  if (average >= 3) {
    return "гарний тиждень";
  } else {
    return "важкий тиждень";
  }
};

// Довідник: числова оцінка настрою -> її текстова назва
const moodLabels = {
  1: "жахливий",
  2: "поганий",
  3: "нейтральний",
  4: "добрий",
  5: "чудовий",
};

// Повертає текстову назву рівня настрою за числовою оцінкою
const moodToLabel = (mood) => moodLabels[mood] ?? "невідомий";

// Довідник: текстова назва настрою -> клас оформлення картки
const labelToClass = {
  жахливий: "mood-awful",
  поганий: "mood-bad",
  нейтральний: "mood-neutral",
  добрий: "mood-good",
  чудовий: "mood-great",
};

const moodClass = (mood) => labelToClass[moodToLabel(mood)] ?? "mood-neutral";

// Малює кадр із нерухомою шкалою 1–5 і точками, що піднімаються від нижньої межі.
function drawMoodChart(context, entries, progress, colors) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  if (entries.length === 0) {
    return;
  }

  const left = 42;
  const right = width - 42;
  const top = 18;
  const bottom = height - 38;
  const yForMood = (mood) => bottom - (mood - 1) * (bottom - top) / 4;
  const { muted, accent, grid } = colors;

  context.font = "18px system-ui";
  context.fillStyle = muted;
  context.strokeStyle = grid;
  context.lineWidth = 1;
  context.textAlign = "right";
  context.textBaseline = "middle";
  context.beginPath();
  for (let mood = 1; mood <= 5; mood += 1) {
    const y = yForMood(mood);
    context.fillText(mood, left - 12, y);
    context.moveTo(left, y);
    context.lineTo(right, y);
  }
  context.stroke();

  const points = entries.map((entry, index) => ({
    x: entries.length === 1 ? width / 2 : left + index * (right - left) / (entries.length - 1),
    y: bottom + (yForMood(entry.mood) - bottom) * progress,
    label: entry.date.slice(5).split("-").reverse().join("."),
  }));

  context.strokeStyle = accent;
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) {
    context.lineTo(point.x, point.y);
  }
  context.stroke();

  context.textAlign = "center";
  for (const { x, y, label } of points) {
    context.fillStyle = accent;
    context.beginPath();
    context.arc(x, y, 5, 0, 2 * Math.PI);
    context.fill();

    context.fillStyle = muted;
    context.fillText(label, x, bottom + 20);
  }
}

const MoodEntry = {
  props: {
    date: { type: String, required: true },
    mood: {
      type: Number,
      required: true,
      validator: (value) => Number.isInteger(value) && value >= 1 && value <= 5,
    },
    note: { type: String, required: true },
    disabled: Boolean,
  },
  emits: ["change-mood", "delete-entry"],
  computed: {
    emoji() {
      return ["😣", "🙁", "😐", "🙂", "😄"][this.mood - 1];
    },
  },
  methods: {
    changeMood(event) {
      this.$emit("change-mood", Number(event.target.value));
    },
  },
  template: `
    <article class="card" :data-mood="mood">
      <h3>
        {{ date }}
        <span role="img" :aria-label="'Настрій ' + mood + ' з 5'">{{ emoji }}</span>
      </h3>
      <p>{{ note }}</p>
      <label class="card__rating">
        Змінити оцінку
        <select :value="mood" :disabled="disabled" @change="changeMood">
          <option v-for="rating in 5" :key="rating" :value="rating">{{ rating }}</option>
        </select>
      </label>
      <button
        type="button"
        class="card__delete"
        :disabled="disabled"
        :aria-label="'Видалити запис за ' + date"
        @click="$emit('delete-entry')"
      >
        Видалити запис
      </button>
      <slot></slot>
    </article>
  `,
};

const moodApp = Vue.createApp({
  components: { MoodEntry },
  data() {
    return {
      moodEntries: [],
      selectedEntryId: null,
      entriesBusy: true,
      entriesReady: false,
      entriesError: "",
      moodChartAnimating: false,
      moodChartReducedMotion: false,
      apiEntries: [],
      apiLoading: false,
      apiStatus: "",
      apiError: "",
    };
  },
  computed: {
    entriesDisabled() {
      return this.entriesBusy || !this.entriesReady;
    },
    historyEntries() {
      if (this.selectedEntryId === null) {
        return this.moodEntries;
      }
      const entry = this.moodEntries.find((item) => item.id === this.selectedEntryId);
      return entry ? [entry] : [];
    },
    // Відбирає останні записи за датою. За однакових дат порядок визначає ID.
    moodChartEntries() {
      return [...this.moodEntries]
        .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
        .slice(-MOOD_CHART_LIMIT);
    },
    moodChartDescription() {
      const ratings = this.moodChartEntries.map(({ date, mood }) => `${date} — ${mood} з 5`);
      return `Графік динаміки настрою. ${ratings.join(", ")}`;
    },
    moodScale() {
      const counts = [0, 0, 0, 0, 0];
      for (const entry of this.moodEntries) {
        counts[entry.mood - 1] += 1;
      }
      return counts.map((count, index) => {
        const mood = index + 1;
        return { mood, count, label: moodToLabel(mood) };
      }).reverse();
    },
    lastEntryDate() {
      return this.moodEntries.reduce((latest, entry) => (
        entry.date > latest ? entry.date : latest
      ), "");
    },
    averageMoodSummary() {
      if (this.moodEntries.length === 0) {
        return "—";
      }

      const average = getAverageMood(this.moodEntries);
      const label = moodToLabel(Math.round(average));
      return `${average.toFixed(2)} — ${label} (${classifyWeek(average)})`;
    },
  },
  watch: {
    // Запускає анімацію лише тоді, коли оновлення історії змінює точки графіка.
    moodChartEntries(entries, previousEntries) {
      const chartChanged = entries.length !== previousEntries.length || entries.some((entry, index) => {
        const previous = previousEntries[index];
        return entry.id !== previous.id || entry.date !== previous.date || entry.mood !== previous.mood;
      });
      if (chartChanged) {
        this.animateMoodChart(entries);
      }
    },
  },
  methods: {
    moodClass,
    stopMoodChartAnimation() {
      if (this.moodChartFrame !== null) {
        cancelAnimationFrame(this.moodChartFrame);
        this.moodChartFrame = null;
      }
      this.moodChartAnimating = false;
    },
    toggleMoodChartAnimation() {
      this.animateMoodChart(this.moodChartEntries, !this.moodChartAnimating);
    },
    updateMoodChartMotionPreference({ matches }) {
      this.moodChartReducedMotion = matches;
      if (matches && this.moodChartAnimating) {
        this.animateMoodChart(this.moodChartEntries, false);
      }
    },
    animateMoodChart(entries, animate = true) {
      this.stopMoodChartAnimation();
      const context = this.moodChartContext;
      if (!context) {
        return;
      }

      const styles = getComputedStyle(context.canvas);
      const colors = {
        muted: styles.getPropertyValue("--muted").trim(),
        accent: styles.getPropertyValue("--accent").trim(),
        grid: styles.getPropertyValue("--border-subtle").trim(),
      };
      if (entries.length === 0 || !animate || this.moodChartReducedMotion) {
        drawMoodChart(context, entries, 1, colors);
        return;
      }

      // Прогрес залежить від часу, тому тривалість однакова за різної частоти кадрів.
      let startTime;
      const drawFrame = (timestamp) => {
        startTime ??= timestamp;
        const progress = Math.min((timestamp - startTime) / MOOD_CHART_ANIMATION_MS, 1);
        const easedProgress = 1 - (1 - progress) ** 3;
        drawMoodChart(context, entries, easedProgress, colors);

        if (progress < 1) {
          this.moodChartFrame = requestAnimationFrame(drawFrame);
        } else {
          this.moodChartFrame = null;
          this.moodChartAnimating = false;
        }
      };

      this.moodChartAnimating = true;
      this.moodChartFrame = requestAnimationFrame(drawFrame);
    },
    async loadEntries() {
      try {
        await migrateLocalStorage();
        this.moodEntries = await getAllItems();
        this.entriesReady = true;
      } catch (error) {
        this.entriesError = error instanceof MoodDatabaseOpenError
          ? error.message
          : "Не вдалося завантажити історію настрою. Перезавантажте сторінку.";
        console.error("Не вдалося завантажити записи з IndexedDB:", error);
      } finally {
        this.entriesBusy = false;
      }
    },
    async changeEntries(write) {
      if (this.entriesDisabled) {
        return false;
      }
      this.entriesBusy = true;
      this.entriesError = "";

      let saved = false;
      try {
        await write();
        saved = true;
        this.moodEntries = await getAllItems();
      } catch (error) {
        if (saved) {
          this.entriesReady = false;
          this.entriesError = "Зміну збережено. Перезавантажте сторінку, щоб оновити історію.";
        } else {
          this.entriesError = error instanceof MoodDatabaseOpenError
            ? error.message
            : "Не вдалося зберегти зміну. Спробуйте ще раз.";
        }
        console.error("Помилка операції з IndexedDB:", error);
      } finally {
        this.entriesBusy = false;
      }
      return saved;
    },
    updateMood(id, mood) {
      const entry = this.moodEntries.find((item) => item.id === id);
      if (entry && entry.mood !== mood) {
        return this.changeEntries(() => updateItem({ ...entry, mood }));
      }
    },
    removeEntry(id) {
      return this.changeEntries(() => deleteItem(id));
    },
    async loadData() {
      this.apiLoading = true;
      this.apiStatus = "";
      this.apiError = "";

      try {
        const response = await fetch(API_URL);
        if (!response.ok) {
          throw new Error(
            `Сервер повернув помилку ${response.status} ${response.statusText} для ${API_URL}`
          );
        }

        const data = await response.json();
        console.log("Отримано з API:", data);

        // API не має оцінки настрою, тому використовуємо нейтральну оцінку 3.
        this.apiEntries = data.map((item) => ({
          id: item.id,
          date: item.name,
          mood: 3,
          note: item.body,
          author: item.email,
        }));
        this.apiStatus = `Завантажено записів: ${this.apiEntries.length}`;
      } catch (error) {
        this.apiError = "Записи тимчасово недоступні. Натисніть «Оновити», щоб спробувати ще раз.";
        console.error(`Не вдалося завантажити записи з ${API_URL}:`, error);
      } finally {
        this.apiLoading = false;
      }
    },
  },
  mounted() {
    this.moodChartContext = this.$refs.moodChart.getContext("2d");
    this.moodChartFrame = null;
    this.moodChartMotionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    this.updateMoodChartMotionPreference(this.moodChartMotionPreference);
    this.moodChartMotionPreference.addEventListener("change", this.updateMoodChartMotionPreference);
    this.loadEntries();
    this.loadData();
  },
  // Скасовує запланований кадр і відписується від системного налаштування руху.
  beforeUnmount() {
    this.stopMoodChartAnimation();
    this.moodChartMotionPreference.removeEventListener("change", this.updateMoodChartMotionPreference);
  },
}).mount("#mood-app");

const form = document.querySelector("#mood-form");

// Після запису в IndexedDB та оновлення історії очищаємо форму.
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const date = form.querySelector("#mood-date").value;
  const mood = Number(form.querySelector("#mood-level").value);
  const note = form.querySelector("#mood-note").value.trim();

  const saved = await moodApp.changeEntries(() => addItem({ date, mood, note }));
  if (saved) {
    form.reset();
    updateNoteCounter();
  }
});

const moodInput = form.querySelector("#mood-level");

// Обробник input на полі настрою: власна перевірка понад min/max —
// значення поза 1–5 позначаємо через setCustomValidity, щоб браузер
// не дав надіслати форму й показав наше повідомлення
moodInput.addEventListener("input", () => {
  const value = moodInput.value;
  const mood = Number(value);

  // Порожнє поле лишаємо стандартній перевірці required
  if (value !== "" && (mood < 1 || mood > 5)) {
    moodInput.setCustomValidity("Оцінка настрою має бути від 1 до 5.");
  } else {
    moodInput.setCustomValidity("");
  }
});

const noteInput = form.querySelector("#mood-note");
const noteCounter = document.querySelector("#note-counter");

// Оновлює лічильник: скільки символів ще можна ввести до maxlength
const updateNoteCounter = () => {
  const remaining = noteInput.maxLength - noteInput.value.length;
  noteCounter.textContent = `Залишилось символів: ${remaining}`;
};

// Обробник input на полі коментаря: оновлює лічильник на кожне натискання
noteInput.addEventListener("input", updateNoteCounter);

const routeView = document.querySelector("[data-route-view]");
const navigationLinks = document.querySelectorAll(".site-nav [data-link]");

// Зіставляє шляхи після # з функціями показу сторінок. :id позначає ID запису.
const routes = [
  { path: "/", view: () => showPage("home", "#/") },
  { path: "/history", view: () => showPage("history", "#/history") },
  { path: "/stats", view: () => showPage("stats", "#/stats") },
  {
    path: "/history/:id",
    view: ({ id }) => showPage("history", "#/history", /^\d+$/.test(id) ? Number(id) : NaN),
  },
];

function matchRoute(path) {
  if (!path.startsWith("/")) {
    return null;
  }

  let segments;
  try {
    segments = path.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  for (const route of routes) {
    const pattern = route.path.split("/").filter(Boolean);
    if (pattern.length !== segments.length) {
      continue;
    }

    const params = {};
    const matches = pattern.every((part, index) => {
      if (part.startsWith(":")) {
        params[part.slice(1)] = segments[index];
        return true;
      }
      return part === segments[index];
    });
    if (matches) {
      return { view: route.view, params };
    }
  }
  return null;
}

// Зберігаємо змонтовані блоки, щоб навігація не скидала введені дані форми.
function showPage(page, activeHash = null, entryId = null) {
  moodApp.selectedEntryId = entryId;
  for (const section of routeView.querySelectorAll("[data-route-page]")) {
    section.hidden = section.dataset.routePage !== page;
  }

  for (const link of navigationLinks) {
    if (link.hash === activeHash) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function renderRoute() {
  const route = matchRoute(location.hash.slice(1) || "/");
  if (route) {
    route.view(route.params);
  } else {
    showPage("not-found");
  }
}

document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return;
  }

  const link = event.target.closest("a[data-link]");
  if (link) {
    event.preventDefault();
    location.hash = link.hash;
  }
});

window.addEventListener("hashchange", renderRoute);
renderRoute();
