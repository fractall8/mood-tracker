// Для цього практикуму я обрав Vue, бо ще з ним не працював, а React використовую вже давно.

// Адреса мок-API: коментарі JSONPlaceholder трактуємо як записи настрою
// (name — заголовок запису, body — текст нотатки, email — автор)
const API_URL = "https://jsonplaceholder.typicode.com/comments?postId=1";
const MOOD_ENTRIES_STORAGE_KEY = "moodEntries";
const MOOD_MIGRATED_KEY = "moodEntriesMigrated";
const MOOD_DB_NAME = "MoodTrackerDB";
const MOOD_DB_VERSION = 1;
const MOOD_STORE_NAME = "moodEntries";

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
    </article>
  `,
};

const moodApp = Vue.createApp({
  components: { MoodEntry },
  data() {
    return {
      moodEntries: [],
      entriesBusy: true,
      entriesReady: false,
      entriesError: "",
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
  methods: {
    moodClass,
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
    this.loadEntries();
    this.loadData();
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
