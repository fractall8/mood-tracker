// Для цього практикуму я обрав Vue, бо ще з ним не працював, а React використовую вже давно.

// Адреса мок-API: коментарі JSONPlaceholder трактуємо як записи настрою
// (name — заголовок запису, body — текст нотатки, email — автор)
const API_URL = "https://jsonplaceholder.typicode.com/comments?postId=1";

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
  },
  emits: ["change-mood"],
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
        <select :value="mood" @change="changeMood">
          <option v-for="rating in 5" :key="rating" :value="rating">{{ rating }}</option>
        </select>
      </label>
    </article>
  `,
};

const moodApp = Vue.createApp({
  components: { MoodEntry },
  data() {
    return {
      moodEntries: [
        { id: 1, date: "2026-09-09", mood: 4, note: "Продуктивний день, встиг усе заплановане." },
        { id: 2, date: "2026-09-10", mood: 3, note: "Нічого особливого не сталося." },
        { id: 3, date: "2026-09-11", mood: 5, note: "Зустрівся з друзями, чудовий вечір." },
        { id: 4, date: "2026-09-12", mood: 1, note: "Погано спав і посварився через дрібницю." },
        { id: 5, date: "2026-09-13", mood: 2, note: "Багато завдань і мало сну." },
        { id: 6, date: "2026-09-14", mood: 3, note: "Спокійний день без особливих подій." },
        { id: 7, date: "2026-09-15", mood: 5, note: "Крутий день." },
      ],
      apiEntries: [],
      apiLoading: false,
      apiStatus: "",
      apiError: "",
    };
  },
  computed: {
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
    updateMood(id, mood) {
      this.moodEntries = this.moodEntries.map((entry) =>
        entry.id === id ? { ...entry, mood } : entry
      );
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
    this.loadData();
  },
}).mount("#mood-app");

let nextMoodEntryId = moodApp.moodEntries.reduce((maxId, entry) => Math.max(maxId, entry.id), 0) + 1;
const form = document.querySelector("#mood-form");

// Обробник submit: скасовує перезавантаження сторінки, зчитує поля форми,
// додає новий запис у реактивний масив, очищає форму та скидає лічильник символів
form.addEventListener("submit", (event) => {
  event.preventDefault();

  const date = form.querySelector("#mood-date").value;
  const mood = Number(form.querySelector("#mood-level").value);
  const note = form.querySelector("#mood-note").value.trim();

  const newEntry = { id: nextMoodEntryId, date, mood, note };
  nextMoodEntryId += 1;

  moodApp.moodEntries.push(newEntry);

  console.log("Додано запис:", newEntry);
  console.log("Усього записів у масиві:", moodApp.moodEntries.length);

  form.reset();
  updateNoteCounter();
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
