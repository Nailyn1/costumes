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

<!-- заполняется при взятии в работу -->

## Результат

<!-- заполняется при завершении -->
