# Бэкапы Costumes

Контейнер `db-backup` каждый день в **12:00, 14:00, 18:00 и 20:00 Asia/Qyzylorda (UTC+5)** делает `pg_dump -Fc` PostgreSQL 15, добавляет серверные `.env` и `.env.backup`, manifest и SHA-256 файлов, шифрует архив публичным ключом age и загружает в закрытый S3. Затем скачивает объект и побайтово сравнивает с оригиналом. CRM продолжает работать. Временные файлы удаляются при штатном завершении и ошибке скрипта.

В контейнере `TZ=UTC`, cron: `0 7,9,13,15 * * *`. Автоматических запусков ночью нет; самый длинный перерыв — 16 часов, с 20:00 до 12:00 следующего дня. Пропущенные при выключенном VPS запуски cron не догоняет: после включения сделать ручную копию.

Проверка скачивания подтверждает сохранность объекта; `pg_restore --list` проверяет каталог дампа. **Это не заменяет пробное восстановление БД.** В CI проверяется настоящее восстановление тестовых данных, S3 заменён локальным транспортом.

## Первичная настройка

1. На компьютере владельца установить [age](https://github.com/FiloSottile/age#installation), создать ключ **вне репозитория**:

   ```bash
   age-keygen -o costumes-backup-identity.txt
   age-keygen -y costumes-backup-identity.txt
   ```

   Последняя команда выводит публичный `age1...` для VPS. Приватный `AGE-SECRET-KEY-...` хранить в менеджере паролей и во второй независимой копии. На VPS его не загружать. Потеря ключа означает потерю архивов; старые ключи сохранять после ротации. Перед первым запуском проверить расшифровку тестового файла.

2. На VPS в `/var/www/costumes`:

   ```bash
   umask 077
   cp scripts/backup/backup.env.example .env.backup
   chmod 600 .env .env.backup
   ```

   Заполнить `.env.backup` редактором: endpoint, закрытый бакет, префикс `costumes/daily`, отдельные S3-ключи, публичный age recipient. Секреты не передавать в чат или командной строкой. Не дублировать переменные. `.env.backup` читается только сервисом бэкапов; основной `.env` содержит существующие параметры PostgreSQL. Скрипт принимает имя бакета и `s3://имя-бакета`.

3. Ключ S3 ограничить `PutObject`/`GetObject` для `costumes/daily/*`; AWS CLI при multipart может потребовать `AbortMultipartUpload`/`ListMultipartUploadParts`, а `ListBucket` — с ограничением префикса. Не давать `DeleteObject`, изменения политики бакета или доступа к бакету фото. Бакет закрыт, без public ACL. Точные разрешения проверить у провайдера.

4. В панели S3 настроить lifecycle **только для `costumes/daily/`**: ежедневные копии 30 дней, незавершённые multipart 7 дней. Пример — `scripts/backup/lifecycle.example.json`; при другом префиксе изменить правило. Если включено versioning, настроить удаление старых версий. Поддержку lifecycle/versioning/Object Lock проверить у PS Cloud. Без lifecycle хранение будет расти.

   Не применять `put-bucket-lifecycle-configuration` вслепую: он заменяет конфигурацию всего бакета. Объединить правило с существующими в панели. Не применять ротацию ко всему общему бакету secmarket/других проектов. При поддержке провайдера полезен Object Lock с согласованным сроком.

5. Запустить сервис из основного Compose (основной стек уже работает, образ опубликован CI):

   ```bash
   export COMPOSE_FILE=docker-compose.yaml
   export IMAGE_TAG=<полный-SHA-релиза>
   docker compose config --quiet
   docker compose pull db-backup
   docker compose up -d --no-deps db-backup
   docker compose exec -T db-backup /bin/bash /opt/backup/run.sh
   docker compose ps db-backup
   docker compose logs --tail=50 db-backup
   ```

   При сбое ручной копии настройка не завершена. Проверить объект в S3 и восстановление ниже. Изменение любого env требует `docker compose up -d --no-deps --force-recreate db-backup`, обычного `restart` недостаточно. Пересоздание обновляет и bind-mount файлов после замены inode редактором.

Сервис находится в основном `docker-compose.yaml`, как в secmarket. Существующий workflow `.github/workflows/deploy.yaml` проверяет восстановление, собирает и публикует `nailyn1/costumes-backup` с тегами SHA и `latest`, затем обновляет контейнер вместе с приложением. Сборка на VPS не нужна. Перед первым деплоем этих изменений обязательно создать и заполнить `.env.backup`: workflow проверяет наличие непустого файла. Для локальной сборки/проверки основного Compose этот файл тоже нужен; dev-инфраструктура из `docker-compose.dev.yml` не меняется.

## Ручная копия и наблюдение

```bash
cd /var/www/costumes
export COMPOSE_FILE=docker-compose.yaml
docker compose exec -T db-backup /bin/bash /opt/backup/run.sh
docker compose exec -T db-backup /bin/bash /opt/backup/health.sh
```

Одновременный запуск в том же Compose-проекте блокируется `flock` на общем volume (код 75). Использовать `exec` в существующем контейнере. Не запускать несколько Compose-проектов с одинаковым S3-префиксом.

Healthcheck становится unhealthy, если последняя проверенная загрузка старше 18 часов (ночной перерыв 16 часов + запас 2 часа). На первой установке допускается 18 часов до первого cron; ручная проверка обязательна. Docker сам не перезапускает unhealthy-контейнер и не отправляет сообщения. Это проверка общей давности копии, она не обнаруживает каждый отдельный пропущенный дневной запуск.

Необязательный Telegram: `BACKUP_TELEGRAM_BOT_TOKEN`, `BACKUP_TELEGRAM_CHAT_ID`, тема `BACKUP_TELEGRAM_THREAD_ID`. Сообщение содержит этап и признак уже проверенной копии. Уведомления начнут отправляться после настройки и запуска на VPS.

Для обнаружения **пропущенного запуска, выключенного VPS или неработающего cron** настроить независимый dead man's switch: расписание `0 12,14,18,20 * * *`, часовой пояс `Asia/Qyzylorda`, запас 2 часа. Если сервис принимает только UTC, использовать `0 7,9,13,15 * * *`. Задать его URL в `BACKUP_HEARTBEAT_URL`. Скрипт вызывает его после проверки скачивания. Простой таймаут 18 часов допустим, но пропущенный дневной запуск заметит позднее. URL — секрет. Без внешнего мониторинга остановленный контейнер останется незамеченным. При плановом выключении VPS приостановить проверку вручную, при включении возобновить.

## Распаковка без изменения БД

На доверенном Linux-компьютере с Docker; взять **точный полный ключ** из лога/S3. Identity хранить вне репозитория. Локальный `costumes-backup.env` должен содержать доступ к бакету, предпочтительно отдельный ключ только для чтения.

```bash
docker build -t costumes-backup scripts/backup
mkdir -m 700 restored_backup
docker run --rm --env-file /secure/path/costumes-backup.env \
  --mount type=bind,src=/secure/path/costumes-backup-identity.txt,dst=/identity.txt,readonly \
  --mount type=bind,src="$(pwd)/restored_backup",dst=/output \
  costumes-backup bash /opt/backup/unpack.sh \
  'costumes/daily/2026-12-06/costumes_....tar.gz.age' /identity.txt /output/copy
```

В `restored_backup/copy/` появятся `database.dump`, `production.env`, `backup.env`, `manifest.txt`, `SHA256SUMS`. Каталог `copy` должен отсутствовать. Неверный ключ/контрольная сумма останавливают распаковку; существующие каталоги не перезаписываются. Файлы содержат секреты и персональные данные: хранить защищённо и удалить после проверки. Формат несовместим с AES-архивами secmarket.

## Репетиция восстановления

Сначала восстанавливать **в изолированной БД**, не поверх production. Команды для нового временного контейнера без сети, портов и volume рабочей БД:

```bash
docker run -d --name costumes-restore-check --network none \
  -e POSTGRES_PASSWORD=temporary-local-test postgres:15-alpine
# Повторять до успеха:
docker exec costumes-restore-check pg_isready -U postgres
docker exec costumes-restore-check createdb -U postgres restore_check
docker exec -i costumes-restore-check pg_restore -U postgres -d restore_check \
  --exit-on-error --single-transaction --no-owner --no-privileges \
  < restored_backup/copy/database.dump
docker exec costumes-restore-check psql -U postgres -d restore_check -c '\dt'
```

Сверить число клиентов, детей, костюмов, визитов и заказов, включая soft-deleted; проверить актуальные брони и `_prisma_migrations`. Репетиция нужна после первого запуска, изменений механики и регулярно в сезон. Затем удалить **только этот временный контейнер**: `docker rm -fv costumes-restore-check`.

Восстановление рабочей системы — отдельная операция владельца: остановить приложение/обработчики уведомлений, сохранить текущую БД, подготовить пустую БД, восстановить дамп с остановкой на ошибке, сверить данные, вернуть соответствующую версию приложения и проверить миграции по [.agents/deployment.md](.agents/deployment.md). Не выполнять `pg_restore --clean` в рабочую БД вслепую. `.env` из архива не применять автоматически: endpoint/пароли могут измениться.

## Границы и сезонное хранение

- Архив содержит одну БД и два env. Исходники/миграции — в git, версии приложения — в Docker Hub. Сертификаты и Redis не копируются. После потери Redis нужны повторный вход и отдельная проверка очереди уведомлений: отложенные задания не восстанавливаются.
- **Фотографии из публичного S3 не входят в дамп.** Их независимую копию/versioning нужно настроить отдельно; ссылки в БД не восстановят удалённые объекты.
- Четыре копии в день: промежутки 2, 4, 2 и 16 часов. При исправных запусках восстановление на последнюю копию может потерять изменения за соответствующий промежуток; ночью — до 16 часов. Lifecycle 30 дней хранит примерно 120 плановых архивов плюс ручные.
- До выключения VPS сделать ручную копию и сохранить отдельно от `costumes/daily/`, например `costumes/seasonal/2026/`, плюс независимо от аккаунта S3. Иначе lifecycle удалит последние daily-копии через 30 дней даже при выключенном VPS. Сначала скачать и проверить архив, затем сохранить сезонную копию через панель/ключ владельца.
- Компрометация аккаунта S3 позволяет удалить зашифрованные копии: отдельные credentials, Object Lock (если доступен) и независимая сезонная копия снижают этот риск.

## Проверки разработки

```bash
docker build -t costumes-backup-test scripts/backup
docker run --rm --network none costumes-backup-test bash /opt/backup/test.sh
shellcheck -x -P scripts/backup scripts/backup/*.sh
```

Тест запускает собственную PostgreSQL, использует настоящее age-шифрование, сравнивает восстановленные данные и проверяет ошибки/блокировку/давность копии. Production, dev/test БД проекта, Redis и настоящий S3 не затрагиваются. Эти проверки выполняются в job `check` существующего `.github/workflows/deploy.yaml` на PR в main и push в main; ошибка блокирует сборку и деплой.
