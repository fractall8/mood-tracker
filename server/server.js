const http = require("node:http");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const moodEntries = require("./data/mood-entries.json");

const host = process.env.HOST ?? (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT ?? 3000);

// Роздаємо лише перелічені файли клієнта з кореня проєкту.
const staticFiles = new Map([
  ["/", { path: "index.html", type: "text/html" }],
  ["/index.html", { path: "index.html", type: "text/html" }],
  ["/css/style.css", { path: "css/style.css", type: "text/css" }],
  ["/js/script.js", { path: "js/script.js", type: "text/javascript" }],
]);

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

// Повертає всю демоісторію або останні N записів за параметром limit.
function sendMoodEntries(response, searchParams) {
  const rawLimit = searchParams.get("limit");
  if (rawLimit === null) {
    return sendJson(response, 200, moodEntries);
  }

  const limit = Number(rawLimit);
  if (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit < 1) {
    return sendJson(response, 400, { error: "Параметр limit має бути додатним цілим числом." });
  }

  // Демоісторія впорядкована від найдавнішого запису до найновішого.
  return sendJson(response, 200, moodEntries.slice(-limit));
}

const server = http.createServer(async (request, response) => {
  let url;
  try {
    url = new URL(request.url, `http://${host}`);
  } catch {
    return sendJson(response, 400, { error: "Некоректна адреса запиту." });
  }

  const file = staticFiles.get(url.pathname);
  const isMoodApi = url.pathname === "/api/mood-entries";
  if (!file && !isMoodApi) {
    return sendJson(response, 404, { error: "Ресурс не знайдено." });
  }
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return sendJson(response, 405, { error: "Метод запиту не підтримується." });
  }
  if (isMoodApi) {
    return sendMoodEntries(response, url.searchParams);
  }

  try {
    const body = await readFile(join(__dirname, "..", file.path));
    response.writeHead(200, { "Content-Type": `${file.type}; charset=utf-8` });
    response.end(body);
  } catch (error) {
    console.error("Помилка читання файлу:", error);
    sendJson(response, 500, { error: "Не вдалося завантажити файл." });
  }
});

server.listen(port, host, () => {
  console.log(`Трекер настрою: http://${host}:${server.address().port}/`);
});
