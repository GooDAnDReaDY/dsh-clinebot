# 📦 @goodandready/dsh-clinebot

<div align="center">

<h3>Нативное подключение провайдера ClineBot / ClinePass для DeepSeek Harness</h3>

<p><b>0.6.58</b> — релиз корректности и усиления безопасности: сериализованные записи настроек устраняют потерю изменений и не дают аккаунтам «замораживать» <code>contextWindow</code>; пустой ответ плана больше не стирает каталог моделей; исправлены failover потоковых ошибок, изображения tool-result и мультимодальный бюджет; клиент больше не ловит 429 на квотах и не оставляет поллеры после размонтирования; релизный тулинг реально проверяет дрейф бандла, бюджет пакета и санитизацию зеркала. Поддержка линий DSH 0.2.1/0.2.2/0.2.3 и 0.3.0 сохранена.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-clinebot"><img src="https://img.shields.io/npm/v/@goodandready/dsh-clinebot.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-clinebot.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-22%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<!-- Обязательная кнопка перехода на витрину всех проектов -->
<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/Все_проекты_автора-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="Все проекты автора"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>Если вам нравится этот плагин, поставьте ему звезду на GitHub</strong> — это покажет мне, что плагин вам полезен, и будет мотивировать меня развивать его дальше.
      <br><br>
      🐛 <strong>Если вы нашли баг или хотите предложить новый функционал</strong>, создайте issue на GitHub на любом языке — я рассмотрю ваше предложение и реализую полезные идеи в одной из следующих версий плагина.
    </td>
  </tr>
</table>

</div>

---

## ⚡ Обзор и решаемая проблема

**ClinePass** (`https://cline.bot`) — сервис единой фиксированной подписки, предоставляющий разработчикам повышенные лимиты (в 2–5 раз выше стандартных) на передовые open-weights модели программирования и рассуждений через единый OpenAI-совместимый интерфейс (`https://api.cline.bot/api/v1`).

Интеграция ClinePass в DeepSeek Harness (DSH) напрямую сопряжена со следующими сложностями:
1. **Отсутствие эндпоинта `/v1/models`**: запрос `GET /v1/models` к `api.cline.bot` возвращает `404 Not Found`, из-за чего динамический поиск моделей в DSH падает или оставляет список пустым.
2. **Специфический формат идентификаторов**: моделям требуется обязательный префикс `cline-pass/` (например, `cline-pass/deepseek-v4.1-flash`, `cline-pass/kimi-k3`).
3. **Отслеживание лимитов**: 5-часовые и недельные скользящие окна расхода токенов требуют прозрачной визуализации в интерфейсе.
4. **Безопасность ключей**: хранение API-токенов в открытых конфигурациях небезопасно.

Плагин **`@goodandready/dsh-clinebot`** решает эти задачи «из коробки»:
* 🚀 **Обновление в один клик**: Обновление плагина прямо из интерфейса DSH или через защищённый loopback-эндпоинт `/dsh-clinebot/update`.
* ⚡ **SWR-кэширование квот и здоровья**: Мгновенный ответ (<2 мс) на запросы статуса с фоновым обновлением данных без блокировки UI.
* 🔀 **Smart Quota-Aware Failover**: Автоматическая ротация аккаунтов в пуле при ошибках 429 и исчерпании квоты в стриме (с 30-секундной защитой от шторма; текущий запрос не повторяется, последующие запросы сразу идут через следующий аккаунт).
* 🖥️ **Страница конфигурации плагина**: откройте установленный ClineBot и перейдите в настройки плагина. Там имя учётных данных, модели, квота и аккаунты. Отдельного пункта бокового меню нет.
* 🔄 **Динамическая синхронизация моделей подписки**: список моделей берётся из `GET /api/v1/users/me/plan`, затем сверяется с `GET /api/v1/ai/cline/recommended-models` и `GET /api/v1/ai/cline/models` ради реального контекста, лимита вывода, зрения и reasoning. В DSH регистрируются только модели тарифа; встроенный каталог остаётся fallback при недоступности API, а лимит вывода ограничивается окном так, чтобы compaction всегда помещался.
* ⚠️ **Предупреждения об исчерпании квоты**: баннеры предупреждения при достижении 80% (внимание) и 95% (исчерпано) 5-часового лимита с таймером сброса.
* 📈 **Метрики сессии**: Учет реального трафика DSH-чатов через провайдер ClineBot с момента запуска (успешные, прерванные и ошибочные запросы, токены prompt/completion, задержка стрима).
* 📊 **Дашборд лимитов подписки (Usage)**: наглядные прогресс-бары расхода 5-часового и недельного скользящего окна из официального API `GET /users/me/plan/usage-limits`.
* 🔑 **Сохранение ключа прямо из UI**: поле ввода ключа с маскировкой; сохранение напрямую в системный сервис `credentials` (`~/.dsh/.credentials.yaml`) без ручной правки файлов на сервере.
* 🎯 **Управление моделями в пикере**: включение/выключение отображения конкретных моделей в диалогах чата.
* 💬 **Слэш-команда `/cline` в чате**: просмотр остатка квот, предупреждений, статистики сессии, задержки и активной модели прямо из чата.

---

## 🏛️ Архитектура

```mermaid
graph LR
    subgraph UI [Интерфейс DSH]
        Page["Отдельная страница (Настройки -> ClineBot)"]
        QuotaBar["Прогресс-бары 5h и недельного лимита + Баннер предупреждений"]
        KeyInput["Ввод и сохранение API-ключа"]
        ModelPick["Динамическая синхронизация моделей и пикер"]
        StatsCard["Метрики и статистика текущей сессии"]
    end

    subgraph PluginHost [Хост-часть dsh-clinebot]
        HttpEndpoints["API: /dsh-clinebot/*"]
        ClientCore["lib/cline-client.js"]
        ModelCatalog["lib/models.js (Встроенные + Динамические из плана)"]
        SlashCmd["Слэш-команда: /cline"]
    end

    subgraph DSHCore [Сервисы DSH]
        Credentials["Сервис credentials (~/.dsh/.credentials.yaml)"]
    end

    subgraph Upstream [Сервер Cline]
        ClinePass["api.cline.bot/api/v1/chat/completions"]
        ClineQuota["api.cline.bot/api/v1/users/me/plan/usage-limits"]
        ClinePlan["api.cline.bot/api/v1/users/me/plan"]
    end

    Page -->|GET /status & /usage| HttpEndpoints
    KeyInput -->|POST /save-key| HttpEndpoints
    ModelPick -->|POST /models/sync| HttpEndpoints
    HttpEndpoints --> Credentials
    HttpEndpoints --> ClientCore
    ClientCore --> ModelCatalog
    ClientCore -->|Чат| ClinePass
    ClientCore -->|Квоты| ClineQuota
    ClientCore -->|Тарифный план| ClinePlan
```

---

## ✨ Структура модулей и возможности

* **`lib/models.js` / `lib/model-capacity.js` / `lib/model-catalog.js`**: динамический каталог моделей подписки и встроенных шаблонов с уровнями рассуждения (`Off` / `Low` / `Medium` / `High` / `Max`), контекстными лимитами, пользовательскими моделями (`customModels`) и парсингом тарифа (`parsePlanIncludedModels`, `getAllModels`, `getDynamicModels`). Модуль capacity хранит таблицу ClinePass и ограничивает вывод окном; catalog сводит `clinePass`-фид с `/ai/cline/models` по последнему сегменту id.
* **`lib/adapter-messages.js`**: изображения из tool-result передаются следующим user-сообщением (OpenAI-совместимые шлюзы не принимают image parts внутри `tool`), а неразрешённые вложения сохраняют текстовый placeholder.
* **Цены и модели**: кнопка **Ping** у модели вызывает `POST /models/probe` и показывает TTFT; кнопка **Применить видимость** сохраняет выбор видимых моделей и фильтр тарифа через `POST /models/visible`. Публичные цены могут автоматически подгружаться из models.dev для новых моделей; это отключается переключателем `priceAutoSync` (или `priceAutoSync: false`), ручная синхронизация остаётся доступной.
* **Расширенные настройки модели**: редактор строки модели задаёт image input, temperature, top_p и stop sequences. Значения хранятся в `modelContextOverrides` / `customModels`, переживают синхронизацию тарифа, применяются только если DSH не передал своё значение, и очищаются пустым полем.
* **`lib/cline-client.js`**:
  * `fetchUsageLimits`: параллельный опрос `GET /users/me/plan/usage-limits`, `GET /users/me/plan` и `GET /users/me` с кэшированием в памяти.
  * `sessionStats` / `recordSessionRequest`: счетчики сессии (запросы, токены, задержка, время).
  * `saveCredentialKey`: атомарная запись ключей в `~/.dsh/.credentials.yaml`.
  * `smokeChat`: замер задержки и тестовый пинг с фиксацией статистики.
* **`lib/index.js`**: сервис Cordis, регистрация системных маршрутов (включая `/dsh-clinebot/models/sync`), расчет порогов предупреждения квоты и слэш-команды `/cline`.
* **`lib/client.js`**: нативная секция настроек `settings.section` (order 30), индикатор квоты в футере сайдбара, панель квот/аналитики (`main`, модальный fallback) и бейдж стоимости сессии в композере.

---

## Требования

- **DSH** `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0` (линии `0.2.1`, `0.2.2`, `0.2.3`, `0.3.0` и `0.4.0-alpha.1`).
- **Node.js** 22+ (сам DSH 0.2.3-alpha.2 требует Node 24.22.3+).
- Подписка **ClinePass и API-ключ**. ClineBot регистрируется напрямую в `ctx.llm`; отдельного transport-переключателя или loopback-прокси нет.

## 📦 Установка

```bash
dsh plugin --profile web add @goodandready/dsh-clinebot
```

Перезапустите экземпляр DeepSeek Harness и обновите вкладку в браузере.

---

## 💬 Слэш-команда `/cline` в чате

В любой сессии чата введите команду `/cline` для проверки остатка лимитов, предупреждений и статистики:

```text
### 🤖 ClinePass Status (ClinePass)
* Пинг хоста: ✅ 210 мс
* Активный ключ: CLINEBOT_API_KEY (credentials)
* Модель по умолчанию: `cline-pass/deepseek-v4.1-flash`

⏱ 5-часовое окно: [████░░░░░░] 42% (сброс: 18:00)
📅 Недельное окно: [██████░░░░] 60% (сброс: 08.09)
* Аккаунт: `developer@example.com`

📈 Статистика текущей сессии:
* Запросов: 14 вызовов
* Токены: ~8,450 (Промпт: 6,100 | Ответ: 2,350)
* Задержка последнего ответа: 210 мс
```

---

## ⚙️ Конфигурация (Настройки DSH и Web UI)

В DeepSeek Harness 0.2.x, 0.3.x и 0.4.x (плагин поддерживает `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0`) настройки управляются через карточку в Web UI или `PUT /dsh-clinebot/config`, а секретные ключи безопасно хранятся в DSH Credentials (`~/.dsh/.credentials.yaml`).

```yaml
dsh-clinebot:
  enabled: true
  baseUrl: https://api.cline.bot/api/v1
  apiKeyEnv: CLINEBOT_API_KEY
  defaultModel: your-default-model
  disabledModels: []
  customModels: []
  modelReasoningDefaults:
    your-reasoning-model: high
  modelContextOverrides:
    - modelId: cline-pass/kimi-k3
      contextLength: 1000000
      maxTokens: 65536
      input: [text, image]
      temperature: 0.2
      topP: 0.9
      stop: ["END"]
  statsPath: ~/.dsh/clinebot-stats.json
  statsRetentionDays: 95
  dailyBudgetUsd: 0
  monthlyBudgetUsd: 0
  timeoutMs: 15000
  retryMaxRetries: 3
  smokeTimeoutMs: 25000
  streamIdleTimeoutMs: 30000
  accounts:
    - label: Team Key
      apiKeyEnv: CLINEBOT_API_KEY_2
```

### Параметры конфигурации

| Параметр | Тип | По умолчанию | Описание |
|:---|:---|:---|:---|
| `enabled` | `boolean` | `true` | Включение моста провайдера ClineBot в DSH |
| `baseUrl` | `string` | `"https://api.cline.bot/api/v1"` | Базовый URL OpenAI-совместимого API ClinePass |
| `apiKeyEnv` | `string` | `"CLINEBOT_API_KEY"` | Имя переменной / ключа в хранилище credentials |
| `defaultModel` | `string` | `"cline-pass/deepseek-v4.1-flash"` | Модель, выбираемая по умолчанию для чата и smoke-тестов |
| `disabledModels` | `array` | `[]` | Список отключённых моделей (новые модели подписки включаются автоматически) |
| `customModels` | `array` | `[]` | Пользовательские модели шлюза (`[{ id, name, contextLength, maxTokens, category, isReasoning, input }]`) |
| `modelReasoningDefaults` | `object` | `{}` | Значения thinking effort по умолчанию для моделей (`low`, `medium`, `high`, `max`) |
| `modelContextOverrides` | `array` | `[]` | Переопределения контекста, модальностей и sampling по модели (`[{ modelId, contextLength, maxTokens, input, temperature, topP, stop }]`); `topP` — дефолт плагина, так как в DSH нет `top_p` |
| `statsPath` | `string` | `"~/.dsh/clinebot-stats.json"` | Путь к файлу персистентной аналитики использования токенов |
| `statsRetentionDays` | `number` | `95` | Срок хранения дневной/часовой/сессионной телеметрии; 0 — хранить всё |
| `dailyBudgetUsd` | `number` | `0` | Опциональный дневной лимит оценочных трат; 0 отключает |
| `monthlyBudgetUsd` | `number` | `0` | Опциональный месячный лимит оценочных трат; 0 отключает |
| `accounts` | `array` | `[]` | Дополнительные аккаунты для ротации квоты и failover (`[{ label, apiKeyEnv }]`) |
| `activeAccount` | `string` | `""` | Принудительно закреплённый аккаунт (пусто для автоматического выбора least-used) |
| `timeoutMs` | `number` | `15000` | Таймаут HTTP-запросов (мс) |
| `retryMaxRetries` | `number` | `3` | Автоматические повторы после ошибки запроса к модели (0 отключает); rate-limit, transport, provider и stream-idle |
| `smokeTimeoutMs` | `number` | `25000` | Таймаут тестового пинга инференса (мс) |
| `streamIdleTimeoutMs` | `number` | `30000` | Таймаут ожидания между чанками SSE-потока (мс) |
| `enabledModels` | `array` | *(устарело)* | Только для чтения в public config; отклоняется при `PUT /config` в пользу `disabledModels` |
| `dynamicModels` | `array` | `[]` | Динамические модели, автоматически синхронизированные из тарифа |

---

## 🌐 Маршруты HTTP API

Все маршруты регистрируются с префиксом `/dsh-clinebot/*` и защищены от межсайтовых запросов (разрешены same-origin и loopback). Управляющие эндпоинты ограничены лимитом 256 КиБ:

### Управляющие эндпоинты (макс. 256 КиБ)
* `GET /dsh-clinebot/status` — Текущее состояние провайдера, активный аккаунт, квоты и статистика сессий.
* `GET /dsh-clinebot/config` — Диагностический маршрут, возвращающий открытую конфигурацию (без секретов).
* `PUT /dsh-clinebot/config` — Обновление параметров конфигурации (неизвестные поля и устаревший `enabledModels` отклоняются с `400`). Пользовательские модели задаются здесь же через `customModels`; отдельного маршрута для них нет.
* `POST /dsh-clinebot/save-key` — Сохранение ключа в сервис credentials DSH под именем `CLINEBOT_API_KEY*`.
* `POST /dsh-clinebot/key/verify` — Проверка API-ключа на сервере `api.cline.bot` с возвратом email и тарифа.
* `POST /dsh-clinebot/smoke` — Тестовый инференс с замером TTFT.
* `GET /dsh-clinebot/usage` — Скользящие окна квот активного аккаунта.
* `GET /dsh-clinebot/accounts/usage` — Живые квоты всех аккаунтов пула.
* `GET /dsh-clinebot/accounts/history` — Кулдауны, восстановления и решения роутера из кольцевого буфера событий.
* `POST /dsh-clinebot/accounts` — Добавление аккаунта в пул ротации.
* `POST` / `DELETE /dsh-clinebot/accounts/delete` — Удаление аккаунта с атомарной защитой секретного ключа.
* `POST /dsh-clinebot/accounts/active` — Назначение активного аккаунта из пула (или пусто для auto least-used).
* `POST /dsh-clinebot/accounts/rename` — Переименование аккаунта без изменения ключа.
* `POST /dsh-clinebot/accounts/key/clear` — Удаление ключа аккаунта с сохранением записи в пуле.
* `GET /dsh-clinebot/keys/discovered` — Обнаруженные локальные ключи Cline: замаскированы и доступны по opaque id.
* `POST /dsh-clinebot/keys/discovered/import` — Серверный импорт обнаруженного ключа по id; секрет не попадает в браузер.
* `POST /dsh-clinebot/models/sync` — Синхронизация списка моделей с официальным тарифом ClinePass.
* `POST /dsh-clinebot/models/toggle` — Включение и отключение моделей через `disabledModels` с сохранением Volatile-ссылок.
* `POST /dsh-clinebot/models/context` — Контекстное окно, max output токены, входные модальности (`input`) и sampling-дефолты (`temperature`, `topP`, `stop`), сброс к дефолту или вендорским лимитам, batch-применение. Сброс — этот же маршрут с `reset: true`; варианта `DELETE` нет.
* `POST /dsh-clinebot/models/visible` — Точный набор моделей, видимых в picker DSH (`visibleModels`).
* `POST /dsh-clinebot/models/probe` — Замер TTFT для одной модели.
* `GET /dsh-clinebot/stats` — Персистентная статистика запросов и токенов.
* `GET /dsh-clinebot/stats/session?sessionId=...` — Агрегат ClineBot-only по одной сессии DSH.
* `POST /dsh-clinebot/stats/reset` — Сброс счётчиков запросов и токенов.
* `GET /dsh-clinebot/stats/export` — Экспорт в CSV или JSON (`format=json`, `detailed=1` для дополнительных колонок).
* `GET /dsh-clinebot/analytics` — Агрегаты по дням, часам, моделям, аккаунтам и сессиям; поддерживает `errorsOnly=1` и диапазон дат.
* `GET /dsh-clinebot/prices` — Таблица цен для композера и аналитики.
* `POST /dsh-clinebot/prices/sync` — Загрузка публичного каталога цен (allowlisted https-источник, ручные редиректы).
* `GET`, `HEAD` / `POST /dsh-clinebot/update` — `GET`/`HEAD` отдают статус обновления; `POST` запускает фоновую установку точной версии с очисткой группы процессов и блокировкой профиля.

Маршрутов `/dsh-clinebot/register`, `/dsh-clinebot/unregister`, `/dsh-clinebot/v1/chat/completions` и `/dsh-clinebot/v1/models` не существует. Чат идёт через нативный адаптер `ctx.llm`, а не через HTTP-прокси.

---

## 🧪 Тестирование

Запуск автоматического набора тестов:

```bash
npm test
```

---

## 📄 Лицензия

MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
