# Архитектура

## 1. Монорепозиторий

```
costumes/
├── apps/
│   ├── backend/          # NestJS API (@costumes/backend)
│   └── crm-frontend/     # React SPA (crm-frontend)
├── shared/               # Контракт API (@costumes/shared): TypeSpec → OpenAPI → Zod 4 + typed-openapi клиент
│   ├── api-spec/         # *.tsp — ЕДИНСТВЕННЫЙ источник истины для API
│   └── src/              # generated клиент/схемы + ручные экспорты схем/типов
├── .agents/              # правила и знания для AI-агентов
├── tasks/                # учёт задач: backlog/ · in-progress/ · done/
├── docker-compose.yaml   # прод-стек
├── docker-compose.dev.yml # локальные Postgres + Redis (см. setup.md)
├── nest-cli.json         # Nest monorepo-конфиг (проект `backend`)
└── tsconfig.base.json
```

Workspaces: `apps/*` и `shared`.

## 2. Схема

```mermaid
graph TD
    FE[Frontend: React 19 / Vite / Mantine] -->|REST + typed-openapi / Axios| NGINX[Nginx в контейнере фронта]
    FE -->|Socket.IO| NGINX
    NGINX -->|/api/* → :5000| BE[Backend: NestJS]
    NGINX -->|/socket.io/*| BE
    BE -->|Prisma 7 + adapter-pg| PG[(PostgreSQL 15)]
    BE -->|ioredis| R[(Redis 7)]
    BE -->|BullMQ queues notifications, broadcasts| R
    BE -->|HTTP| GA[Green-API / WhatsApp]
    BE -->|S3 API: фото костюмов| S3[(S3 PS Cloud, публичный бакет)]
    FE -.->|GET фото по публичному URL| S3
    GA -->|POST /webhooks/whatsapp| BE
    BE -->|ошибки| S[Sentry]
    FE -->|ошибки| S
    SH[shared: TypeSpec → Zod] -.->|schemas, types, api client| FE
    SH -.->|schemas, types| BE
```

## 3. Компоненты

### shared (контракт)
TypeSpec (`shared/api-spec`) → `openapi.yaml` → `typed-openapi` → `shared/src/openapi-client.ts` (Zod 4 схемы + typed client). Frontend transport подключает клиент к Axios singleton и его interceptors. Поверх — ручные экспорты в `shared/src/{auth,children-client,costumes,visits-orders,broadcasts}.ts`; статичные тексты рассылки и подстановка форм числа — `broadcast-message.ts`. Подробно: [shared-api.md](./shared-api.md).

**Как пакеты потребляют shared:**
- **Backend** — через собранный `shared/dist` (`main: ./dist/index.js`, CommonJS). После правок shared нужен `build`.
- **Frontend** — напрямую из `shared/src` через path alias в `tsconfig.app.json` + `vite-tsconfig-paths`. Сборка shared фронту не нужна.

### backend (NestJS 12)
Модули: `auth`, `client-child`, `costumes`, `costume-photos`, `storage` (S3), `visit-order`, `notification`, `broadcast`, `prisma`, `redis` (+ `queue.module`). Новые модули используют Controller → Service → Repository → Prisma; в старых остаются прямые обращения сервиса к Prisma. В `broadcast` — отдельные repository и процессор очереди. Глобально: `ZodValidationPipe`, `PrismaClientExceptionFilter`, `SentryInterceptor`, `IdempotencyInterceptor`, логгер Pino. Подробно: [backend.md](./backend.md).

### frontend (React 19 + Vite 8)
Feature-based структура (`features/{auth,clients-children,costumes,visits,broadcast}`), Mantine 9, TanStack Query 5, Zustand 5, React Router 7, Socket.IO-клиент. Подробно: [frontend.md](./frontend.md).

### Redis — для чего используется
| Ключ | Назначение | TTL |
|---|---|---|
| `rf:{userId}` | refresh-токен пользователя | 7 дней |
| `idempotency:{userId}:{md5(url)}:{key}` | идемпотентность POST/PATCH/PUT по заголовку `X-Idempotency-Key` | 24 ч |
| `visit_code_lock:{code}` | резерв `visitCode` между «Проверить» и «Подтвердить» | 15 мин |
| `whatsapp:instance:{id}:status` / `:last_ts` | состояние WhatsApp-инстанса | без TTL |
| `whatsapp:availability:{sha256(phone)}` | результат `checkWhatsapp` (`exists`/`absent`), без номера в ключе | 1 час |
| `bull:notifications:*` | очередь BullMQ | управляет BullMQ |
| `bull:broadcasts:*` | последовательная цепочка приглашений забрать раньше | управляет BullMQ |
| `broadcast:{id}:lock` | блокировка шага рассылки; владелец продлевает и атомарно освобождает | 120 с с продлением |

### Рассылки (T-124)
Модуль `broadcast` содержит controller → service → repository и BullMQ-процессор. Состояние, снимок настроек, последовательность и время следующего шага хранятся в PostgreSQL. В очереди только следующий шаг; глобальная concurrency очереди — 1. После рестарта и раз в 10 с восстанавливаются недостающие шаги, оставшаяся задержка соблюдается. Незавершённый запрос без живой блокировки фиксируется как неопределённый, без автоматического повтора. Конкурентный запуск на дату ограничивается частичным уникальным индексом БД и Serializable-транзакцией. Прогресс — `broadcast_progress` через существующий авторизованный Socket.IO; после reconnect frontend перечитывает HTTP-состояние, во время работы дополнительно опрашивает его раз в 5 с. `GET /broadcasts/active` возвращает последнее состояние на дату, в том числе завершённое для показа итога; отсутствие — JSON `null`.

### S3: фото костюмов
Хранилище — S3 PS Cloud (как в проекте secmarket), **публичный бакет** под костюмы. Бэкенд принимает фото `multipart` и сам кладёт их в S3 (`S3StorageService`, `@aws-sdk/client-s3`): прямая загрузка из браузера не проходила защиту провайдера. Браузер заранее сжимает фото (основное ~1600 px ≤ 2 МБ и превью ~320 px ≤ 200 КБ), поэтому запрос небольшой; nginx на `/api/` пропускает тело до `client_max_body_size 6m`.

- **Ключи:** `costumes/{costumeId}/{uuid}.{jpg|webp}` и `costumes/{costumeId}/{uuid}_thumb.{jpg|webp}`; uuid генерирует сервер, расширение — по реальной сигнатуре файла. Ключи хранятся в `CostumePhoto.key`/`thumbKey`, URL строится как `S3_PUBLIC_BASE_URL/<ключ>` и в БД не хранится.
- **Кэш:** объекты неизменяемы (новый uuid на каждое фото), поэтому `Cache-Control: public, max-age=31536000, immutable`.
- **Порядок записи:** сначала оба объекта в S3, затем запись в БД под блокировкой строки костюма (`SELECT … FOR UPDATE`: лимит 15 и `sortOrder` не ломаются при параллельной съёмке). Сбой БД или лимита — загруженные объекты удаляются. Удаление фото: `deletedAt`, затем удаление объектов из S3 (ошибка только логируется — в бакете остаётся лишний файл).
- **Env:** `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET_PUBLIC`, `S3_PUBLIC_BASE_URL`, `S3_FORCE_PATH_STYLE` — таблица в [setup.md](./setup.md#2-переменные-окружения). Без настроенного S3 приложение стартует; фото-эндпоинты отвечают 503 «Хранилище фото не настроено», сбой S3 при загрузке — 502.
- **Тесты** реальный S3 не используют: `S3StorageService` подменён заглушкой в памяти (`t.s3` в `test/support/test-app.ts`).

### Аутентификация
- `POST /auth/login` → access token (JWT, 15 мин) в теле + refresh token (JWT, 7 дней) в httpOnly cookie `refreshToken`; refresh хранится в Redis и ротируется.
- Фронт хранит access token в Zustand (`persist` → localStorage `auth-storage`), подставляет `Authorization: Bearer`, на 401 вызывает `/auth/refresh` и повторяет запрос.
- WebSocket аутентифицируется токеном в `auth` handshake (`WsJwtGuard`).

## 4. Инфраструктура и деплой

**Прод** — VPS Ubuntu 24.04, `185.100.66.194`, домен `pupavka.site` через Cloudflare. Проект — `/var/www/costumes`. `docker-compose.yaml`: `postgres`, `redis`, `backend` (порт 5000 внутри сети), `frontend` (Nginx, публичные 80/443); `redis-insight` — только профиль `tools`. PostgreSQL и Redis не публикуют порты. Сертификаты хоста `/etc/nginx/ssl/pupavka.site/origin.{pem,key}` подключаются read-only в `/etc/nginx/certs`. Nginx раздаёт SPA, проксирует `/api/` → `backend:5000/` (префикс `/api` срезается) и `/socket.io/`. Паспорт VPS, дерево файлов и инструкция первого запуска — [deployment.md](./deployment.md); фактическая готовность сервера ещё требует проверки владельцем.

**CI/CD** — `.github/workflows/deploy.yaml`. На pull request в `main` и на push в `main` сначала job `check` (лимит 20 минут): pnpm install --frozen-lockfile, сборка shared, `prisma generate`, typecheck backend (включая `test/`) и frontend, lint backend (`src/` и `test/`) и frontend, `pnpm test` (backend unit + frontend), `pnpm test:int` (backend integration). Для integration в этом же job поднимаются временные PostgreSQL 15 и Redis 7 с healthcheck; `.env.test` создаётся из `.env.test.example` (БД `costumes_test`, Redis db 15). Production-секреты и VPS для тестов не используются. Дальше — только на push в `main`:
1. `build-and-push`, `needs: check`: сборка и push образов `nailyn1/costumes-backend`, `nailyn1/costumes-frontend` и `nailyn1/costumes-backup` в Docker Hub с двумя тегами: `<git SHA коммита>` и `latest`;
2. `deploy`: по SSH в `/var/www/costumes` fast-forward до точного SHA релиза → `export IMAGE_TAG=<SHA>` → проверка файлов сертификатов/Compose → скачивание образов → запуск и ожидание PostgreSQL/Redis → `prisma migrate deploy` в одноразовом контейнере → обновление backend → `nginx -t` → обновление frontend. Ошибка останавливает скрипт; workflow сериализован. Миграции на существующей установке должны быть совместимы с ещё работающей предыдущей версией backend.

Упавший `check` блокирует сборку и деплой. `main` = прод.

**Версии образов.** В `docker-compose.yaml` тег образов — `${IMAGE_TAG:-latest}`; деплой ставит `IMAGE_TAG` равным SHA пушнутого коммита, так что на сервере всегда запущена конкретная версия.

**Откат на предыдущий SHA** (SHA — из истории `main`/Actions; образ с этим тегом должен быть в Docker Hub). На сервере:

```bash
cd /var/www/costumes
export IMAGE_TAG=<sha предыдущего рабочего коммита>
docker compose pull backend frontend
docker compose up -d backend frontend
```

Миграции БД автоматически не откатываются: если откатываемая версия несовместима со схемой — решать с владельцем. Следующий успешный деплой снова выставит `IMAGE_TAG` на новый SHA. Если откат нужно закрепить — не мержить в `main` новые коммиты, пока не исправлено (или сделать `git revert`).

**Вне сезона сервер выключен.** Для T-012 подготовлен сервис `db-backup` в основном `docker-compose.yaml`: PostgreSQL 15 `pg_dump -Fc`, два env, публичный age-ключ, закрытый S3 и проверка скачиванием; расписание 07:00/09:00/13:00/15:00 UTC (12:00/14:00/18:00/20:00 Asia/Qyzylorda). Основной workflow проверяет восстановление, публикует `nailyn1/costumes-backup` (SHA/latest), скачивает и пересоздаёт контейнер при деплое. До первого деплоя требуется заполненный `.env.backup` на VPS. Lifecycle 30 дней на префикс, внешний heartbeat и сезонная копия требуют настройки владельцем. Redis и фото S3 не входят в архив. До production-настройки и репетиции реального восстановления задача не завершена. Инструкция — [BACKUP.md](../BACKUP.md), учёт — [T-012](../tasks/backlog/T-012-bekapy-bd-v-s3.md).

**Наблюдаемость:** Sentry (backend `@sentry/nestjs`, frontend `@sentry/react`, DSN из `SENTRY_DSN`), логи Pino → stdout + ротация файлов `logs/app.*.log` (7 дней).
