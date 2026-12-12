# T-125 · Перенос CRM на crm.pupavka.site

- **Приоритет:** high
- **Область:** Инфраструктура
- **Создана:** 2026-12-12

## Контекст

Адрес `pupavka.site` нужен для публичной страницы заказа (T-126): его напечатают на листке для клиентов. Сейчас там вход в CRM ([apps/crm-frontend/nginx.conf](../../apps/crm-frontend/nginx.conf)). Решение владельца от 2026-12-12: CRM переезжает на `crm.pupavka.site`.

Бесплатный тариф Cloudflare это позволяет. DNS-записи для поддоменов на нём доступны, а Universal SSL на тарифе Free покрывает корневой домен и поддомены первого уровня, `crm.pupavka.site` к ним относится ([документация](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/)). Запись должна проксироваться через Cloudflare (оранжевое облако).

Cookie `refreshToken` выдаётся без `domain`, то есть привязана к текущему адресу ([auth.service.ts:18](../../apps/backend/src/auth/auth.service.ts)). После переезда сотрудники один раз войдут заново, менять код авторизации не нужно.

## Критерии готовности

- [ ] Владелец добавил в Cloudflare проксируемую запись `crm` (A на `185.100.66.194` или CNAME на `pupavka.site`).
- [ ] На VPS проверено, что origin-сертификат `/etc/nginx/ssl/pupavka.site/origin.pem` содержит `*.pupavka.site` (`openssl x509 -noout -ext subjectAltName`). Если нет, владелец перевыпускает Origin CA на `pupavka.site` и `*.pupavka.site`.
- [ ] nginx: `server` для `crm.pupavka.site` берёт всё текущее (SPA, `/api/`, `/socket.io/`). На `pupavka.site` старые пути CRM (`/login`, `/bookings/*`, `/profile`) перенаправляются 301 на `crm.pupavka.site`, пока не готова T-126.
- [ ] Проверены вход, refresh, Socket.IO и загрузка фото на новом адресе. `nginx -t` проходит в CI и деплое.
- [ ] Обновлены `architecture.md`, `deployment.md` и, при необходимости, `setup.md`.
- [ ] Сотрудников предупредили о новом адресе.

## План

Ветка `infra/crm-subdomain`. Не зависит от T-123 и T-124. Блокирует T-126.

### Что найдено в коде

- CORS для HTTP и Socket.IO берёт **один** origin из `CLIENT_URL` ([cors.config.ts](../../apps/backend/src/config/cors.config.ts)). В проде там сейчас `https://pupavka.site`. Socket.IO с `crm.pupavka.site` будет отклонён, пока origin не добавят.
- Фронт ходит в API по относительным путям (`VITE_API_URL=/api`, `VITE_SOCKET_URL=/`), домен в коде фронта не зашит. Cookie `refreshToken` без `domain`.
- Green-API шлёт вебхуки на адрес, который указан в кабинете инстанса, сейчас, вероятно, `https://pupavka.site/api/webhooks/whatsapp`. В коде адрес не задан. Если `/api/` на `pupavka.site` закрыть раньше времени, статусы сообщений перестанут обновляться.
- Деплой уже запускает `nginx -t` перед обновлением frontend ([deploy.yaml](../../.github/workflows/deploy.yaml)).

### Решения

- Переезд в два этапа. **Эта задача:** CRM работает на `crm.pupavka.site`, а `pupavka.site` пока перенаправляет туда и продолжает проксировать `/api/` (вебхуки, открытые старые вкладки). **T-126:** на `pupavka.site` появляется публичный сайт, а `/api/` там сужается.
- **Редиректы.** Пути, которые навсегда останутся за CRM (`/login`, `/bookings/*`, `/profile`), получают `301`. Корень `/` и всё остальное получают **`302`**. Браузеры навсегда кэшируют `301`, и после T-126 корень у таких сотрудников продолжал бы уводить в CRM.
- В `CLIENT_URL` можно указать несколько origin через запятую. В проде: `https://crm.pupavka.site,https://pupavka.site`. Второй нужен для переходного периода и для публичного сайта.

### Шаги

1. **Подготовка (владелец, до деплоя):**
   - Cloudflare → DNS: запись `crm`, тип CNAME на `pupavka.site` (или A на `185.100.66.194`), **Proxied**. Режим SSL остаётся Full (strict).
   - На VPS выполнить `openssl x509 -in /etc/nginx/ssl/pupavka.site/origin.pem -noout -ext subjectAltName`. Если `*.pupavka.site` нет, выпустить в Cloudflare → SSL/TLS → Origin Server новый сертификат на `pupavka.site, *.pupavka.site` и положить его на место старого (пути не меняются).
   - Посмотреть в кабинете Green-API текущий URL вебхука и записать его в задачу.
2. **Backend: несколько origin.** `getAllowedOrigins()` разбирает `CLIENT_URL` по запятой, обрезает пробелы и отбрасывает пустые значения, localhost остаётся. Unit-тесты на один, несколько и пустой origin. Существующий `notification.gateway.cors.spec.ts` должен остаться зелёным: добавить кейс с двумя origin.
3. **nginx** ([nginx.conf](../../apps/crm-frontend/nginx.conf)):
   - порт 80: `server_name pupavka.site crm.pupavka.site` → `301 https://$host$request_uri`;
   - `server 443 crm.pupavka.site` — **всё текущее содержимое** (статика, SPA, `/api/`, `/socket.io/`);
   - `server 443 pupavka.site`:
     - `location /api/` — прежний proxy;
     - `location ~ ^/(login|bookings|profile)(/|$)` → `301 https://crm.pupavka.site$request_uri`;
     - `location /` → `302 https://crm.pupavka.site$request_uri`;
     - `/socket.io/` не проксировать.
   - Общие proxy-заголовки вынести в `include`-сниппет, если это не усложняет Dockerfile. Иначе дублировать.
4. **Проверка конфигурации в CI.** В job `check` добавить шаг `nginx -t`: образ `nginx:alpine`, конфиг смонтирован, временный самоподписанный сертификат в `/etc/nginx/certs`. Так ошибка в nginx-конфиге ловится ещё на PR, а не при деплое.
5. **Документация:**
   - `deployment.md`: запись `crm` в Cloudflare, проверка SAN сертификата, `CLIENT_URL=https://crm.pupavka.site,https://pupavka.site`, `SERVER_URL`/`SERVER_DOMAIN` (уточнить, используются ли они где-то: в `apps/backend/src` их нет);
   - `architecture.md`: два хоста и что где отдаётся;
   - `setup.md`: формат `CLIENT_URL`;
   - `AGENTS.md`, если там упоминается адрес CRM.
6. **Выкатка (владелец и агент, по порядку):**
   1. Смерджить и дождаться деплоя. **Только после этого** поменять на VPS `.env` на `CLIENT_URL=https://crm.pupavka.site,https://pupavka.site` и выполнить `docker compose up -d backend`. Если поменять раньше, старая версия backend прочитает строку как один несуществующий origin и сломает CORS текущей CRM.
   2. Проверить на `crm.pupavka.site`: вход, обновление токена после 15 минут (или удаления access token), обновление статусов уведомлений через Socket.IO, загрузку фото, выдачу на тестовом визите.
   3. Проверить на `pupavka.site`: `/` → 302, `/bookings/issue` → 301, `curl -I https://pupavka.site/api/...` — прокси жив.
   4. Переключить вебхук в кабинете Green-API на `https://crm.pupavka.site/api/webhooks/whatsapp`, токен вебхука прежний. Проверить, что статус тестового сообщения дошёл.
   5. Сообщить сотрудникам новый адрес, на телефонах обновить ярлык на главном экране.
7. **Откат.** `git revert` и деплой. DNS-запись и сертификат ничему не мешают, их можно оставить.
8. DoD из [workflow.md](../../.agents/workflow.md).

## Результат

<!-- заполняется при завершении -->
